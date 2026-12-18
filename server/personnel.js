import {saltedSecretHash,secretMatches} from './secret-derivation.js';
import {readJsonObject} from './http-body.js';
import {cleanMailAddress,enqueueMail} from './transactional-mail.js';
import {systemActor} from './system-access.js';
import crypto from 'node:crypto';
import {personnelReport,monthWindow} from './personnel-report.js';
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const legacyHash=s=>crypto.scryptSync(s,process.env.PASSWORD_PEPPER||'bringness-pos',64).toString('hex');
export const pinHash=pin=>{const salt=crypto.randomBytes(16).toString('hex');return salt+':'+crypto.scryptSync(pin,salt,64).toString('hex')};
export function pinMatches(pin,stored){if(!stored)return false;const [salt,value]=stored.split(':');const expected=value?crypto.scryptSync(pin,salt,64).toString('hex'):legacyHash(pin),actual=value||salt;return actual.length===expected.length&&crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected))}
const uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s||''));
const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));return true};
const body=req=>readJsonObject(req,{maxBytes:20000});
const fail=(text,status=400)=>{throw Object.assign(Error(text),{status})};
export function nextClockState(state,action){const next={off:{start:'working'},working:{pause:'paused',end:'off'},paused:{resume:'working',end:'off'}}[state]?.[action];if(!next)fail('Diese Buchung passt nicht zum aktuellen Status.',409);return next}
export async function migratePersonnel(pool){await pool.query(`
ALTER TABLE employees ADD COLUMN IF NOT EXISTS duty_state text NOT NULL DEFAULT 'off' CHECK(duty_state IN ('off','working','paused'));
CREATE TABLE IF NOT EXISTS personnel_admin_pins(user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,pin_hash text NOT NULL);
CREATE TABLE IF NOT EXISTS personnel_unlocks(token_hash text PRIMARY KEY,session_hash text NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at timestamptz NOT NULL);
ALTER TABLE personnel_unlocks ADD COLUMN IF NOT EXISTS owner_app boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS personnel_attempts(key text PRIMARY KEY,count int NOT NULL,until_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS personnel_time_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid NOT NULL REFERENCES employees(id),restaurant_id uuid NOT NULL REFERENCES restaurants(id),action text NOT NULL CHECK(action IN ('start','pause','resume','end')),recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),effective_at timestamptz NOT NULL DEFAULT clock_timestamp(),request_id uuid NOT NULL UNIQUE,corrected_by uuid REFERENCES users(id),correction_reason text);
CREATE INDEX IF NOT EXISTS personnel_time_employee_idx ON personnel_time_entries(employee_id,recorded_at,id);
UPDATE employees e SET duty_state=coalesce((SELECT CASE action WHEN 'start' THEN 'working' WHEN 'resume' THEN 'working' WHEN 'pause' THEN 'paused' ELSE 'off' END FROM personnel_time_entries WHERE employee_id=e.id ORDER BY recorded_at DESC,id DESC LIMIT 1),'off');
`)}
export function createPersonnel(pool){
 async function actor(req){const raw=String(req.headers.authorization||'').replace(/^Bearer /,'');if(!raw)return null;return (await pool.query("SELECT u.id,u.company_id,u.role,u.password_hash,s.token_hash session_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active' AND NOT coalesce(u.must_change_password,false)",[digest(raw)])).rows[0]||null}
 async function unlock(req,u){if(u.systemAdmin===true)return true;if(!['owner','admin'].includes(u.role))return false;const raw=String(req.headers['x-personnel-unlock']||'');if(!raw)return false;return !!(await pool.query("UPDATE personnel_unlocks SET expires_at=CASE WHEN owner_app THEN expires_at ELSE now()+interval '3 minutes' END WHERE token_hash=$1 AND session_hash=$2 AND user_id=$3 AND expires_at>now() AND (NOT owner_app OR $4='owner') RETURNING token_hash",[digest(raw),u.session_hash,u.id,u.role])).rowCount}
 const canManage=u=>u.systemAdmin===true||['owner','admin'].includes(u.role);
 async function audit(c,u,type,id,payload){await c.query('INSERT INTO audit_log(company_id,actor_user_id,event_type,entity_type,entity_id,payload) VALUES($1,$2,$3,$4,$5,$6)',[u.company_id,u.id,type,'personnel',id,JSON.stringify(payload)])}
 async function attempt(key){const q=await pool.query("INSERT INTO personnel_attempts VALUES($1,1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN personnel_attempts.until_at<now() THEN 1 ELSE personnel_attempts.count+1 END,until_at=CASE WHEN personnel_attempts.until_at<now() THEN now()+interval '15 minutes' ELSE personnel_attempts.until_at END RETURNING count",[key]);if(q.rows[0].count>5)fail('Zu viele PIN-Versuche. Bitte in 15 Minuten erneut versuchen.',429)}
 async function allowedRestaurant(rid,u,c=pool){if(!uuid(rid)||!(await c.query('SELECT id FROM restaurants WHERE id=$1 AND company_id=$2',[rid,u.company_id])).rowCount)fail('Betrieb nicht gefunden',404)}
 const sensitive=(p,m)=>p.startsWith('/api/v1/owner/')||p.startsWith('/api/v1/waiters')||p==='/api/v1/employees'||/^\/api\/v1\/restaurants\/[^/]+\/(branding|mode|qr-service)$/.test(p)||p==='/api/v1/billing/profile'&&m!=='GET';
 return async function handle(req,res){const url=new URL(req.url,'http://local'),platform=url.pathname.startsWith('/api/v1/platform/personnel/'),p=platform?url.pathname.replace('/api/v1/platform/personnel','/api/v1/personnel'):url.pathname,base='/api/v1/personnel',own=p.startsWith(base+'/');if(!own&&!sensitive(p,req.method))return false;
 try{let platformBody;if(platform){if(!['/employees','/pin','/entries','/correct','/report','/schedules'].includes(p.slice(base.length)))return send(res,404,{error:'Personal-Funktion nicht freigegeben'});platformBody=req.method==='GET'?Object.fromEntries(url.searchParams):await body(req)}const u=platform?await systemActor(pool,req,res,platformBody.restaurantId??null):await actor(req);if(!u)return platform?true:send(res,401,{error:'Nicht angemeldet'});
 if(!own){const settings=req.method!=='GET'&&(/^\/api\/v1\/restaurants\/[^/]+\/(branding|mode|qr-service)$/.test(p)||p==='/api/v1/billing/profile');if(settings?!await unlock(req,u):!canManage(u))return send(res,403,{error:settings?'Verwaltungs-PIN erforderlich':'Keine Verwaltungsberechtigung',code:settings?'PERSONNEL_LOCKED':'FORBIDDEN'});return false}
 const route=p.slice(base.length),b=platformBody||(req.method==='GET'?Object.fromEntries(url.searchParams):await body(req));
 if(route==='/my-pin'&&req.method==='POST'){
  fail('Bitte den E-Mail-Link zum Einrichten oder Zurücksetzen der Stempel-PIN verwenden.',403);
  const key='self-pin:'+u.id;await attempt(key);
  if(!await secretMatches(String(b.currentPassword||''),u.password_hash))fail('Dein Zugangscode oder Passwort stimmt nicht',403);
  if(!/^\d{6}$/.test(String(b.pin||''))||b.pin!==b.confirmPin)fail('Neue PIN zweimal mit genau 6 Ziffern eingeben');
  const changed=await pool.query("UPDATE employees e SET pin_hash=$1 FROM restaurants r WHERE e.user_id=$2 AND e.active=true AND e.role='waiter' AND r.id=e.restaurant_id AND r.company_id=$3 RETURNING e.id",[await saltedSecretHash(b.pin),u.id,u.company_id]);
  if(!changed.rowCount)fail('Kein aktiver Kellnerzugang',404);
  await pool.query('DELETE FROM personnel_attempts WHERE key=$1',[key]);await audit(pool,u,'personnel.self-pin.changed',changed.rows[0].id,{});return send(res,200,{ok:true});
 }
 if(route==='/access'&&req.method==='GET'){const configured=!!(await pool.query('SELECT user_id FROM personnel_admin_pins WHERE user_id=$1',[u.id])).rowCount;return send(res,200,{configured,canManage:['owner','admin'].includes(u.role),ownerAppEligible:u.role==='owner'})}
 if(route==='/owner-app-unlock'&&req.method==='POST'){
  // A URL flag or standalone display mode is never authorization. Require the active
  // owner session plus its actual account password; keep all staff PIN rules unchanged.
  if(u.role!=='owner')fail('Nur Betriebsinhaber können die App-Verwaltung freigeben.',403);
  const key='owner-app:'+u.id;await attempt(key);
  if(typeof b.password!=='string'||!b.password.length||b.password.length>128||!await secretMatches(b.password,u.password_hash))fail('Kontokennwort stimmt nicht',403);
  const raw=crypto.randomBytes(32).toString('hex');
  const result=await pool.query("INSERT INTO personnel_unlocks(token_hash,session_hash,user_id,expires_at,owner_app) SELECT $1,s.token_hash,u.id,LEAST(s.expires_at,now()+interval '8 hours'),true FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$2 AND u.id=$3 AND u.role='owner' AND u.status='active' AND NOT coalesce(u.must_change_password,false) AND u.password_hash=$4 AND s.expires_at>now() RETURNING expires_at",[digest(raw),u.session_hash,u.id,u.password_hash]);
  if(!result.rowCount)fail('Anmeldung inzwischen geändert. Bitte erneut anmelden.',401);
  await pool.query('DELETE FROM personnel_attempts WHERE key=$1',[key]);
  await audit(pool,u,'personnel.owner_app.unlocked',u.id,{});
  return send(res,200,{unlockToken:raw,expiresAt:result.rows[0].expires_at});
 }
 if(route==='/release'&&req.method==='POST'){
  const raw=String(req.headers['x-personnel-unlock']||'');
  if(raw)await pool.query('DELETE FROM personnel_unlocks WHERE token_hash=$1 AND session_hash=$2 AND user_id=$3',[digest(raw),u.session_hash,u.id]);
  return send(res,200,{ok:true});
 }
 if(route==='/lock'&&req.method==='POST'){await pool.query('DELETE FROM personnel_unlocks WHERE session_hash=$1',[u.session_hash]);return send(res,200,{ok:true})}
 if((route==='/setup'||route==='/unlock')&&req.method==='POST'){
  if(!['owner','admin'].includes(u.role))fail('Keine Verwaltungsberechtigung',403);const key='admin:'+u.id;await attempt(key);
  if(route==='/setup'){if(!/^\d{6,8}$/.test(String(b.pin||'')))fail('Die Verwaltungs-PIN muss 6 bis 8 Ziffern enthalten.');if(!await secretMatches(String(b.password||''),u.password_hash))fail('Kontokennwort stimmt nicht',403);await pool.query('INSERT INTO personnel_admin_pins VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET pin_hash=excluded.pin_hash',[u.id,await saltedSecretHash(String(b.pin))]);await pool.query('DELETE FROM personnel_unlocks WHERE user_id=$1',[u.id]);await audit(pool,u,'personnel.pin.changed',u.id,{})}
  else{const stored=(await pool.query('SELECT pin_hash FROM personnel_admin_pins WHERE user_id=$1',[u.id])).rows[0];if(!await secretMatches(String(b.pin||''),stored?.pin_hash))fail('PIN stimmt nicht',403)}
  await pool.query('DELETE FROM personnel_attempts WHERE key=$1',[key]);const raw=crypto.randomBytes(32).toString('hex');await pool.query("INSERT INTO personnel_unlocks(token_hash,session_hash,user_id,expires_at) VALUES($1,$2,$3,now()+interval '3 minutes')",[digest(raw),u.session_hash,u.id]);return send(res,200,{unlockToken:raw})
 }
 if(route==='/people'&&req.method==='GET'){if(u.role==='waiter')fail('Nur eigene Mitarbeiterdaten sind freigegeben',403);await allowedRestaurant(b.restaurantId,u);return send(res,200,{people:(await pool.query('SELECT e.id,e.display_name FROM employees e LEFT JOIN users u ON u.id=e.user_id WHERE e.restaurant_id=$1 AND e.active=true AND (e.user_id IS NULL OR u.status=\'active\') ORDER BY e.display_name',[b.restaurantId])).rows})}
 if(route==='/clock'&&req.method==='POST'){
  if(u.role==='waiter')fail('Einstempeln ist nur an der Kasse im Betrieb möglich.',403);
  await allowedRestaurant(b.restaurantId,u);if(!uuid(b.employeeId))fail('Mitarbeiter wählen');const key='employee:'+b.employeeId;await attempt(key);
  const c=await pool.connect();try{await c.query('BEGIN');const e=(await c.query('SELECT id,pin_hash,user_id FROM employees WHERE id=$1 AND restaurant_id=$2 AND active=true FOR UPDATE',[b.employeeId,b.restaurantId])).rows[0];if(u.role==='waiter'&&e?.user_id!==u.id)fail('Nur die eigene Dienstzeit darf gebucht werden',403);if(!e||!await secretMatches(String(b.pin||''),e.pin_hash))fail('PIN oder Mitarbeiter stimmt nicht',403);await pool.query('DELETE FROM personnel_attempts WHERE key=$1',[key]);
   const latest=(await c.query('SELECT action,effective_at FROM personnel_time_entries WHERE employee_id=$1 ORDER BY recorded_at DESC,id DESC LIMIT 1',[e.id])).rows[0];let state=latest?({start:'working',resume:'working',pause:'paused',end:'off'}[latest.action]):'off';
   if(b.action){if(b.action==='toggle'){const priorToggle=uuid(b.requestId)?(await c.query('SELECT employee_id,action FROM personnel_time_entries WHERE request_id=$1',[b.requestId])).rows[0]:null;if(priorToggle&&priorToggle.employee_id!==e.id)fail('Buchungskennung bereits verwendet',409);b.action=priorToggle?.action||(state==='off'?'start':'end')}if(!uuid(b.requestId))fail('Buchungskennung erforderlich');const prior=(await c.query('SELECT employee_id,action FROM personnel_time_entries WHERE request_id=$1',[b.requestId])).rows[0];if(prior){if(prior.employee_id!==e.id||prior.action!==b.action)fail('Buchungskennung bereits verwendet',409)}else{state=nextClockState(state,b.action);const entry=(await c.query('INSERT INTO personnel_time_entries(employee_id,restaurant_id,action,request_id) VALUES($1,$2,$3,$4) RETURNING id',[e.id,b.restaurantId,b.action,b.requestId])).rows[0];await audit(c,u,'personnel.clock',entry.id,{employeeId:e.id,action:b.action})}}
   await c.query('UPDATE employees SET duty_state=$1 WHERE id=$2',[state,e.id]);const openTables=state==='off'?(await c.query("SELECT t.id,t.name FROM dining_tables t WHERE (t.waiter_employee_id=$1 OR $1=ANY(t.waiter_employee_ids)) AND EXISTS(SELECT 1 FROM orders o WHERE o.table_id=t.id AND o.status NOT IN ('paid','cancelled'))",[e.id])).rows:[];await c.query('COMMIT');return send(res,200,{state,confirmed:!!b.action,openTables})
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 if((route==='/report'||route==='/my-report')&&req.method==='GET'){
  const own=route==='/my-report';if(own&&u.role!=='waiter')fail('Kein Mitarbeiterzugang',403);if(!own&&!canManage(u))fail('Keine Verwaltungsberechtigung',403);
  let restaurantId=b.restaurantId,employeeId=b.employeeId||null;
  if(own){const me=(await pool.query('SELECT id,restaurant_id FROM employees WHERE user_id=$1 AND active=true',[u.id])).rows[0];if(!me)fail('Mitarbeiter nicht gefunden',404);restaurantId=me.restaurant_id;employeeId=me.id;}
  await allowedRestaurant(restaurantId,u);if(employeeId&&!uuid(employeeId))fail('Ungültiger Mitarbeiter');
  const month=b.month||new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit'}).format(new Date()),window=monthWindow(month);
  const people=(await pool.query('SELECT id,display_name FROM employees WHERE restaurant_id=$1 AND ($2::uuid IS NULL OR id=$2) ORDER BY display_name',[restaurantId,employeeId])).rows;
  const entries=(await pool.query('SELECT id,employee_id,action,recorded_at,effective_at,correction_reason FROM personnel_time_entries WHERE restaurant_id=$1 AND ($2::uuid IS NULL OR employee_id=$2) AND effective_at<$3 ORDER BY recorded_at,id',[restaurantId,employeeId,new Date(window.to).toISOString()])).rows;
  return send(res,200,personnelReport(entries,people,month));
 }
 if(route==='/touch'&&req.method==='POST'){if(!await unlock(req,u))fail('Verwaltungs-PIN erforderlich',403);return send(res,200,{ok:true})}
 if(!canManage(u))fail('Keine Verwaltungsberechtigung',403);
 await allowedRestaurant(b.restaurantId,u);
 if(route==='/employees'&&req.method==='GET')return send(res,200,{employees:(await pool.query('SELECT id,display_name,role,active,duty_state,(pin_hash IS NOT NULL) pin_configured FROM employees WHERE restaurant_id=$1 ORDER BY display_name',[b.restaurantId])).rows});
 if(route==='/employees'&&req.method==='POST'){const name=String(b.name||'').trim(),role=String(b.role||'cashier');if(name.length<2||name.length>100||!['cashier','kitchen','manager','waiter'].includes(role)||!/^\d{6,8}$/.test(String(b.pin||'')))fail('Name, Rolle und persönliche PIN mit 6 bis 8 Ziffern erforderlich');const email=b.email?cleanMailAddress(b.email):null;const c=await pool.connect();try{await c.query('BEGIN');const e=(await c.query('INSERT INTO employees(restaurant_id,display_name,role,pin_hash) VALUES($1,$2,$3,$4) RETURNING id',[b.restaurantId,name,role,await saltedSecretHash(String(b.pin))])).rows[0];if(email){const origin=new URL(process.env.PUBLIC_BASE_URL||'https://bringness.de');if(origin.protocol!=='https:')fail('Öffentliche HTTPS-Adresse fehlt',503);await enqueueMail(c,'employee:'+e.id,email,{subject:'Bringness – Ihr Mitarbeiterzugang',text:`Guten Tag ${name},\n\nSie wurden als Mitarbeiter (${({cashier:'Kasse',kitchen:'Küche',manager:'Manager',waiter:'Service'})[role]}) eingerichtet.\nIhre persönliche Stempel-PIN: ${b.pin}\n\nAm Bringness-Arbeitsplatz öffnen Sie „Zeiterfassung“, wählen Ihren Namen und geben Ihre PIN ein, um den Dienst zu beginnen, zu pausieren oder zu beenden. Zugang zur Kasse: ${origin.origin}/pos/\nDie PIN ist für Ihre eigene Zeiterfassung bestimmt. Teilen Sie die PIN nicht weiter. Ihr Inhaber kann sie bei Bedarf ändern. Für den Servicebereich erhalten Sie eine gesonderte Einladung, wenn der Inhaber diesen freigibt.\n\nBei Fragen wenden Sie sich bitte an Ihren Inhaber.`});}await audit(c,u,'personnel.employee.created',e.id,{name,role});await c.query('COMMIT');return send(res,201,{id:e.id,emailStatus:email?'queued':null})}catch(error){await c.query('ROLLBACK');throw error}finally{c.release()}}
 if(route==='/pin'&&req.method==='POST'){if(!uuid(b.employeeId)||!/^\d{6,8}$/.test(String(b.pin||'')))fail('PIN mit 6 bis 8 Ziffern erforderlich');const q=await pool.query('UPDATE employees SET pin_hash=$1 WHERE id=$2 AND restaurant_id=$3 RETURNING id',[await saltedSecretHash(String(b.pin)),b.employeeId,b.restaurantId]);if(!q.rowCount)fail('Mitarbeiter nicht gefunden',404);await audit(pool,u,'personnel.employee.pin',b.employeeId,{});return send(res,200,{ok:true})}
 if(route==='/schedules'&&req.method==='GET')return send(res,200,{schedules:(await pool.query('SELECT employee_id,starts_at,ends_at FROM waiter_schedules WHERE restaurant_id=$1 AND ends_at>now()-interval \'90 days\' AND ends_at<=now()',[b.restaurantId])).rows});
 if(route==='/entries'&&req.method==='GET'){const entries=(await pool.query('SELECT t.id,t.employee_id,e.display_name,t.action,t.recorded_at,t.effective_at,t.correction_reason FROM personnel_time_entries t JOIN employees e ON e.id=t.employee_id WHERE t.restaurant_id=$1 AND (t.effective_at>now()-interval \'90 days\' OR t.id IN (SELECT DISTINCT ON(employee_id) id FROM personnel_time_entries WHERE restaurant_id=$1 ORDER BY employee_id,recorded_at DESC,id DESC)) ORDER BY t.recorded_at,t.id',[b.restaurantId])).rows;return send(res,200,{entries})}
 if(route==='/correct'&&req.method==='POST'){if(!uuid(b.entryId)||String(b.reason||'').trim().length<3||String(b.reason||'').length>300||!Number.isFinite(Date.parse(b.effectiveAt))||Date.parse(b.effectiveAt)>Date.now())fail('Zeitpunkt und Korrekturgrund erforderlich');const c=await pool.connect();try{await c.query('BEGIN');const prior=(await c.query('SELECT * FROM personnel_time_entries WHERE id=$1 AND restaurant_id=$2',[b.entryId,b.restaurantId])).rows[0];if(!prior)fail('Buchung nicht gefunden',404);await c.query('SELECT id FROM employees WHERE id=$1 FOR UPDATE',[prior.employee_id]);const all=(await c.query('SELECT id,effective_at FROM personnel_time_entries WHERE employee_id=$1 ORDER BY recorded_at,id',[prior.employee_id])).rows;const at=all.findIndex(x=>x.id===prior.id),next=Date.parse(b.effectiveAt);if(at>0&&next<=Date.parse(all[at-1].effective_at)||at<all.length-1&&next>=Date.parse(all[at+1].effective_at))fail('Korrektur muss zwischen den benachbarten Buchungen liegen');await c.query('UPDATE personnel_time_entries SET effective_at=$1,corrected_by=$2,correction_reason=$3 WHERE id=$4',[b.effectiveAt,u.id,b.reason.trim(),prior.id]);await audit(c,u,'personnel.time.corrected',prior.id,{previous:prior.effective_at,next:b.effectiveAt,reason:b.reason.trim()});await c.query('COMMIT');return send(res,200,{ok:true})}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 return send(res,404,{error:'Personal-Funktion nicht gefunden'});
 }catch(e){if(e.status)return send(res,e.status,{error:e.message});throw e}
 }
}

