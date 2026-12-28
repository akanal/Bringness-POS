import crypto from 'node:crypto';
import {cleanMailAddress,enqueueMail} from './transactional-mail.js';
import {saltedSecretHash,secretMatches} from './secret-derivation.js';
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tokenPattern=/^[a-f0-9]{64}$/;
const fail=(message,status=400,code='DRIVER_ERROR')=>{throw Object.assign(Error(message),{status,code})};
export function driverInvitationLink(origin,token){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.username||url.password||!tokenPattern.test(token))fail('Ungültige Einladungsadresse');
 return url.origin+'/fahrer/#activate='+token;
}
export async function migrateDriverAccess(db){
 await db.query(`CREATE TABLE IF NOT EXISTS driver_accounts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES restaurants(id),
 email text NOT NULL, display_name text NOT NULL, active boolean NOT NULL DEFAULT false,
 password_hash text, invitation_hash text UNIQUE, invitation_expires_at timestamptz,
 UNIQUE(restaurant_id,email));
 CREATE TABLE IF NOT EXISTS driver_sessions(token_hash text PRIMARY KEY,driver_id uuid NOT NULL REFERENCES driver_accounts(id) ON DELETE CASCADE,expires_at timestamptz NOT NULL);`);
}
// Call with a transaction and the authenticated owner session; never a client-provided company ID.
export async function inviteDriver(db,{ownerToken,restaurantId,email,name,origin='https://bringness.de',delivery='email',unlockToken}){
 if(!tokenPattern.test(ownerToken||'')||!uuid.test(restaurantId||'')||typeof name!=='string'||name.trim().length<2||name.trim().length>100)fail('Ungültige Fahrerdaten');
 if(!['email','share'].includes(delivery))fail('Ungültiger Versandweg');
 email=cleanMailAddress(email);
 const owner=(await db.query(`SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id
 JOIN sessions s ON s.user_id=u.id WHERE r.id=$1 AND s.token_hash=$2 AND s.expires_at>now()
 AND u.role='owner' AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF r,u,s`,[restaurantId,hash(ownerToken)])).rows[0];
 if(!owner)fail('Keine Berechtigung',403);
 if(delivery==='share'){
  const allowed=tokenPattern.test(unlockToken||'')&&(await db.query(`SELECT p.token_hash FROM personnel_unlocks p JOIN sessions s ON s.token_hash=p.session_hash WHERE p.token_hash=$1 AND p.session_hash=$2 AND p.user_id=s.user_id AND p.expires_at>now() AND s.expires_at>now() FOR SHARE OF p,s`,[hash(unlockToken),hash(ownerToken)])).rows[0];
  if(!allowed)fail('Verwaltungs-PIN erforderlich',403);
 }
 const token=crypto.randomBytes(32).toString('hex'),link=driverInvitationLink(origin,token),expiresAt=new Date(Date.now()+48*3600000).toISOString();
 const result=await db.query(`INSERT INTO driver_accounts(restaurant_id,email,display_name,invitation_hash,invitation_expires_at)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(restaurant_id,email) DO NOTHING RETURNING id`,[restaurantId,email,name.trim(),hash(token),expiresAt]);
 const driver=result.rows[0];if(!driver)fail('Fahrerzugang besteht bereits',409);
 if(delivery==='email')await enqueueMail(db,'driver:'+driver.id,email,{subject:'Bringness – Dein Fahrerzugang',text:'Dein Betrieb hat dich als Fahrer eingeladen. Öffne den persönlichen Link auf deinem Smartphone, aktiviere zuerst deinen Zugang mit deinem neuen Passwort und tippe danach auf der Seite auf Fahrer-App installieren. Kein App Store erforderlich.\n\n'+link+'\n\nDer Link ist 48 Stunden gültig und nur einmal nutzbar.',expiresAt});
 return {id:driver.id,status:'pending',mailStatus:delivery==='email'?'queued':'manual',...(delivery==='share'?{invitationLink:link,expiresAt}:{})};
}
export async function activateDriver(db,{token,password}){
 if(!tokenPattern.test(token||''))fail('Dieser Link ist ungültig, abgelaufen oder wurde bereits benutzt. Einladungslinks sind 48 Stunden, Passwort-Links 24 Stunden gültig. Fordere unten einen neuen Link an.',400,'DRIVER_LINK_EXPIRED');if(typeof password!=='string'||password.length<6||password.length>128)fail('Passwort ist Pflicht: Bitte ein neues Passwort mit mindestens 6 Zeichen eingeben.',400,'DRIVER_PASSWORD_REQUIRED');
 const passwordHash=await saltedSecretHash(password);
 const row=(await db.query(`UPDATE driver_accounts SET active=true,password_hash=$2,invitation_hash=NULL,invitation_expires_at=NULL
 WHERE invitation_hash=$1 AND invitation_expires_at>now() AND ((active=false AND password_hash IS NULL) OR (active=true AND password_hash IS NOT NULL)) RETURNING id,restaurant_id,email`,[hash(token),passwordHash])).rows[0];
 if(!row)fail('Dieser Link ist ungültig, abgelaufen oder wurde bereits benutzt. Einladungslinks sind 48 Stunden, Passwort-Links 24 Stunden gültig. Fordere unten einen neuen Link an.',400,'DRIVER_LINK_EXPIRED');
 await db.query('DELETE FROM driver_sessions WHERE driver_id=$1',[row.id]);return {activated:true,restaurantId:row.restaurant_id,email:row.email};
}
export async function authenticateDriver(db,{restaurantId,email,password}){
 if(!uuid.test(restaurantId||'')||!cleanMailAddress(email))fail('Betriebskennung (UUID) und gültige E-Mail sind Pflicht. Bitte beides prüfen.',400,'DRIVER_LOGIN_INPUT');if(typeof password!=='string'||password.length<6||password.length>128)fail('Passwort ist Pflicht: Bitte dein bei der Aktivierung gesetztes Fahrerpasswort eingeben oder unten Passwort vergessen nutzen.',400,'DRIVER_PASSWORD_REQUIRED');
 const row=(await db.query('SELECT id,password_hash FROM driver_accounts WHERE restaurant_id=$1 AND email=$2 AND active=true',[restaurantId,cleanMailAddress(email)])).rows[0];
 if(!row||!await secretMatches(password,row.password_hash,{allowLegacy:false}))fail('Anmeldung fehlgeschlagen: E-Mail oder Passwort stimmt nicht, oder der Zugang ist noch nicht aktiviert. Bitte aktiviertes Fahrerpasswort prüfen oder Passwort vergessen nutzen.',401,'DRIVER_LOGIN_FAILED');
 const token=crypto.randomBytes(32).toString('hex');
 const result=await db.query(`INSERT INTO driver_sessions(token_hash,driver_id,expires_at) SELECT $1,id,now()+interval '8 hours' FROM driver_accounts WHERE id=$2 AND active=true RETURNING driver_id`,[hash(token),row.id]);
 if(!result.rows.length)fail('Anmeldung fehlgeschlagen: E-Mail oder Passwort stimmt nicht, oder der Zugang ist noch nicht aktiviert. Bitte aktiviertes Fahrerpasswort prüfen oder Passwort vergessen nutzen.',401,'DRIVER_LOGIN_FAILED');
 return {token};
}
export async function driverSession(db,token){
 if(!tokenPattern.test(token||''))return null;
 return (await db.query(`SELECT d.id,d.restaurant_id,d.display_name FROM driver_sessions s JOIN driver_accounts d ON d.id=s.driver_id WHERE s.token_hash=$1 AND s.expires_at>now() AND d.active=true`,[hash(token)])).rows[0]??null;
}
export async function revokeDriver(db,{ownerToken,driverId}){
 if(!tokenPattern.test(ownerToken||'')||!uuid.test(driverId||''))fail('Ungültige Anfrage');
 const row=(await db.query(`UPDATE driver_accounts d SET active=false,invitation_hash=NULL,invitation_expires_at=NULL
 FROM restaurants r,users u,sessions s WHERE d.id=$1 AND d.restaurant_id=r.id AND u.company_id=r.company_id
 AND s.user_id=u.id AND s.token_hash=$2 AND s.expires_at>now() AND u.role='owner' AND u.status='active'
 AND NOT coalesce(u.must_change_password,false) RETURNING d.id`,[driverId,hash(ownerToken)])).rows[0];
 if(!row)fail('Keine Berechtigung',403);
 await db.query('DELETE FROM driver_sessions WHERE driver_id=$1',[row.id]);
 await db.query("UPDATE transactional_mail SET status='failed',payload='',last_error='driver_revoked' WHERE dedupe_key=$1 AND status='pending'",['driver:'+row.id]);
 return {revoked:true};
}
export async function requestDriverPasswordReset(db,{restaurantId,email,origin}={}){
 const mail=cleanMailAddress(email);
 if(!uuid.test(restaurantId||'')||!mail)fail('Betriebskennung (UUID) und gültige E-Mail sind Pflicht, damit wir den Passwort-Link senden können.',400,'DRIVER_RESET_INPUT');
 const row=(await db.query('SELECT id,display_name,email FROM driver_accounts WHERE restaurant_id=$1 AND email=$2 AND ((active=true AND password_hash IS NOT NULL) OR (active=false AND password_hash IS NULL AND invitation_hash IS NOT NULL))',[restaurantId,mail])).rows[0];
 if(row){const token=crypto.randomBytes(32).toString('hex'),link=driverInvitationLink(origin,token),expiresAt=new Date(Date.now()+86400000).toISOString();
 await db.query('UPDATE driver_accounts SET invitation_hash=$2,invitation_expires_at=$3 WHERE id=$1',[row.id,hash(token),expiresAt]);
 await enqueueMail(db,'driver-reset:'+row.id+':'+hash(token).slice(0,16),row.email,{subject:'Bringness – Fahrerpasswort zurücksetzen',text:'Hallo '+row.display_name+',\n\ndu hast ein neues Fahrerpasswort angefordert. Öffne den Link, setze ein neues Passwort und melde dich danach in der Fahrer-App an. Der Link ist 24 Stunden gültig und nur einmal nutzbar. Kein App Store erforderlich.\n\n'+link+'\n\nWenn du das nicht warst, ignoriere diese E-Mail.',expiresAt});}
 return{ok:true,code:'DRIVER_RESET_SENT',message:'Wenn ein Fahrerzugang zu Betriebskennung und E-Mail besteht, wurde ein Passwort-Link per E-Mail gesendet. Er ist 24 Stunden gültig. Bitte auch Spam/Junk prüfen (Absender: Bringness).'};
}
