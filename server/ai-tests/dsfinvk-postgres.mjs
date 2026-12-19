import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import pg from 'pg';
import {accountantHandler,migrateAccountantAccess} from '../accountant-access.js';
import {fixture} from './dsfinvk-fixture.mjs';
const connectionString=process.env.ACCOUNTANT_TEST_DATABASE_URL;
if(!connectionString)throw Error('ACCOUNTANT_TEST_DATABASE_URL is required for the isolated PostgreSQL test');
const url=new URL(connectionString);assert(['localhost','127.0.0.1'].includes(url.hostname)&&url.pathname==='/bringness_device_test');
const schema='dsfinvk_'+crypto.randomBytes(8).toString('hex'),admin=new pg.Pool({connectionString});await admin.query('CREATE SCHEMA '+schema);
const db=new pg.Pool({connectionString,options:'-c search_path='+schema+' -c statement_timeout=10000'}),id=()=>crypto.randomUUID();
try{
 await db.query((await readFile(new URL('../../db/schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;',''));
 await db.query("ALTER TABLE users ADD COLUMN role text DEFAULT 'owner';ALTER TABLE users ADD COLUMN must_change_password boolean DEFAULT false;CREATE TABLE sessions(token_hash text,user_id uuid,expires_at timestamptz);CREATE TABLE pos_cash_sessions(id uuid PRIMARY KEY,restaurant_id uuid,opened_at timestamptz,closed_at timestamptz,report jsonb);");
 await migrateAccountantAccess(db);
 const company=id(),restaurant=id(),owner=id(),order=id(),receipt=id(),cash=id(),token='synthetic-'+id();
 await db.query("INSERT INTO companies(id,name) VALUES($1,'Synthetic fiscal fixture')",[company]);await db.query("INSERT INTO restaurants(id,company_id,name) VALUES($1,$2,'Fixture')",[restaurant,company]);
 await db.query("INSERT INTO users(id,company_id,email,password_hash,display_name) VALUES($1,$2,'fixture@example.test','fixture','Owner')",[owner,company]);await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[crypto.createHash('sha256').update(token).digest('hex'),owner]);
 await db.query("INSERT INTO orders(id,restaurant_id,status,total_cents) VALUES($1,$2,'paid',1190)",[order,restaurant]);await db.query("INSERT INTO receipts(id,order_id,receipt_number,issued_at) VALUES($1,$2,'BN-2026-000001','2026-12-19T10:01:00Z')",[receipt,order]);
 const tables=fixture();for(const rows of Object.values(tables))for(const r of rows){if(r.BON_ID==='receipt-1')r.BON_ID=receipt;if(r.Z_START_ID==='receipt-1')r.Z_START_ID=receipt;if(r.Z_ENDE_ID==='receipt-1')r.Z_ENDE_ID=receipt;}
 const snapshot={version:'2.4',restaurantId:restaurant,cashSessionId:cash,closedAt:'2026-12-19T20:00:00.000Z',tables};
 await db.query("INSERT INTO pos_cash_sessions VALUES($1,$2,'2026-12-19T09:00:00Z','2026-12-19T20:00:00Z',$3)",[cash,restaurant,JSON.stringify({dsfinvk:snapshot})]);
 const handler=accountantHandler(db),params='restaurantId='+restaurant+'&from=2026-12-19&to=2026-12-19';
 const call=async(path,{auth=token,method='GET',body}={})=>{let status,data,headers;const req=Readable.from(body?[JSON.stringify(body)]:[]);Object.assign(req,{url:'/api/v1/accountant/'+path,method,headers:{authorization:'Bearer '+auth}});await handler(req,{writeHead(s,h){status=s;headers=h;},end(raw){data=Buffer.isBuffer(raw)?raw:JSON.parse(raw);}});return {status,data,headers};};
 assert.equal((await call('dsfinvk/status?'+params)).data.ready,true);
 const archive=await call('dsfinvk/export?'+params);assert.equal(archive.status,200);assert.equal(archive.headers['content-type'],'application/zip');assert.equal(archive.data.readUInt32LE(0),0x04034b50);
 assert.equal((await call('dsfinvk/status?'+params.replace(restaurant,id()))).status,403);
 await db.query('UPDATE orders SET total_cents=1189 WHERE id=$1',[order]);const stale=await call('dsfinvk/export?'+params);assert.equal(stale.status,409);assert(stale.data.blockers.some(b=>b.code==='SOURCE_TOTAL_MISMATCH'));
 await db.query('UPDATE orders SET total_cents=1190 WHERE id=$1',[order]);
 const grant=await call('grants',{method:'POST',body:{restaurantId:restaurant,from:'2026-12-19',to:'2026-12-19',days:1,label:'Synthetic DSFinV-K'}});assert.equal(grant.status,201);
 assert.equal((await call('dsfinvk/export',{auth:grant.data.token})).status,200);
 await call('revoke',{method:'POST',body:{id:grant.data.id}});assert.equal((await call('dsfinvk/export',{auth:grant.data.token})).status,401);
 await db.query("UPDATE pos_cash_sessions SET report='{}'");assert.equal((await call('dsfinvk/export?'+params)).status,409);
 console.log('DSFinV-K PostgreSQL passed: real scope SQL, bound snapshot, ZIP, changed totals rejected, accountant revocation and incomplete closing refusal.');
}finally{await db.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();}
