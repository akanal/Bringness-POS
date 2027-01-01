import crypto from 'node:crypto';import {readJsonObject} from './http-body.js';import {billingPolicy} from './billing-policy.js';import {setupDefaults,setupChoices,setupHash,setupFail,setupProgress,setupModules} from './pos-setup-core.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function migratePosSetup(db){await db.query(`CREATE TABLE IF NOT EXISTS pos_setup_progress(restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,version int NOT NULL DEFAULT 0,choices jsonb NOT NULL,reviews jsonb NOT NULL DEFAULT '{}',completion_digest text,completed_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now());CREATE TABLE IF NOT EXISTS pos_setup_requests(restaurant_id uuid REFERENCES restaurants(id) ON DELETE CASCADE,request_id uuid,request_hash text NOT NULL,PRIMARY KEY(restaurant_id,request_id));`)}
async function actor(db,req,rid,lock=false){const raw=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization||'')?.[1];const u=raw?(await db.query("SELECT u.id,u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active' AND NOT coalesce(u.must_change_password,false)",[crypto.createHash('sha256').update(raw).digest('hex')])).rows[0]:null;if(!u)setupFail('Bitte anmelden.',401);if(!['owner','admin'].includes(u.role))setupFail('Nur für die Betriebsverwaltung.',403);if(!uuid.test(rid||''))setupFail('Betrieb auswählen.');const r=(await db.query('SELECT id,name,company_id,to_jsonb(restaurants)->>\'pos_operating_mode\' operating_mode FROM restaurants WHERE id=$1 AND company_id=$2'+(lock?' FOR UPDATE':''),[rid,u.company_id])).rows[0];if(!r)setupFail('Betrieb nicht gefunden.',404);return {u,r}}
const billingColumns='company_name,contact_name,street,postal_code,city,country,vat_id';
const businessFields={name:[2,120],company_name:[2,150],contact_name:[0,150],street:[3,200],postal_code:[3,20],city:[2,100],country:[2,100],vat_id:[0,50]};

async function saveBusiness(db,r,input,expectedDigest){
 const current=(await db.query('SELECT '+billingColumns+' FROM company_billing_profiles WHERE company_id=$1 FOR UPDATE',[r.company_id])).rows[0];
 if(expectedDigest!==setupHash([r.name,current||{}]))setupFail('Betriebs- oder Rechnungsdaten wurden geändert. Bitte neu laden.',409);
 const values=Object.entries(businessFields).map(([key,[min,max]])=>{
  const v=typeof input?.[key]==='string'?input[key].trim():null;
  if(v===null||v.length<min||v.length>max||/[\x00-\x1f\x7f]/.test(v))setupFail('Bitte Betriebsname und vollständige Rechnungsanschrift prüfen.');
  return v;
 });
 const [name,...billing]=values;
 const write=await db.query(`INSERT INTO company_billing_profiles(company_id,${billingColumns},updated_at)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()) ON CONFLICT(company_id) ${current
   ? 'DO UPDATE SET '+billingColumns.split(',').map(field=>field+'=EXCLUDED.'+field).join(',')+',updated_at=now()'
   : 'DO NOTHING'} RETURNING company_id`,[r.company_id,...billing]);
 if(!write.rowCount)setupFail('Rechnungsdaten wurden inzwischen angelegt. Bitte neu laden.',409);
 await db.query('UPDATE restaurants SET name=$1 WHERE id=$2 AND company_id=$3',[name,r.id,r.company_id]);
 return {...r,name};
}

