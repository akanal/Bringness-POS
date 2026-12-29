import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {createHash,randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createStaffInvitationHandler} from '../staff-invitations.js';
import {migrateTransactionalMail} from '../transactional-mail.js';
import {inviteDriver,redeemDriverLink,driverSession,migrateDriverAccess} from '../driver-access.js';
const db=new PGlite(),hash=x=>createHash('sha256').update(x).digest('hex');
const ownerToken='a'.repeat(64),unlockToken='b'.repeat(64),otherToken='c'.repeat(64);
const [company,restaurant,owner,other,manager]=Array.from({length:5},randomUUID);
const query=async(...args)=>{const r=await db.query(...args);return {...r,rowCount:r.rows?.length||r.affectedRows||0};};
const asPool={query,connect:async()=>({query,release(){}})};
const handler=createStaffInvitationHandler(asPool);
const request=async(path,body,{token=ownerToken,unlock=unlockToken,origin='https://bringness.de'}={})=>{
 const req=Readable.from([JSON.stringify(body)]);Object.assign(req,{method:'POST',url:path,headers:{authorization:'Bearer '+token,'x-personnel-unlock':unlock,origin}});
 let status,data;const res={writeHead(s,headers){status=s;assert.equal(headers['cache-control'],'no-store');},end(json){data=JSON.parse(json);}};
 await handler(req,res);return {status,data};
};
try{
 await db.exec(`CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text,mode text);
 CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid,email text UNIQUE,password_hash text,display_name text,status text,role text,must_change_password boolean);
 CREATE TABLE sessions(user_id uuid,token_hash text PRIMARY KEY,expires_at timestamptz);
 CREATE TABLE personnel_unlocks(token_hash text PRIMARY KEY,session_hash text,user_id uuid,expires_at timestamptz);
 CREATE TABLE employees(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),restaurant_id uuid,display_name text,role text,active boolean,user_id uuid,pin_hash text,stamp_pin_digits int);
 CREATE TABLE staff_invitations(token_hash text PRIMARY KEY,user_id uuid,expires_at timestamptz,used_at timestamptz);
 `);
 await migrateTransactionalMail({query:sql=>db.exec(sql)});
 await migrateDriverAccess({query:sql=>db.exec(sql)});
 await db.query("INSERT INTO restaurants VALUES($1,$2,'A','restaurant'),($3,$3,'Other','restaurant')",[restaurant,company,other]);
 await db.query("INSERT INTO users(id,company_id,status,role,must_change_password) VALUES($1,$2,'active','owner',false),($3,$2,'active','manager',false)",[owner,company,manager]);
 await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour'),($3,$4,now()+interval '1 hour')",[owner,hash(ownerToken),manager,hash(otherToken)]);
 await db.query("INSERT INTO personnel_unlocks VALUES($1,$2,$3,now()+interval '3 minutes')",[hash(unlockToken),hash(ownerToken),owner]);
 const waiter={restaurantId:restaurant,email:'waiter@example.test',delivery:'share'};
 for(const opts of [{unlock:''},{token:otherToken},{origin:'https://invalid.example'}])assert.equal((await request('/api/v1/waiters',waiter,opts)).status,403);
 assert.equal((await request('/api/v1/waiters',{...waiter,restaurantId:other})).status,404);
 const staff=await request('/api/v1/waiters',waiter);assert.equal(staff.status,201);
 const link=new URL(staff.data.invitationLink);assert.equal(link.pathname,'/service/');assert.match(link.hash,/^#activate=[a-f0-9]{64}$/);
 assert.equal((await db.query('SELECT token_hash FROM staff_invitations')).rows[0].token_hash,hash(link.hash.slice(10)));
 const confirmation={token:link.hash.slice(10),name:'Test Waiter',password:'Synthetic-42!',pin:'1234',confirmPin:'1234'};
 assert.equal((await request('/api/v1/staff/confirm',confirmation)).status,200);assert.equal((await request('/api/v1/staff/confirm',confirmation)).status,400);
 const driver={ownerToken,restaurantId:restaurant,name:'Driver Test',email:'driver@example.test',delivery:'share',unlockToken};
 await assert.rejects(inviteDriver(db,{...driver,unlockToken:''}),{status:403});
 await assert.rejects(inviteDriver(db,{...driver,ownerToken:otherToken}),{status:403});
 await assert.rejects(inviteDriver(db,{...driver,restaurantId:other}),{status:403});
 const invitation=await db.transaction(tx=>inviteDriver(tx,driver));assert.equal(invitation.mailStatus,'manual');
 const dl=new URL(invitation.invitationLink);assert.equal(dl.pathname,'/fahrer/');assert.match(dl.hash,/^#activate=[a-f0-9]{64}$/);
 assert.equal((await db.query('SELECT invitation_hash FROM driver_accounts')).rows[0].invitation_hash,hash(dl.hash.slice(10)));
 const driverLogin=await db.transaction(tx=>redeemDriverLink(tx,{token:dl.hash.slice(10),kind:'activate',password:'sicheres-passwort'}));
 assert.equal(driverLogin.restaurantId,restaurant);
 assert.equal((await driverSession(db,driverLogin.token)).id,invitation.id);
 await assert.rejects(db.transaction(tx=>redeemDriverLink(tx,{token:dl.hash.slice(10),kind:'activate',password:'sicheres-passwort'})),{status:400});
 assert.equal((await db.query('SELECT count(*)::int AS count FROM transactional_mail')).rows[0].count,0);
 const config={SMTP_HOST:'synthetic.invalid',SMTP_USER:'synthetic',SMTP_PASSWORD:'synthetic',SMTP_FROM:'sender@example.test',SMTP_PORT:'587'};
 const previous=Object.fromEntries(Object.keys(config).map(key=>[key,process.env[key]]));
 try{Object.assign(process.env,config);const queued=await request('/api/v1/waiters',{...waiter,email:'emailwaiter@example.test',delivery:'email'});assert.equal(queued.status,201);assert.equal(queued.data.invitationLink,undefined);}finally{for(const key of Object.keys(config)){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
 const emailed=await db.transaction(tx=>inviteDriver(tx,{...driver,email:'emaildriver@example.test',delivery:'email'}));assert.equal(emailed.mailStatus,'queued');assert.equal(emailed.invitationLink,undefined);
 assert.equal((await db.query('SELECT count(*)::int AS count FROM transactional_mail')).rows[0].count,2);
 // App link email for existing accounts does not create another account or disclose tokens.
 try{
  Object.assign(process.env,config);
  const existing={...waiter,delivery:'install'};
  assert.equal((await request('/api/v1/waiters',existing)).status,200);
  assert.equal((await request('/api/v1/waiters',existing)).status,200);
  assert.equal((await request('/api/v1/waiters',{...existing,restaurantId:other})).status,404);
  assert.equal((await request('/api/v1/waiters',existing,{token:otherToken})).status,403);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM transactional_mail WHERE starts_with(dedupe_key,'staff-install:')")).rows[0].count,1);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM users WHERE email=$1",[waiter.email])).rows[0].count,1);
 }finally{for(const key of Object.keys(config)){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}}
 console.log('Isolated invitations: owner and PIN scope, no foreign tenant, manual one-use activation for waiter and driver, unchanged encrypted email queue. No actual mail sent.');
}finally{await db.close();}
