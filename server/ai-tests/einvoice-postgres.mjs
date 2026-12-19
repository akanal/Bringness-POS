import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import pg from 'pg';
import {createEInvoices,migrateEInvoices} from '../einvoice.js';
import {invoiceFixture,invoiceExtras} from './einvoice-fixture.mjs';
const connectionString=process.env.EINVOICE_TEST_DATABASE_URL;if(!connectionString)throw Error('EINVOICE_TEST_DATABASE_URL required');
const url=new URL(connectionString);assert(['localhost','127.0.0.1'].includes(url.hostname)&&url.pathname==='/bringness_device_test');
const schema='einvoice_'+crypto.randomBytes(8).toString('hex'),admin=new pg.Pool({connectionString});await admin.query('CREATE SCHEMA '+schema);
const db=new pg.Pool({connectionString,options:'-c search_path='+schema+' -c statement_timeout=25000'}),id=()=>crypto.randomUUID();
try{
 await db.query((await readFile(new URL('../../db/schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;',''));
 await db.query("ALTER TABLE users ADD COLUMN role text DEFAULT 'owner';ALTER TABLE users ADD COLUMN must_change_password boolean DEFAULT false;ALTER TABLE receipts ADD COLUMN merchant_snapshot jsonb;CREATE TABLE sessions(token_hash text UNIQUE,user_id uuid,expires_at timestamptz);CREATE TABLE pos_trade_sales(order_id uuid PRIMARY KEY REFERENCES orders(id),recipient jsonb NOT NULL);");
 await migrateEInvoices(db);await migrateEInvoices(db);
 const company=id(),restaurant=id(),owner=id(),other=id(),otherOwner=id(),token='synthetic-'+id(),otherToken='synthetic-'+id(),source=invoiceFixture();
 await db.query("INSERT INTO companies(id,name) VALUES($1,'Synthetic Seller'),($2,'Other company')",[company,other]);await db.query("INSERT INTO restaurants(id,company_id,name) VALUES($1,$2,'Fixture')",[restaurant,company]);
 for(const [u,c,t]of [[owner,company,token],[otherOwner,other,otherToken]]){await db.query("INSERT INTO users(id,company_id,email,password_hash,display_name) VALUES($1,$2,$3,'fixture','Owner')",[u,c,u+'@example.test']);await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[crypto.createHash('sha256').update(t).digest('hex'),u]);}
 const make=async(amount=1190)=>{const order=id(),receipt=id();await db.query("INSERT INTO orders(id,restaurant_id,status,total_cents) VALUES($1,$2,'paid',$3)",[order,restaurant,amount]);await db.query("INSERT INTO receipts(id,order_id,receipt_number,issued_at,merchant_snapshot) VALUES($1,$2,$3,'2026-12-19T10:00:00Z',$4)",[receipt,order,'HR-'+receipt,JSON.stringify(source.receipt.merchant_snapshot)]);await db.query('INSERT INTO pos_trade_sales VALUES($1,$2)',[order,JSON.stringify(source.recipient)]);await db.query("INSERT INTO order_items(order_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity) VALUES($1,'Artikel & Test',1190,19,1)",[order]);await db.query("INSERT INTO payments(order_id,method,amount_cents) VALUES($1,'cash',$2)",[order,amount]);return {order,receipt};};
 const handler=createEInvoices(db),call=async(receipt,{method='GET',xml=false,body,auth=token}={})=>{let status,data,headers;const req=Readable.from(body?[JSON.stringify(body)]:[]);Object.assign(req,{url:'/api/v1/trade/e-invoices/'+receipt+(xml?'/xml':''),method,headers:auth?{authorization:'Bearer '+auth}:{}});await handler(req,{writeHead(s,h){status=s;headers=h;},end(raw){data=Buffer.isBuffer(raw)?raw:JSON.parse(raw);}});return {status,data,headers};};
 const first=await make();assert.equal((await call(first.receipt,{auth:null})).status,401);assert.equal((await call(first.receipt,{auth:otherToken})).status,404);
 assert.equal((await call(first.receipt)).data.archived,false);assert.equal((await call(first.receipt,{xml:true})).status,404);
 const results=await Promise.all([call(first.receipt,{method:'POST',body:invoiceExtras}),call(first.receipt,{method:'POST',body:invoiceExtras})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,201]);
 const file=await call(first.receipt,{xml:true});assert.equal(file.status,200);assert.equal(file.headers['content-type'],'application/xml; charset=utf-8');assert.equal(crypto.createHash('sha256').update(file.data).digest('hex'),file.headers['x-content-sha256']);
 assert.equal(Number((await db.query('SELECT count(*) n FROM pos_e_invoices')).rows[0].n),1);assert.equal(Number((await db.query("SELECT count(*) n FROM audit_log WHERE event_type='einvoice.archived'")).rows[0].n),1);
 assert.equal((await call(first.receipt,{method:'POST',body:{...invoiceExtras,buyerReference:'changed'}})).status,409);
 await assert.rejects(()=>db.query("UPDATE pos_e_invoices SET sha256='changed'"),/immutable/);await assert.rejects(()=>db.query('DELETE FROM pos_e_invoices'),/immutable/);
 await db.query("UPDATE orders SET total_cents=1191 WHERE id=$1",[first.order]);assert.deepEqual((await call(first.receipt,{xml:true})).data,file.data);
 const bad=await make(1191);assert.equal((await call(bad.receipt,{method:'POST',body:invoiceExtras})).status,422);assert.equal(Number((await db.query('SELECT count(*) n FROM pos_e_invoices')).rows[0].n),1);
 await db.query('DELETE FROM sessions WHERE user_id=$1',[owner]);assert.equal((await call(first.receipt,{xml:true})).status,401);
 console.log('E-invoice PostgreSQL passed: official validation before archive, concurrent replay, one archive/audit, immutable exact XML, tenant isolation, source refusal and session revocation.');
}finally{await db.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();}
