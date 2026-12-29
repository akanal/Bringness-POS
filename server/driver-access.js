import crypto from 'node:crypto';
import {cleanMailAddress,enqueueMail} from './transactional-mail.js';
import {saltedSecretHash,secretMatches} from './secret-derivation.js';
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tokenPattern=/^[a-f0-9]{64}$/;
const fail=(message,status=400,code='DRIVER_ERROR')=>{throw Object.assign(Error(message),{status,code})};
export function driverInvitationLink(origin,token,kind='activate'){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.username||url.password||!tokenPattern.test(token)||!['activate','login'].includes(kind))fail('Ungültige Einladungsadresse');
 return url.origin+'/fahrer/#'+kind+'='+token;
}
export async function migrateDriverAccess(db){
 await db.query(`CREATE TABLE IF NOT EXISTS driver_accounts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES restaurants(id),
 email text NOT NULL, display_name text NOT NULL, active boolean NOT NULL DEFAULT false,
 password_hash text, invitation_hash text UNIQUE, invitation_expires_at timestamptz,
 UNIQUE(restaurant_id,email));
 ALTER TABLE driver_accounts ADD COLUMN IF NOT EXISTS employee_id uuid;
 CREATE UNIQUE INDEX IF NOT EXISTS driver_employee_unique ON driver_accounts(employee_id) WHERE employee_id IS NOT NULL;
 ALTER TABLE driver_accounts ADD COLUMN IF NOT EXISTS login_hash text;
 ALTER TABLE driver_accounts ADD COLUMN IF NOT EXISTS login_expires_at timestamptz;
 CREATE UNIQUE INDEX IF NOT EXISTS driver_login_hash_unique ON driver_accounts(login_hash) WHERE login_hash IS NOT NULL;
 CREATE TABLE IF NOT EXISTS driver_login_links(token_hash text PRIMARY KEY,driver_id uuid NOT NULL REFERENCES driver_accounts(id) ON DELETE CASCADE,
 issued_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL);
 CREATE INDEX IF NOT EXISTS driver_login_links_driver_idx ON driver_login_links(driver_id);
 CREATE TABLE IF NOT EXISTS driver_sessions(token_hash text PRIMARY KEY,driver_id uuid NOT NULL REFERENCES driver_accounts(id) ON DELETE CASCADE,expires_at timestamptz NOT NULL);`);
}
// Call with a transaction and the authenticated owner session; never a client-provided company ID.
export async function inviteDriver(db,{ownerToken,restaurantId,email,name,origin='https://bringness.de',delivery='email',unlockToken}){
 if(!tokenPattern.test(ownerToken||'')||!uuid.test(restaurantId||'')||(delivery!=='install'&&(typeof name!=='string'||name.trim().length<2||name.trim().length>100)))fail('Ungültige Fahrerdaten');
 if(!['email','share','install'].includes(delivery))fail('Ungültiger Versandweg');
 email=cleanMailAddress(email);
 const owner=(await db.query(`SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id
 JOIN sessions s ON s.user_id=u.id WHERE r.id=$1 AND s.token_hash=$2 AND s.expires_at>now()
 AND u.role='owner' AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF r,u,s`,[restaurantId,hash(ownerToken)])).rows[0];
 if(!owner)fail('Keine Berechtigung',403);
 if(delivery==='install'){
  const driver=(await db.query(`SELECT id,active FROM driver_accounts WHERE restaurant_id=$1 AND email=$2 AND ${eligible} FOR UPDATE`,[restaurantId,email])).rows[0];
  if(!driver)fail('Kein freigegebener oder eingeladener Fahrerzugang für diese E-Mail im Betrieb.',404);
  if(!driver.active){await requestDriverLoginLink(db,{restaurantId,email,origin});return {id:driver.id,status:'pending',mailStatus:'requested'};}
  const prefix='driver-install:'+driver.id+':';
  const recent=(await db.query("SELECT 1 FROM transactional_mail WHERE starts_with(dedupe_key,$1) AND (status IN ('pending','sending') OR created_at>now()-interval '1 minute')",[prefix])).rows.length;
  if(!recent)await enqueueMail(db,prefix+crypto.randomUUID(),email,{subject:'Bringness – Fahrer-App installieren',text:'Öffne diesen Link auf deinem Smartphone und installiere die Fahrer-App über den Installationsbutton. Melde dich mit deinem bestehenden Zugang an. Kein App Store erforderlich.\n\n'+new URL('/fahrer/?restaurantId='+encodeURIComponent(restaurantId),origin).href});
  return {id:driver.id,status:'active',mailStatus:'queued'};
 }
 if(delivery==='share'){
  const allowed=tokenPattern.test(unlockToken||'')&&(await db.query(`SELECT p.token_hash FROM personnel_unlocks p JOIN sessions s ON s.token_hash=p.session_hash WHERE p.token_hash=$1 AND p.session_hash=$2 AND p.user_id=s.user_id AND p.expires_at>now() AND s.expires_at>now() FOR SHARE OF p,s`,[hash(unlockToken),hash(ownerToken)])).rows[0];
  if(!allowed)fail('Verwaltungs-PIN erforderlich',403);
 }
 const token=crypto.randomBytes(32).toString('hex'),link=driverInvitationLink(origin,token),expiresAt=new Date(Date.now()+48*3600000).toISOString();
 const result=await db.query(`INSERT INTO driver_accounts(restaurant_id,email,display_name,invitation_hash,invitation_expires_at)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(restaurant_id,email) DO NOTHING RETURNING id`,[restaurantId,email,name.trim(),hash(token),expiresAt]);
 const driver=result.rows[0];if(!driver)fail('Fahrerzugang besteht bereits',409);
 if(delivery==='email')await enqueueMail(db,'driver:'+driver.id,email,{subject:'Bringness – Dein Fahrerzugang',text:'Dein Betrieb hat dich als Fahrer eingeladen. Öffne den persönlichen Link auf deinem Smartphone, setze dein Passwort und du bist sofort angemeldet. Tippe danach auf der Seite auf Fahrer-App installieren. Kein App Store erforderlich.\n\n'+link+'\n\nDer Link ist 48 Stunden gültig und nur einmal nutzbar.',expiresAt});
 return {id:driver.id,status:'pending',mailStatus:delivery==='email'?'queued':'manual',...(delivery==='share'?{invitationLink:link,expiresAt}:{})};
}
// Only a previously invited or active account can receive a new link. Revocation clears
// invitation_hash, so a previously revoked driver cannot reactivate via public login.
const eligible="(active=true OR (active=false AND password_hash IS NULL AND invitation_hash IS NOT NULL))";
const expired=()=>fail('Dieser Link ist ungültig, abgelaufen oder bereits benutzt. Bitte fordere einen neuen Link an.',400,'DRIVER_LINK_EXPIRED');
export function driverLoginInput({restaurantId,email}={}){
 const rid=typeof restaurantId==='string'?restaurantId.trim().toLowerCase():'';
 let mail;try{if(typeof email==='string')mail=cleanMailAddress(email);}catch{}
 if(!uuid.test(rid)||!mail)fail('Bitte die Betriebskennung (UUID) und die beim Betrieb hinterlegte E-Mail-Adresse prüfen.',400,'DRIVER_LOGIN_INPUT');
 return {restaurantId:rid,email:mail};
}
async function cancelLoginMail(db,id,reason){
 await db.query("UPDATE transactional_mail SET status='failed',payload='',last_error=$2 WHERE starts_with(dedupe_key,$1) AND status='pending'",['driver-login:'+id+':',reason]);
}
async function cancelInvitationMail(db,id,reason){
 await db.query("UPDATE transactional_mail SET status='failed',payload='',last_error=$3 WHERE (dedupe_key=$1 OR starts_with(dedupe_key,$2)) AND status='pending'",['driver:'+id,'driver-reset:'+id+':',reason]);
}
// Must be called in a transaction: account row lock protects issue, redeem and revoke.
export async function requestDriverLoginLink(db,{restaurantId,email,origin='https://bringness.de'}={}){
 const input=driverLoginInput({restaurantId,email});
 const row=(await db.query(`SELECT id,email,login_hash,login_expires_at
 FROM driver_accounts d WHERE restaurant_id=$1 AND email=$2 AND ${eligible} FOR UPDATE OF d`,[input.restaurantId,input.email])).rows[0];
 if(row){
  // Clear only expired links for this account; a later request must never invalidate a usable link.
  await db.query('DELETE FROM driver_login_links WHERE driver_id=$1 AND expires_at<=now()',[row.id]);
  const {count,recently_requested}=(await db.query(`SELECT count(*)::int AS count,
   coalesce(bool_or(l.issued_at>now()-interval '1 minute' OR m.status IN ('pending','sending')),false) AS recently_requested
   FROM driver_login_links l LEFT JOIN transactional_mail m ON m.dedupe_key='driver-login:'||l.driver_id::text||':'||l.token_hash
   WHERE l.driver_id=$1 AND l.expires_at>now()`,[row.id])).rows[0];
  const legacyPending=row.login_hash&&(await db.query(`SELECT 1 FROM transactional_mail
   WHERE dedupe_key=$1 AND status IN ('pending','sending') AND $2::timestamptz>now()`,['driver-login:'+row.id+':'+row.login_hash,row.login_expires_at])).rows.length;
  // Bound outstanding challenges and coalesce an in-flight email. No account-existence disclosure.
  if(!recently_requested&&!legacyPending&&count<5){
   const token=crypto.randomBytes(32).toString('hex'),tokenHash=hash(token);
   const expiresAt=new Date(Date.now()+120*60000).toISOString();
   const link=driverInvitationLink(origin,token,'login');
   await db.query('INSERT INTO driver_login_links(driver_id,token_hash,expires_at) VALUES($1,$2,$3)',[row.id,tokenHash,expiresAt]);
   await enqueueMail(db,'driver-login:'+row.id+':'+tokenHash,row.email,{kind:'driver_login',linkVersion:2,driverId:row.id,email:row.email,tokenHash,subject:'Bringness – Passwort setzen für die Fahrer-App',text:'Hallo,\n\nMit diesem persönlichen Link setzt du dein Passwort für die Bringness Fahrer-App. Öffne den Link auf deinem Smartphone, setze dein Passwort und du bist sofort angemeldet. Der Link ist ab Versand 2 Stunden gültig und nur einmal verwendbar. Nach dem Setzen des Passworts werden alle weiteren offenen Links ungültig.\n\n'+link+'\n\nFalls du die Anmeldung nicht angefordert hast, ignoriere diese E-Mail.',expiresAt});
  }
 }
 // Do not disclose existence, revocation or whether a particular message was queued.
 return {ok:true,code:'DRIVER_LINK_REQUESTED',message:'Anfrage angenommen. Wenn ein freigegebener oder eingeladener Fahrerzugang mit diesen Daten besteht, erhältst du einen Link zum Setzen deines Passworts per E-Mail (2 Stunden ab Versand gültig). Bitte warte auf die E-Mail und prüfe auch Spam/Junk. Bereits versandte Links bleiben bis zum Setzen des Passworts oder ihrem Ablauf gültig. Falls keine E-Mail ankommt, lass Betriebskennung und E-Mail vom Betrieb prüfen.'};
}
// Serialize redemption against issue and revoke on the account row. Recheck after locking.
// Session creation and invalidation of every outstanding link are in the same transaction.
// Old owner-issued invitations and still-valid legacy reset links now set a password before the session starts.
export async function redeemDriverLink(db,{token,kind,password}={}){
 if(password!==undefined&&password!==''&&(typeof password!=='string'||password.length<10||password.length>128))fail('Das Passwort muss 10 bis 128 Zeichen lang sein.');
 const passwordHash=password?await saltedSecretHash(password):null;
 if(typeof token!=='string'||!tokenPattern.test(token)||!['activate','login'].includes(kind))expired();
 const match=kind==='activate'?'d.invitation_hash=$1 AND d.invitation_expires_at>now()':`((d.login_hash=$1 AND d.login_expires_at>now())
 OR EXISTS(SELECT 1 FROM driver_login_links l WHERE l.driver_id=d.id AND l.token_hash=$1 AND l.expires_at>now()))`;
 const tokenHash=hash(token);
 const account=(await db.query(`SELECT d.id FROM driver_accounts d WHERE ${match} AND ${eligible} FOR UPDATE OF d`,[tokenHash])).rows[0];
 if(!account)expired();if(!passwordHash)return{ok:true,needsPassword:true,code:'DRIVER_PASSWORD_REQUIRED',message:'Setze dein Passwort. Danach bist du sofort angemeldet.'};
 // A competing redemption may have deleted the challenge while we waited for the lock.
 const row=(await db.query(`UPDATE driver_accounts d SET active=true,password_hash=$3,invitation_hash=NULL,invitation_expires_at=NULL,login_hash=NULL,login_expires_at=NULL
 WHERE d.id=$2 AND ${match} AND ${eligible} RETURNING d.id,d.restaurant_id,d.email`,[tokenHash,account.id,passwordHash])).rows[0];
 if(!row)expired();
 await db.query('DELETE FROM driver_login_links WHERE driver_id=$1',[row.id]);
 await cancelLoginMail(db,row.id,'driver_link_used');
 await cancelInvitationMail(db,row.id,'driver_link_used');
 await db.query('DELETE FROM driver_sessions WHERE driver_id=$1',[row.id]);
 const sessionToken=crypto.randomBytes(32).toString('hex');
 await db.query("INSERT INTO driver_sessions(token_hash,driver_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[hash(sessionToken),row.id]);
 return {token:sessionToken,driverId:row.id,restaurantId:row.restaurant_id,email:row.email};
}
export async function loginDriver(db,{restaurantId,email,password}){
 if(typeof password!=='string'||!password||password.length>128)fail('Betriebskennung, E-Mail oder Passwort ist falsch.',401,'DRIVER_LOGIN_INVALID');
 const row=(await db.query('SELECT id,restaurant_id,email,password_hash FROM driver_accounts WHERE restaurant_id=$1 AND lower(email)=lower($2) AND active=true AND password_hash IS NOT NULL',[restaurantId,email])).rows[0];
 if(!row||!await secretMatches(password,row.password_hash))fail('Betriebskennung, E-Mail oder Passwort ist falsch.',401,'DRIVER_LOGIN_INVALID');
 const sessionToken=crypto.randomBytes(32).toString('hex');
 await db.query("INSERT INTO driver_sessions(token_hash,driver_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[hash(sessionToken),row.id]);
 return{token:sessionToken,driverId:row.id,restaurantId:row.restaurant_id,email:row.email};
}
export async function driverSession(db,token){
 if(!tokenPattern.test(token||''))return null;
 return (await db.query(`SELECT d.id,d.restaurant_id,d.display_name,d.email,d.employee_id FROM driver_sessions s JOIN driver_accounts d ON d.id=s.driver_id WHERE s.token_hash=$1 AND s.expires_at>now() AND d.active=true`,[hash(token)])).rows[0]??null;
}
export async function revokeDriver(db,{ownerToken,driverId}){
 if(!tokenPattern.test(ownerToken||'')||!uuid.test(driverId||''))fail('Ungültige Anfrage');
 const row=(await db.query(`UPDATE driver_accounts d SET active=false,employee_id=NULL,invitation_hash=NULL,invitation_expires_at=NULL,login_hash=NULL,login_expires_at=NULL
 FROM restaurants r,users u,sessions s WHERE d.id=$1 AND d.restaurant_id=r.id AND u.company_id=r.company_id
 AND s.user_id=u.id AND s.token_hash=$2 AND s.expires_at>now() AND u.role='owner' AND u.status='active'
 AND NOT coalesce(u.must_change_password,false) RETURNING d.id`,[driverId,hash(ownerToken)])).rows[0];
 if(!row)fail('Keine Berechtigung',403);
 await db.query('DELETE FROM driver_login_links WHERE driver_id=$1',[row.id]);
 await db.query('DELETE FROM driver_sessions WHERE driver_id=$1',[row.id]);
 await cancelInvitationMail(db,row.id,'driver_revoked');
 await cancelLoginMail(db,row.id,'driver_revoked');
 return {revoked:true};
}


// Explicit personnel link: owner and existing personnel grant required; no new
// service-account permissions are granted to the driver.
export async function driverPersonnelLink(db,{ownerToken,unlockToken,restaurantId,driverId,employeeId}={}){
 if(!tokenPattern.test(ownerToken||'')||!tokenPattern.test(unlockToken||'')||!uuid.test(restaurantId||'')||!uuid.test(driverId||''))fail('Verwaltungsfreigabe erforderlich.',403);
 const owner=(await db.query(`SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id JOIN sessions s ON s.user_id=u.id
 JOIN personnel_unlocks p ON p.session_hash=s.token_hash AND p.user_id=u.id
 WHERE r.id=$1 AND s.token_hash=$2 AND p.token_hash=$3 AND s.expires_at>now() AND p.expires_at>now() AND u.role='owner' AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF r,u,s,p`,[restaurantId,hash(ownerToken),hash(unlockToken)])).rows[0];
 if(!owner)fail('Verwaltungsfreigabe erforderlich.',403);
 const driver=(await db.query('SELECT id,employee_id FROM driver_accounts WHERE id=$1 AND restaurant_id=$2 AND active=true FOR UPDATE',[driverId,restaurantId])).rows[0];
 if(!driver)fail('Fahrer nicht verfügbar.',404);
 if(employeeId===undefined){
  const employees=(await db.query(`SELECT e.id,e.display_name,e.role FROM employees e WHERE e.restaurant_id=$1 AND e.active=true AND NOT EXISTS(SELECT 1 FROM driver_accounts d WHERE d.employee_id=e.id AND d.id<>$2) ORDER BY e.display_name,e.id`,[restaurantId,driverId])).rows;
  return {employeeId:driver.employee_id,employees};
 }
 if(employeeId!==null){
  if(!uuid.test(employeeId))fail('Ungültiges Personalprofil.');
  if(!(await db.query('SELECT id FROM employees WHERE id=$1 AND restaurant_id=$2 AND active=true FOR SHARE',[employeeId,restaurantId])).rows[0])fail('Personalprofil nicht verfügbar.',404);
 }
 try{await db.query('UPDATE driver_accounts SET employee_id=$2 WHERE id=$1',[driverId,employeeId]);}catch(e){if(e.code==='23505')fail('Dieses Personalprofil ist bereits mit einem Fahrer verbunden.',409);throw e;}
 return {employeeId};
}
