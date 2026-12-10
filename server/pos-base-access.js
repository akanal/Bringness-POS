// Match the online POS entitlement to the actual paid/licensed period, not an old default feature row.
export function hasPosBaseAccess(features,entitlements,now=Date.now()){
 const active=(row)=>row?.status==='active'&&(!row.ends_at||Date.parse(row.ends_at)>now||Boolean(row.grace_until&&Date.parse(row.grace_until)>now));
 const base=features.find(row=>row.feature_code==='pos_base');
 const restaurant=features.find(row=>row.feature_code==='restaurant');
 const paid=(codes)=>entitlements.some(row=>codes.includes(row.code)&&row.status==='active'&&(!row.current_period_end||Date.parse(row.current_period_end)>now));
 if(paid(['download_license']))return true;
 if(active(restaurant))return true; // Existing restaurant contracts remain valid.
 if(!active(base))return false;
 if(base.payment_status==='manual')return true;
 if(base.payment_status==='trial')return Boolean(base.ends_at&&Date.parse(base.ends_at)>now);
 if(paid(['pos_base_monthly','online_monthly']))return true;
 // Paid features have a bounded period. Grace must not originate from an unpaid default row.
 return Boolean(base.ends_at&&(Date.parse(base.ends_at)>now||base.grace_until&&Date.parse(base.grace_until)>now));
}
export async function readPosBaseAccess(db,companyId){
 const features=await db.query('SELECT feature_code,status,ends_at,grace_until,payment_status FROM company_features WHERE company_id=$1 AND feature_code IN (\'pos_base\',\'restaurant\')',[companyId]);
 const entitlements=await db.query('SELECT bp.code,ce.status,ce.current_period_end FROM company_entitlements ce JOIN billing_plans bp ON bp.id=ce.plan_id WHERE ce.company_id=$1',[companyId]);
 return hasPosBaseAccess(features.rows,entitlements.rows);
}
