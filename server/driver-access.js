import crypto from 'node:crypto';
import {cleanMailAddress,enqueueMail} from './transactional-mail.js';
import {saltedSecretHash,secretMatches} from './secret-derivation.js';
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tokenPattern=/^[a-f0-9]{64}$/;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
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
 CREATE TABLE IF NOT EXISTS driver_shifts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),driver_id uuid NOT NULL REFERENCES driver_accounts(id),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),expires_at timestamptz NOT NULL,
 ended_at timestamptz,end_reason text);
 CREATE UNIQUE INDEX IF NOT EXISTS driver_one_shift ON driver_shifts(driver_id) WHERE ended_at IS NULL;
 CREATE INDEX IF NOT EXISTS driver_shift_history ON driver_shifts(driver_id,started_at DESC);
 CREATE TABLE IF NOT EXISTS driver_sessions(token_hash text PRIMARY KEY,driver_id uuid NOT NULL REFERENCES driver_accounts(id) ON DELETE CASCADE,expires_at timestamptz NOT NULL);`);
}
// Call with a transaction and the authenticated owner session; never a client-provided company ID.
export async function inviteDriver(db,{ownerToken,restaurantId,email,name,origin='https://bringness.de'}){
 if(!tokenPattern.test(ownerToken||'')||!uuid.test(restaurantId||'')||typeof name!=='string'||name.trim().length<2||name.trim().length>100)fail('Ungültige Fahrerdaten');
 email=cleanMailAddress(email);
 const owner=(await db.query(`SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id
 JOIN sessions s ON s.user_id=u.id WHERE r.id=$1 AND s.token_hash=$2 AND s.expires_at>now()
 AND u.role='owner' AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF r,u,s`,[restaurantId,hash(ownerToken)])).rows[0];
 if(!owner)fail('Keine Berechtigung',403);
 const token=crypto.randomBytes(32).toString('hex'),link=driverInvitationLink(origin,token),expiresAt=new Date(Date.now()+48*3600000).toISOString();
 const result=await db.query(`INSERT INTO driver_accounts(restaurant_id,email,display_name,invitation_hash,invitation_expires_at)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(restaurant_id,email) DO NOTHING RETURNING id`,[restaurantId,email,name.trim(),hash(token),expiresAt]);
 const driver=result.rows[0];if(!driver)fail('Fahrerzugang besteht bereits',409);
 await enqueueMail(db,'driver:'+driver.id,email,{subject:'Bringness – Dein Fahrerzugang',text:'Dein Betrieb hat dich als Fahrer eingeladen. Öffne den persönlichen Link auf deinem Smartphone, aktiviere deinen Zugang und füge die Web-App zum Startbildschirm hinzu. Kein App Store erforderlich.\n\n'+link+'\n\nDer Link ist 48 Stunden gültig und nur einmal nutzbar. Bitte nicht weiterleiten.\n\nFür spätere Anmeldungen öffne '+new URL(link).origin+'/fahrer/ und verwende diese E-Mail-Adresse und dein selbst gewähltes Passwort.\nBetriebskennung: '+restaurantId,expiresAt});
 return {id:driver.id,status:'pending',mailStatus:'queued'};
}
export async function activateDriver(db,{token,password}){
 if(!tokenPattern.test(token||'')||typeof password!=='string'||password.length<12||password.length>128)fail('Gültiger Link und Passwort mit mindestens 12 Zeichen erforderlich');
 const passwordHash=await saltedSecretHash(password);
 const row=(await db.query(`UPDATE driver_accounts SET active=true,password_hash=$2,invitation_hash=NULL,invitation_expires_at=NULL
 WHERE invitation_hash=$1 AND invitation_expires_at>now() AND active=false AND password_hash IS NULL RETURNING id,restaurant_id,email`,[hash(token),passwordHash])).rows[0];
 if(!row)fail('Einladungslink ungültig oder abgelaufen');
 return {activated:true,restaurantId:row.restaurant_id,email:row.email};
}
export async function authenticateDriver(db,{restaurantId,email,password}){
 if((restaurantId&&!uuid.test(restaurantId))||typeof password!=='string'||password.length>128)fail('Anmeldung fehlgeschlagen',401);
 const matches=(await db.query('SELECT id,password_hash FROM driver_accounts WHERE ($1::uuid IS NULL OR restaurant_id=$1) AND email=$2 AND active=true LIMIT 2',[restaurantId||null,cleanMailAddress(email)])).rows;
 const row=matches.length===1?matches[0]:null;
 if(!row||!await secretMatches(password,row.password_hash,{allowLegacy:false}))fail('Anmeldung fehlgeschlagen',401);
 const token=crypto.randomBytes(32).toString('hex');
 const result=await db.query(`INSERT INTO driver_sessions(token_hash,driver_id,expires_at) SELECT $1,id,now()+interval '8 hours' FROM driver_accounts WHERE id=$2 AND active=true FOR SHARE RETURNING driver_id`,[hash(token),row.id]);
 if(!result.rows.length)fail('Anmeldung fehlgeschlagen',401);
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
 await finishShift(db,row.id,'revoked');
 await db.query('DELETE FROM driver_sessions WHERE driver_id=$1',[row.id]);
 await db.query("UPDATE transactional_mail SET status='failed',payload='',last_error='driver_revoked' WHERE dedupe_key=$1 AND status='pending'",['driver:'+row.id]);
 return {revoked:true};
}

// Use the same availability check for owner dispatch and paid QR handoff.
const shiftQuery=`SELECT 1 FROM driver_shifts shift
 WHERE shift.driver_id=d.id AND shift.ended_at IS NULL AND shift.expires_at>clock_timestamp()`;
export const onDuty=`EXISTS (${shiftQuery})`;

// Recheck the locked shift row if a concurrent clock-out has just committed.
export const lockDuty=`EXISTS (${shiftQuery} FOR SHARE)`;

export async function dutyStatus(db,id){
 const last=(await db.query(`SELECT started_at,ended_at,expires_at,end_reason,
  ended_at IS NULL AND expires_at>clock_timestamp() AS running
  FROM driver_shifts WHERE driver_id=$1 ORDER BY started_at DESC LIMIT 1`,[id])).rows[0];
 return {onDuty:last?.running===true,last:last??null};
}
async function finishShift(db,id,reason){
 await db.query(`UPDATE driver_shifts SET ended_at=least(clock_timestamp(),expires_at),
 end_reason=CASE WHEN expires_at<=clock_timestamp() THEN 'expired' ELSE $2 END
 WHERE driver_id=$1 AND ended_at IS NULL`,[id,reason]);
}
// Called within a transaction. Serialize device changes against assignment and revocation.
export async function setDuty(db,token,enabled,logout=false){
 if(typeof enabled!=='boolean')fail('Dienststatus fehlt');
 const session=tokenPattern.test(token||'')&&(await db.query(`SELECT d.id,s.expires_at
 FROM driver_accounts d JOIN driver_sessions s ON s.driver_id=d.id
 WHERE d.active AND s.token_hash=$1 AND s.expires_at>clock_timestamp() FOR UPDATE OF d,s`,[hash(token)])).rows[0];
 if(!session){if(logout)return;fail('Bitte anmelden',401)}
 if(!enabled)await finishShift(db,session.id,logout?'logout':'manual');
 else if(!(await dutyStatus(db,session.id)).onDuty){
  await finishShift(db,session.id,'expired');
  await db.query('INSERT INTO driver_shifts(driver_id,expires_at) VALUES($1,$2)',[session.id,session.expires_at]);
 }
 if(logout)await db.query('DELETE FROM driver_sessions WHERE token_hash=$1',[hash(token)]);
 return dutyStatus(db,session.id);
}
