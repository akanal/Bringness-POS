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
  const prior=(await db.query('SELECT profile,starts_at,ends_at FROM merchant_trials WHERE company_id=$1',[companyId])).rows[0];
  if(prior){
   if(prior.profile!==profile)throw new Error('trial_already_granted');
   await db.query('COMMIT');
   return {...prior,replayed:true};
  }
  if((await db.query('SELECT 1 FROM company_entitlements WHERE company_id=$1 LIMIT 1',[companyId])).rowCount)throw new Error('trial_existing_license');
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
function validUuid(v){return typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)}