export function createPosSetup(pool,{fiscalStatus=async()=>({ready:false,message:'Status nicht verfügbar.'}),env=process.env}={}){
 async function snapshot(db,r,state){
 const bp=(await db.query('SELECT company_name,contact_name,street,postal_code,city,country,vat_id FROM company_billing_profiles WHERE company_id=$1',[r.company_id])).rows[0]||{};
 const business={complete:r.name.trim().length>=2&&Object.entries({company_name:2,street:3,postal_code:3,city:2,country:2}).every(([k,n])=>String(bp[k]||'').trim().length>=n),digest:setupHash([r.name,bp])};
 const menu=(await db.query("SELECT count(*) FILTER(WHERE p.active)::int count,md5(coalesce(string_agg(md5(to_jsonb(p)::text),'' ORDER BY p.id),'')) digest FROM products p WHERE p.restaurant_id=$1",[r.id])).rows[0];
 const category=(await db.query("SELECT md5(coalesce(string_agg(md5(to_jsonb(c)::text),'' ORDER BY c.id),'')) digest FROM categories c WHERE c.restaurant_id=$1",[r.id])).rows[0];menu.categoryDigest=category.digest;
 const rows=(await db.query("SELECT feature_code FROM company_features WHERE company_id=$1 AND status='active' AND (ends_at IS NULL OR ends_at>now() OR grace_until>now())",[r.company_id])).rows;const set=new Set(rows.map(x=>x.feature_code));const entitlements=(await db.query("SELECT bp.code,ce.status,ce.purchased_at FROM company_entitlements ce JOIN billing_plans bp ON bp.id=ce.plan_id WHERE ce.company_id=$1",[r.company_id])).rows;const download=entitlements.some(x=>x.code==='download_license'&&x.status==='active'),legacyTableQr=set.has('table_qr')&&entitlements.some(x=>x.code==='table_qr_monthly'&&x.purchased_at&&new Date(x.purchased_at)<new Date('2026-10-17T08:19:00Z'));
 const features=Object.entries(billingPolicy({base:set.has('pos_base'),download,legacyTableQr,restaurant:set.has('restaurant'),tableManagement:set.has('table_management'),tableQr:set.has('table_qr'),counterQr:set.has('counter_qr'),center:set.has('center'),personnel:set.has('personnel'),kitchen:set.has('kitchen'),eanScanner:set.has('ean_scanner'),displayControl:set.has('display_control')}).features).filter(([,v])=>v).map(([k])=>k).sort();
 const checks=(await db.query("SELECT DISTINCT ON(kind) kind,outcome,event_number::text,created_at FROM pos_device_checks WHERE restaurant_id=$1 AND company_id=$2 ORDER BY kind,event_number DESC",[r.id,r.company_id])).rows;const devices=Object.fromEntries(checks.map(x=>[x.kind,x]));
 const displays=(await db.query("SELECT count(*)::int count,md5(coalesce(string_agg(md5(to_jsonb(d)::text),'' ORDER BY d.id),'')) digest FROM pos_displays d WHERE restaurant_id=$1",[r.id])).rows[0];
 const merchant=(await db.query("SELECT EXISTS(SELECT 1 FROM center_restaurants cr JOIN centers c ON c.id=cr.center_id JOIN center_mollie_credentials mc ON mc.restaurant_id=cr.restaurant_id WHERE cr.restaurant_id=$1 AND cr.active AND c.active AND cr.contract_status='signed' AND cr.payment_status='verified' AND cr.payment_mode IN ('online','choice') AND mc.verified_at IS NOT NULL AND mc.expires_at>now() AND mc.verified_at>now()-interval '24 hours') ready",[r.id])).rows[0];
 let originReady=false;try{originReady=new URL(env.CENTER_PAYMENT_ORIGIN).protocol==='https:'}catch{}const online={ready:features.includes('center')&&originReady&&env.CENTER_CHECKOUT_ENABLED==='true'&&env.CENTER_MOLLIE_MODE==='live'&&merchant.ready};let fiscal;try{fiscal=await fiscalStatus(r.id)}catch{fiscal={ready:false,message:'Status vorübergehend nicht verfügbar.'}};
 const facts={business,menu,features,devices,displays,fiscal:{ready:fiscal.ready===true,...(r.operating_mode?{operatingMode:r.operating_mode}:{}),message:String(fiscal.message||'TSE nicht betriebsbereit.').slice(0,300)},online};return {restaurant:{id:r.id,name:r.name},billingProfile:bp,state,modules:setupModules,facts,...setupProgress(facts,state)};
 }
 return async(req,res)=>{const url=new URL(req.url,'http://local');if(url.pathname!=='/api/v1/pos-setup')return false;const send=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));return true};let db;
 try{if(!['GET','POST'].includes(req.method))return send(405,{error:'Methode nicht erlaubt.'});const rid=url.searchParams.get('restaurantId');await actor(pool,req,rid);const b=req.method==='POST'?await readJsonObject(req,{maxBytes:12000}):null;
 if(b&&(!uuid.test(b.requestId||'')||!Number.isInteger(b.version)||b.version<0||!['business','choices','review','complete'].includes(b.action)))setupFail('Speicheranfrage prüfen.');
 db=await pool.connect();await db.query('BEGIN');const {u,r}=await actor(db,req,rid,true);let state=(await db.query('SELECT * FROM pos_setup_progress WHERE restaurant_id=$1',[rid])).rows[0]||{version:0,choices:setupDefaults(),reviews:{}};let result=await snapshot(db,r,state);await actor(db,req,rid);
 if(b){const digest=setupHash(b),old=(await db.query('SELECT request_hash FROM pos_setup_requests WHERE restaurant_id=$1 AND request_id=$2',[rid,b.requestId])).rows[0];if(old){if(old.request_hash!==digest)setupFail('Vorgangskennung wurde mit anderen Angaben verwendet.',409);await db.query('COMMIT');return send(200,{...result,replayed:true})}if(b.version!==state.version)setupFail('Einrichtung wurde zwischenzeitlich geändert. Neu laden und Angaben prüfen.',409);
 if(b.action==='business'){
  await actor(db,req,rid);
  const updated=await saveBusiness(db,r,b.business,b.fingerprint);
  state={...state,completion_digest:null,completed_at:null};
  result=await snapshot(db,updated,state);
 }
 if(b.action==='choices'){const choices=setupChoices(b.choices);const changed=setupHash({...choices,currentStep:0})!==setupHash({...state.choices,currentStep:0});state={...state,choices,...(changed?{completion_digest:null,completed_at:null}:{})}};
 if(b.action==='review'){const step=result.steps.find(s=>s.id===b.step);if(!step||b.fingerprint!==step.fingerprint)setupFail('Daten wurden geändert. Status neu laden und erneut prüfen.',409);if(!step.available)setupFail('Offene Voraussetzungen zuerst abschließen.',409);state={...state,reviews:{...state.reviews,[b.step]:step.fingerprint}}}
 if(b.action==='complete'){if(!result.ready)setupFail('Es sind noch Einrichtungspunkte offen. Status aktualisieren.',409);state={...state,completion_digest:result.completionDigest,completed_at:new Date().toISOString()}}
 await actor(db,req,rid);state.version++;await db.query(`INSERT INTO pos_setup_progress(restaurant_id,version,choices,reviews,completion_digest,completed_at) VALUES($1,$2,$3::jsonb,$4::jsonb,$5,$6) ON CONFLICT(restaurant_id) DO UPDATE SET version=EXCLUDED.version,choices=EXCLUDED.choices,reviews=EXCLUDED.reviews,completion_digest=EXCLUDED.completion_digest,completed_at=EXCLUDED.completed_at,updated_at=now()`,[rid,state.version,JSON.stringify(state.choices),JSON.stringify(state.reviews),state.completion_digest||null,state.completed_at||null]);await db.query('INSERT INTO pos_setup_requests VALUES($1,$2,$3)',[rid,b.requestId,digest]);await db.query("INSERT INTO audit_log(company_id,actor_user_id,event_type,entity_type,entity_id,payload) VALUES($1,$2,'pos_setup.saved','restaurant',$3,$4::jsonb)",[u.company_id,u.id,rid,JSON.stringify({action:b.action,version:state.version})]);result={...result,state,...setupProgress(result.facts,state)};
 }await db.query('COMMIT');return send(200,result);
 }catch(e){if(db)await db.query('ROLLBACK').catch(()=>{});return send(e.status||503,{error:e.status?e.message:'Einrichtung momentan nicht verfügbar.'})}finally{db?.release()}
 };
}
