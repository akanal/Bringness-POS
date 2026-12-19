import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {hasPosBaseAccess} from '../pos-base-access.js';
import {PGlite} from '@electric-sql/pglite';
import {reserveCheckout} from '../billing-checkout-guard.js';
import {grantMerchantTrial,migrateMerchantTrial,trialFeatures,createMerchantTrialHandler,readMerchantTrialPaymentReadiness,endMerchantTrial} from '../merchant-trial.js';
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
 await pg.exec(`CREATE TABLE companies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text);
 CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),status text,must_change_password boolean,company_id uuid REFERENCES companies(id),email text UNIQUE,password_hash text,display_name text,role text);
 CREATE TABLE sessions(user_id uuid,token_hash text,expires_at timestamptz);
 CREATE TABLE platform_admins(user_id uuid,active boolean);
 CREATE TABLE company_features(company_id uuid,feature_code text,status text,starts_at timestamptz,ends_at timestamptz,grace_until timestamptz,payment_status text,primary key(company_id,feature_code));
 CREATE TABLE company_entitlements(company_id uuid);
 CREATE TABLE billing_checkout_guards(company_id uuid,status text);
 CREATE TABLE billing_transactions(company_id uuid,status text);
 CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text);
 CREATE TABLE delivery_mollie_connections(seller_company_id uuid,status text);
 INSERT INTO companies VALUES('${tenant}'),('${paid}');
 INSERT INTO users VALUES('${admin}','active',false);
 INSERT INTO platform_admins VALUES('${admin}',true);
 INSERT INTO company_entitlements VALUES('${paid}');
 INSERT INTO company_features VALUES('${tenant}','pos_base','active',now(),NULL,NULL,'ok');`);
 await pg.query('INSERT INTO sessions VALUES($1,$2,now()+interval \'1 day\')',[admin,crypto.createHash('sha256').update('synthetic').digest('hex')]);
 await migrateMerchantTrial(db);
 const registration=(await readFile(new URL('../index.js',import.meta.url),'utf8')).split('\n').find(line=>line.startsWith('if(p==="/api/v1/auth/register"'));
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const register=new AsyncFunction('p','req','res','body','pool','validPassword','passwordMessage','hash','json','session',registration);
 let reply;
 await register('/api/v1/auth/register',{method:'POST'},{},async()=>({name:'New merchant',email:'new@example.test',password:'synthetic',trialProfile:'restaurant_counter',confirmed:true}),pool,()=>true,'',async()=> 'synthetic-hash',(_res,status,data)=>{reply={status,...data};},async()=> 'synthetic-owner-session');
 assert.equal(reply.status,201);assert.equal(reply.token,'synthetic-owner-session');assert.equal(reply.trial,undefined);
 const newTenant=(await pg.query('SELECT company_id FROM users WHERE id=$1',[reply.user.id])).rows[0].company_id;
 assert.equal(hasPosBaseAccess((await pg.query('SELECT * FROM company_features WHERE company_id=$1',[newTenant])).rows,[]),false);

 // Registration does not grant features or start a clock. Only the authenticated
 // platform administrator starts the trial for a previously unlicensed company.
 assert.equal((await pg.query('SELECT count(*)::int n FROM merchant_trials WHERE company_id=$1',[newTenant])).rows[0].n,0);
 assert.equal((await pg.query('SELECT count(*)::int n FROM company_features WHERE company_id=$1',[newTenant])).rows[0].n,0);
 await assert.rejects(grantMerchantTrial(pool,{companyId:newTenant,profile:'restaurant_counter',token:'wrong'}),/trial_forbidden/);
 const approved=await grantMerchantTrial(pool,{companyId:newTenant,profile:'restaurant_counter',token:'synthetic'});
 assert.equal(new Date(approved.ends_at)-new Date(approved.starts_at),90*86400000);
 assert.equal((await pg.query('SELECT grant_source FROM merchant_trials WHERE company_id=$1',[newTenant])).rows[0].grant_source,'platform_admin');
 assert.equal((await pg.query("SELECT count(*)::int n FROM company_features WHERE company_id=$1 AND payment_status='trial'",[newTenant])).rows[0].n,7);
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
 const restaurant='10000000-0000-0000-0000-000000000005';
 await pg.query("INSERT INTO restaurants VALUES($1,$2,'Mode Test')",[restaurant,tenant]);
 await pg.query("INSERT INTO restaurants VALUES('10000000-0000-0000-0000-000000000006',$1,'Foreign')",[paid]);
 await pg.query("INSERT INTO delivery_mollie_connections VALUES($1,'verified')",[tenant]);
 const ready=await readMerchantTrialPaymentReadiness(pool,{companyId:tenant,token:'synthetic',saveTasteModeForRestaurant:id=>id===restaurant?'live':'test'});
 assert.equal(ready.trial.active,true);assert.equal(ready.locations.length,1);
 assert.equal(ready.locations[0].saveTasteMode,'live_configured');assert.equal(ready.merchantConnectionStatus,'verified');assert.equal(ready.payoutVerified,false);
 assert.equal(ready.marketplaceOnline,'production_acceptance_required');
 await assert.rejects(readMerchantTrialPaymentReadiness(pool,{companyId:tenant,token:'wrong'}),/trial_forbidden/);
 const otherReady=await readMerchantTrialPaymentReadiness(pool,{companyId:paid,token:'synthetic'});
 assert.equal(otherReady.trial,null);assert.equal(otherReady.locations[0].name,'Foreign');assert.equal(otherReady.merchantConnectionStatus,'not_connected');
 // An independently acquired/manual feature is preserved; revenue records are untouched.
 await pg.query("UPDATE company_features SET payment_status='manual',ends_at=NULL WHERE company_id=$1 AND feature_code='display_control'",[tenant]);
 await pg.query("INSERT INTO billing_transactions VALUES($1,'paid')",[tenant]);
 await assert.rejects(endMerchantTrial(pool,{companyId:tenant,token:'wrong'}),/trial_forbidden/);
 assert.equal((await request('synthetic',{companyId:tenant,action:'end'})).status,400);
 assert.equal((await request('synthetic',{companyId:paid,action:'end',confirmed:true})).status,404);
 const ended=await request('synthetic',{companyId:tenant,action:'end',confirmed:true});
 assert.equal(ended.status,200);assert.equal(ended.payload.trial.active,false);assert(ended.payload.trial.revoked_at);
 const rows=(await pg.query('SELECT feature_code,status,payment_status,ends_at FROM company_features WHERE company_id=$1',[tenant])).rows;
 assert.equal(rows.filter(r=>r.status==='inactive'&&r.payment_status==='trial').length,3);
 assert.equal(rows.find(r=>r.feature_code==='display_control').status,'active');
 assert.equal((await pg.query("SELECT * FROM billing_transactions WHERE company_id=$1 AND status='paid'",[tenant])).rows.length,1);
 const repeat=await endMerchantTrial(pool,{companyId:tenant,token:'synthetic'});
 assert.equal(repeat.replayed,true);assert.equal(+new Date(repeat.revoked_at),+new Date(ended.payload.trial.revoked_at));
 await assert.rejects(grantMerchantTrial(pool,{companyId:tenant,profile:'retail',token:'synthetic'}),/trial_already_ended/);
 assert.equal((await readMerchantTrialPaymentReadiness(pool,{companyId:tenant,token:'synthetic'})).trial.active,false);


 }finally{await pg.close();}
});
