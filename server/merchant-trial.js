import crypto from 'node:crypto';
import {moduleCatalog} from './module-catalog.js';

const common=['pos_base','personnel','ean_scanner','display_control'];
const options=Object.freeze({
 retail:common,
 restaurant_table:[...common,'kitchen','table_management','table_qr'],
 restaurant_counter:[...common,'kitchen','table_management','counter_qr'],
 restaurant_center:[...common,'kitchen','table_management','center']
});
export function trialFeatures(profile){
 const features=Object.hasOwn(options,profile)?options[profile]:null;
 if(!features)throw new Error('invalid_trial_profile');
 if(features.some(f=>f!=='pos_base'&&!Object.values(moduleCatalog).some(p=>p.feature===f)))throw new Error('invalid_trial_catalog');
 return [...features];
}
export async function migrateMerchantTrial(db){
 await db.query(`CREATE TABLE IF NOT EXISTS merchant_trials (
 company_id uuid PRIMARY KEY REFERENCES companies(id),
 granted_by uuid NOT NULL REFERENCES users(id),
 profile text NOT NULL,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 CHECK(ends_at>starts_at)
 )`);
 await db.query("ALTER TABLE merchant_trials ADD COLUMN IF NOT EXISTS grant_source text NOT NULL DEFAULT 'platform_admin'");
 await db.query('ALTER TABLE merchant_trials ADD COLUMN IF NOT EXISTS revoked_at timestamptz');
 await db.query('ALTER TABLE merchant_trials ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES users(id)');
}
// Only called from the POS registration transaction after creating a fresh company and owner.
export async function grantNewMerchantTrial(db,{companyId,ownerId,profile='retail'}){
 const features=trialFeatures(profile);
 if(!validUuid(companyId)||!validUuid(ownerId))throw new Error('invalid_trial_request');
 const trial=(await db.query(`INSERT INTO merchant_trials(company_id,granted_by,profile,starts_at,ends_at,grant_source)
 VALUES($1,$2,$3,now(),now()+interval '90 days','registration') RETURNING profile,starts_at,ends_at`,[companyId,ownerId,profile])).rows[0];
 for(const feature of features)await db.query(`INSERT INTO company_features(company_id,feature_code,status,starts_at,ends_at,grace_until,payment_status)
 VALUES($1,$2,'active',$3,$4,NULL,'trial')`,[companyId,feature,trial.starts_at,trial.ends_at]);
 return trial;
}
// Invoked behind the platform-admin route. No provider onboarding, charge, payout,
// password or subscription is created. Only a previously unlicensed tenant qualifies.
export async function grantMerchantTrial(pool,{companyId,profile,token}){
 const features=trialFeatures(profile);
 if(typeof token!=='string'||!token||!validUuid(companyId))throw new Error('invalid_trial_request');
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const actor=(await db.query(`SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id
   JOIN platform_admins pa ON pa.user_id=u.id AND pa.active=true
   WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp()
   AND u.status='active' AND NOT coalesce(u.must_change_password,false)
   FOR SHARE OF s,u,pa`,[crypto.createHash('sha256').update(token).digest('hex')])).rows[0];
  if(!actor)throw new Error('trial_forbidden');
  if(!(await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE',[companyId])).rowCount)throw new Error('trial_company_missing');
  const prior=(await db.query('SELECT profile,starts_at,ends_at,revoked_at FROM merchant_trials WHERE company_id=$1',[companyId])).rows[0];
  if(prior){
   if(prior.revoked_at)throw new Error('trial_already_ended');
   if(prior.profile!==profile)throw new Error('trial_already_granted');
   await db.query('COMMIT');
   return {...prior,replayed:true};
  }
  if((await db.query('SELECT 1 FROM company_entitlements WHERE company_id=$1 LIMIT 1',[companyId])).rowCount)throw new Error('trial_existing_license');
  if((await db.query("SELECT 1 FROM billing_checkout_guards WHERE company_id=$1 AND status<>'resolved' LIMIT 1",[companyId])).rowCount || (await db.query("SELECT 1 FROM billing_transactions WHERE company_id=$1 AND status IN ('open','pending','authorized','paid') LIMIT 1",[companyId])).rowCount)throw new Error('trial_existing_checkout');
  const draftsInstalled=(await db.query("SELECT to_regclass('shop_order_drafts') IS NOT NULL AS installed")).rows[0]?.installed;
  if(draftsInstalled&&(await db.query("SELECT 1 FROM shop_order_drafts WHERE company_id=$1 AND status='draft' LIMIT 1",[companyId])).rowCount)throw new Error('trial_existing_checkout');
  const existing=(await db.query('SELECT feature_code,status,payment_status,ends_at,grace_until FROM company_features WHERE company_id=$1 FOR UPDATE',[companyId])).rows;
  // Legacy auto-created base row is not a paid or manual entitlement.
  if(existing.some(f=>f.feature_code!=='pos_base'||f.status!=='active'||f.payment_status!=='ok'||f.ends_at!==null||f.grace_until!==null))throw new Error('trial_existing_features');
  const trial=(await db.query(`INSERT INTO merchant_trials(company_id,granted_by,profile,starts_at,ends_at)
   VALUES($1,$2,$3,now(),now()+interval '90 days') RETURNING profile,starts_at,ends_at`,[companyId,actor.id,profile])).rows[0];
  for(const feature of features){
   const result=await db.query(`INSERT INTO company_features(company_id,feature_code,status,starts_at,ends_at,grace_until,payment_status)
    VALUES($1,$2,'active',$3,$4,NULL,'trial')
    ON CONFLICT(company_id,feature_code) DO UPDATE SET status='active',starts_at=EXCLUDED.starts_at,ends_at=EXCLUDED.ends_at,grace_until=NULL,payment_status='trial'
    WHERE company_features.feature_code='pos_base' AND company_features.status='active' AND company_features.payment_status='ok'
    AND company_features.ends_at IS NULL AND company_features.grace_until IS NULL`,[companyId,feature,trial.starts_at,trial.ends_at]);
   if(result.rowCount!==1)throw new Error('trial_feature_conflict');
  }
  await db.query('COMMIT');return {...trial,replayed:false};
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
// Terminate only this grant. Never cancel provider payments, delete records or touch paid/manual entitlements.
export async function endMerchantTrial(pool,{companyId,token}){
 if(!validUuid(companyId)||typeof token!=='string'||!token)throw new Error('invalid_trial_request');
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const actor=(await db.query(`SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id
   JOIN platform_admins pa ON pa.user_id=u.id AND pa.active=true
   WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp()
   AND u.status='active' AND NOT coalesce(u.must_change_password,false)
   FOR SHARE OF s,u,pa`,[crypto.createHash('sha256').update(token).digest('hex')])).rows[0];
  if(!actor)throw new Error('trial_forbidden');
  if(!(await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE',[companyId])).rowCount)throw new Error('trial_company_missing');
  const prior=(await db.query('SELECT profile,starts_at,ends_at,revoked_at,ends_at>clock_timestamp() AS running FROM merchant_trials WHERE company_id=$1 FOR UPDATE',[companyId])).rows[0];
  if(!prior)throw new Error('trial_missing');
  if(prior.revoked_at||!prior.running){await db.query('COMMIT');return {...prior,active:false,replayed:true};}
  const trial=(await db.query('UPDATE merchant_trials SET revoked_at=clock_timestamp(),revoked_by=$2 WHERE company_id=$1 RETURNING profile,starts_at,ends_at,revoked_at',[companyId,actor.id])).rows[0];
  await db.query(`UPDATE company_features SET status='inactive',ends_at=least(ends_at,(SELECT revoked_at FROM merchant_trials WHERE company_id=$1)),grace_until=NULL
   WHERE company_id=$1 AND payment_status='trial' AND feature_code=ANY($2::text[])
   AND starts_at=(SELECT starts_at FROM merchant_trials WHERE company_id=$1)
   AND ends_at=(SELECT ends_at FROM merchant_trials WHERE company_id=$1)`,[companyId,trialFeatures(trial.profile)]);
  await db.query('COMMIT');return {...trial,active:false,replayed:false};
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
function validUuid(v){return typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)}

// Read-only, tenant-bound platform diagnostic; no provider requests or secrets.
// A configured/verified connection is not evidence of a received payment.
export async function readMerchantTrialPaymentReadiness(pool,{companyId,token,saveTasteModeForRestaurant}){
 if(!validUuid(companyId)||typeof token!=='string'||!token)throw new Error('invalid_trial_request');
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const actor=(await db.query(`SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id
   JOIN platform_admins pa ON pa.user_id=u.id AND pa.active=true
   WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp()
   AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u,pa`,
   [crypto.createHash('sha256').update(token).digest('hex')])).rows[0];
  if(!actor)throw new Error('trial_forbidden');
  if(!(await db.query('SELECT id FROM companies WHERE id=$1 FOR SHARE',[companyId])).rowCount)throw new Error('trial_company_missing');
  const trial=(await db.query('SELECT profile,starts_at,ends_at,revoked_at,(revoked_at IS NULL AND ends_at>clock_timestamp()) AS active FROM merchant_trials WHERE company_id=$1',[companyId])).rows[0]||null;
  const merchant=(await db.query('SELECT status FROM delivery_mollie_connections WHERE seller_company_id=$1',[companyId])).rows[0];
  const restaurants=(await db.query('SELECT id,name FROM restaurants WHERE company_id=$1 ORDER BY name,id',[companyId])).rows;
  const locations=restaurants.map(r=>({id:r.id,name:r.name,saveTasteMode:typeof saveTasteModeForRestaurant==='function'?(saveTasteModeForRestaurant(r.id)==='live'?'live_configured':'test'):'unavailable'}));
  const result={trial,merchantConnectionStatus:merchant?.status||'not_connected',locations,
   // Existing limits, not blanket grants. Cash acceptance uses the existing POS checkout;
   // terminal card settlement and regular marketplace production payment are not enabled by this feature.
   posCash:'existing_checkout',posTerminalCard:'provider_verification_required',
   marketplaceOnline:'production_acceptance_required',generalDeliveryOnline:'production_acceptance_required',
   payoutVerified:false};
  await db.query('COMMIT');return result;
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
export function createMerchantTrialHandler(pool,{saveTasteModeForRestaurant}={}){
 return async(req,res)=>{
  const url=new URL(req.url,'http://local');
  if(url.pathname!=='/api/v1/platform/merchant-trials')return false;
  const send=(status,payload)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(payload));return true};
  if(!['GET','POST'].includes(req.method))return send(405,{error:'Methode nicht erlaubt'});
  const token=/^Bearer ([^\s]{1,512})$/i.exec(String(req.headers.authorization||''))?.[1];
  if(!token)return send(401,{error:'Nicht angemeldet'});
  try{
   if(req.method==='GET')return send(200,await readMerchantTrialPaymentReadiness(pool,{companyId:url.searchParams.get('companyId'),token,saveTasteModeForRestaurant}));
   let raw='',length=0;
   for await(const chunk of req){length+=Buffer.byteLength(chunk);if(length>4096)return send(413,{error:'Anfrage zu groß'});raw+=chunk.toString();}
   let b;try{b=JSON.parse(raw);}catch{return send(400,{error:'Ungültige Anfrage'});}
   if(!b||b.confirmed!==true)return send(400,{error:'Ausdrückliche Bestätigung erforderlich'});
   if(b.action==='end'){const trial=await endMerchantTrial(pool,{companyId:b.companyId,token});return send(200,{trial});}
   if(b.action!==undefined&&b.action!=='grant')return send(400,{error:'Ungültige Aktion'});
   const trial=await grantMerchantTrial(pool,{companyId:b.companyId,profile:b.profile,token});
   return send(trial.replayed?200:201,{trial});
  }catch(e){
   const codes={invalid_trial_profile:400,invalid_trial_request:400,trial_forbidden:403,trial_company_missing:404,trial_existing_license:409,trial_existing_features:409,trial_existing_checkout:409,trial_already_granted:409,trial_already_ended:409,trial_missing:404,trial_feature_conflict:409};
   return send(codes[e.message]||500,{error:codes[e.message]?e.message:'Testzugang konnte nicht eingerichtet werden'});
  }
 };
}
