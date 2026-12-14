import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {reserveCheckout} from '../billing-checkout-guard.js';
import {grantMerchantTrial,migrateMerchantTrial,trialFeatures,createMerchantTrialHandler} from '../merchant-trial.js';
const admin='10000000-0000-0000-0000-000000000001', tenant='10000000-0000-0000-0000-000000000002', paid='10000000-0000-0000-0000-000000000003';
test('profiles preserve incompatible QR choices',()=>{
 assert.deepEqual(trialFeatures('retail'),['pos_base','personnel','ean_scanner','display_control']);
 assert(trialFeatures('restaurant_center').includes('center'));
 assert(!trialFeatures('restaurant_center').includes('table_qr'));
 assert(!trialFeatures('restaurant_table').includes('center'));
 assert.throws(()=>trialFeatures('unknown'),/invalid_trial_profile/);
});
test('real SQL trial grant, replay, declined authorization, paid tenant unchanged',async()=>{
 const pg=new PGlite();
 const db={query:async(sql,params)=>{const r=await pg.query(sql,params);return {...r,rowCount:r.rows.length||r.affectedRows||0};},release(){}};
 const pool={connect:async()=>db};
 try{
 await pg.exec(`CREATE TABLE companies(id uuid PRIMARY KEY);
 CREATE TABLE users(id uuid PRIMARY KEY,status text,must_change_password boolean);
 CREATE TABLE sessions(user_id uuid,token_hash text,expires_at timestamptz);
 CREATE TABLE platform_admins(user_id uuid,active boolean);
 CREATE TABLE company_features(company_id uuid,feature_code text,status text,starts_at timestamptz,ends_at timestamptz,grace_until timestamptz,payment_status text,primary key(company_id,feature_code));
 CREATE TABLE company_entitlements(company_id uuid);
 CREATE TABLE billing_checkout_guards(company_id uuid,status text);
 CREATE TABLE billing_transactions(company_id uuid,status text);
 INSERT INTO companies VALUES('${tenant}'),('${paid}');
 INSERT INTO users VALUES('${admin}','active',false);
 INSERT INTO platform_admins VALUES('${admin}',true);
 INSERT INTO company_entitlements VALUES('${paid}');
 INSERT INTO company_features VALUES('${tenant}','pos_base','active',now(),NULL,NULL,'ok');`);
 await pg.query('INSERT INTO sessions VALUES($1,$2,now()+interval \'1 day\')',[admin,crypto.createHash('sha256').update('synthetic').digest('hex')]);
 await migrateMerchantTrial(db);
 await assert.rejects(grantMerchantTrial(pool,{companyId:tenant,profile:'retail',token:'wrong'}),/trial_forbidden/);
 await assert.rejects(grantMerchantTrial(pool,{companyId:paid,profile:'retail',token:'synthetic'}),/trial_existing_license/);
 await pg.query("INSERT INTO billing_checkout_guards VALUES($1,'creating')",[tenant]);
 await assert.rejects(grantMerchantTrial(pool,{companyId:tenant,profile:'retail',token:'synthetic'}),/trial_existing_checkout/);
 await pg.query('DELETE FROM billing_checkout_guards');
 const t=await grantMerchantTrial(pool,{companyId:tenant,profile:'retail',token:'synthetic'});
 assert.equal(t.replayed,false);
 let approvalCalls=0;
 const blocked=await reserveCheckout(pool,{company_id:tenant},{id:'10000000-0000-0000-0000-000000000004',code:'pos_base_monthly'},async()=>{approvalCalls++;return true});
 assert.equal(blocked.code,'TRIAL_ACTIVE');assert.equal(approvalCalls,0);
 const handler=createMerchantTrialHandler(pool);
 const request=async(token,body)=>{
  const req={method:'POST',url:'/api/v1/platform/merchant-trials',headers:{authorization:'Bearer '+token},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body))}};
  let status,payload;const res={writeHead(s){status=s},end(s){payload=JSON.parse(s)}};
  await handler(req,res);return {status,payload};
 };
 assert.equal((await request('wrong',{companyId:tenant,profile:'retail',confirmed:true})).status,403);
 assert.equal((await request('synthetic',{companyId:tenant,profile:'retail'})).status,400);
 assert.equal((await request('synthetic',{companyId:tenant,profile:'retail',confirmed:true})).status,200);

 assert.equal(new Date(t.ends_at)-new Date(t.starts_at),90*86400000);
 const again=await grantMerchantTrial(pool,{companyId:tenant,profile:'retail',token:'synthetic'});
 assert.equal(again.replayed,true);assert.equal(+new Date(again.ends_at),+new Date(t.ends_at));
 await assert.rejects(grantMerchantTrial(pool,{companyId:tenant,profile:'restaurant_table',token:'synthetic'}),/trial_already_granted/);
 const f=await pg.query('SELECT feature_code,payment_status,ends_at FROM company_features WHERE company_id=$1',[tenant]);
 assert.equal(f.rows.length,4);assert(f.rows.every(r=>r.payment_status==='trial'&&+new Date(r.ends_at)===+new Date(t.ends_at)));
 assert.equal((await pg.query('SELECT * FROM company_features WHERE company_id=$1',[paid])).rows.length,0);
 }finally{await pg.close();}
});
