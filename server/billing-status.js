import {hasPosBaseAccess} from './pos-base-access.js';
import crypto from "node:crypto";
import {billingPolicy} from "./billing-policy.js";
import pg from "pg";

const pool=new pg.Pool({
  connectionString:process.env.DATABASE_URL,
  ssl:process.env.NODE_ENV==="production"?{rejectUnauthorized:false}:false,
});

function send(res,status,payload){
  res.writeHead(status,{"content-type":"application/json","cache-control":"no-store"});
  res.end(JSON.stringify(payload));
}

function bearer(req){return String(req.headers.authorization||"").replace(/^Bearer\s+/i,"")}

async function currentUser(req){
  const token=bearer(req);
  if(!token)return null;
  const tokenHash=crypto.createHash("sha256").update(token).digest("hex");
  const q=await pool.query(`
    SELECT u.id,u.company_id,u.role
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active' AND NOT coalesce(u.must_change_password,false)
  `,[tokenHash]);
  return q.rows[0]||null;
}

export async function handleBillingStatus(req,res){
  const pathname=new URL(req.url,"http://localhost").pathname;
  if(pathname!=="/api/v1/billing/status")return false;
  if(req.method!=="GET"){send(res,405,{error:"Methode nicht erlaubt"});return true}

  const user=await currentUser(req);
  if(!user){send(res,401,{error:"Nicht angemeldet"});return true}

  if(!["owner","admin"].includes(user.role)){send(res,403,{error:"Abrechnungsdaten nur für die Betriebsverwaltung"});return true}

  const [plans,features,entitlements]=await Promise.all([
    pool.query(`SELECT bp.code,bp.name,bp.billing_type,bp.amount_cents,bp.currency,bp.active,
      t.monthly_net_cents,t.note special_note FROM billing_plans bp
      LEFT JOIN company_billing_terms t ON t.plan_code=bp.code AND t.company_id=$1 ORDER BY bp.code`,[user.company_id]),
    pool.query(`SELECT feature_code,status,starts_at,ends_at,grace_until,payment_status FROM company_features WHERE company_id=$1`,[user.company_id]),
    pool.query(`SELECT bp.code,ce.status,ce.current_period_end,ce.purchased_at FROM company_entitlements ce JOIN billing_plans bp ON bp.id=ce.plan_id WHERE ce.company_id=$1 ORDER BY ce.created_at DESC`,[user.company_id])
  ]);

  const featureMap=new Map(features.rows.map(row=>[row.feature_code,row]));
  const activeFeature=code=>{
    const row=featureMap.get(code);
    if(!row||row.status!=="active")return false;
    const end=row.ends_at?new Date(row.ends_at).getTime():null;
    const grace=row.grace_until?new Date(row.grace_until).getTime():null;
    const now=Date.now();
    return (!end||end>now)||Boolean(grace&&grace>now);
  };

  const download=entitlements.rows.some(row=>row.code==='download_license'&&row.status==='active');
  const baseEntitlement=entitlements.rows.some(row=>row.code==='pos_base_monthly'&&row.status==='active'&&(!row.current_period_end||new Date(row.current_period_end)>new Date()));
  const baseAccess=hasPosBaseAccess(features.rows,entitlements.rows);
  const policy=billingPolicy({baseAccess,base:baseAccess&&(baseEntitlement||(['trial','manual'].includes(featureMap.get('pos_base')?.payment_status)&&activeFeature('pos_base'))),restaurant:activeFeature('restaurant'),tableQr:activeFeature('table_qr'),tableManagement:activeFeature('table_management'),counterQr:activeFeature('counter_qr'),center:activeFeature('center'),personnel:activeFeature('personnel'),kitchen:activeFeature('kitchen'),eanScanner:activeFeature('ean_scanner'),displayControl:activeFeature('display_control'),legacyTableQr:activeFeature('table_qr')&&entitlements.rows.some(r=>r.code==='table_qr_monthly'&&r.purchased_at&&new Date(r.purchased_at)<new Date('2026-10-17T08:19:00Z')),download});
  const state={...policy.features,pos_base:baseAccess},dependencyState=policy.plans;

  const latestEntitlement=new Map();
  for(const row of entitlements.rows){if(!latestEntitlement.has(row.code))latestEntitlement.set(row.code,row)}

  send(res,200,{
    features:state,
    downloadOnly:download&&!state.restaurant,
    featureRows:features.rows,
    plans:plans.rows.filter(plan=>plan.code!=='restaurant_monthly'||activeFeature('restaurant')).map(plan=>{
      const ent=latestEntitlement.get(plan.code)||null;
      const dependency=dependencyState[plan.code]||{eligible:true,requires:[]};
      const active=dependency.active;
      return {
        code:plan.code,
        name:plan.name,
        billingType:plan.billing_type,
        amount:(plan.monthly_net_cents??plan.amount_cents)/100,
        standardAmount:plan.amount_cents/100,
        specialNote:plan.special_note||null,
        currency:plan.currency,
        active,
        eligible:active?false:dependency.eligible,
        requires:dependency.requires,
        included:Boolean(dependency.included),
        entitlement:ent?{status:ent.status,currentPeriodEnd:ent.current_period_end,purchasedAt:ent.purchased_at}:null
      };
    })
  });
  return true;
}
