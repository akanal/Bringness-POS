import crypto from 'node:crypto';
import {
 generateRegistrationOptions,
 verifyRegistrationResponse,
 generateAuthenticationOptions,
 verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const base64url=value=>Buffer.from(value).toString('base64url');
const fail=(message,status=400,code='DRIVER_PASSKEY_ERROR')=>{throw Object.assign(Error(message),{status,code});};

export async function migrateDriverPasskeys(db){
 await db.query(`CREATE TABLE IF NOT EXISTS driver_webauthn_credentials(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),driver_id uuid NOT NULL REFERENCES driver_accounts(id) ON DELETE CASCADE,
  credential_id text NOT NULL UNIQUE,public_key text NOT NULL,sign_count bigint NOT NULL DEFAULT 0,
  transports text[] NOT NULL DEFAULT '{}',device_name text NOT NULL DEFAULT 'Dieses Gerät',
  backed_up boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now(),revoked_at timestamptz);
 CREATE TABLE IF NOT EXISTS driver_webauthn_challenges(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),challenge text NOT NULL UNIQUE,challenge_hash text NOT NULL UNIQUE,
  kind text NOT NULL CHECK(kind IN ('register','authenticate')),driver_id uuid REFERENCES driver_accounts(id) ON DELETE CASCADE,
  restaurant_id uuid REFERENCES restaurants(id) ON DELETE CASCADE,email text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now())`);
}

import {driverSession} from './driver-access.js';

function rpFrom(origin){
  try{
   const url=new URL(origin);
   if(url.protocol==='http:'&&url.hostname==='localhost')return{rpID:url.hostname,expectedOrigin:url.origin};
   if(url.protocol!=='https:')fail('Unsichere Passkey-Domain',403);
   return{rpID:url.hostname,expectedOrigin:url.origin};
  }catch{fail('Passkey-Domain ist ungültig',403);}
}

async function current(db,sessionToken){
  const driver=await driverSession(db,sessionToken);
  if(!driver)fail('Bitte erneut anmelden.',401,'DRIVER_SESSION_EXPIRED');
  return driver;
}

export async function driverPasskeyStatus(db,sessionToken){
  const driver=await current(db,sessionToken);
  const result=await db.query(`SELECT id,credential_id,device_name,created_at,backed_up FROM driver_webauthn_credentials
  WHERE driver_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 20`,[driver.id]);
  return{supported:true,devices:result.rows};
}

export async function driverPasskeyRegisterOptions(db,{sessionToken,origin}){
  const driver=await current(db,sessionToken);
  const rp=rpFrom(origin);
  const existing=await db.query(`SELECT credential_id FROM driver_webauthn_credentials
  WHERE driver_id=$1 AND revoked_at IS NULL`,[driver.id]);
  const options=await generateRegistrationOptions({
   rpName:'Bringness Fahrer',
   rpID:rp.rpID,
   userName:driver.email,
   userDisplayName:driver.display_name||driver.email,
   userID:Buffer.from(driver.id.replace(/-/g,''),'hex'),
   attestationType:'none',
   authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'preferred',requireResidentKey:false,userVerification:'required'},
   excludeCredentials:existing.rows.map(row=>({id:row.credential_id,type:'public-key'})),
  });
  await db.query("DELETE FROM driver_webauthn_challenges WHERE (driver_id=$1 AND kind='register') OR expires_at<=clock_timestamp()",[driver.id]);
  await db.query(`INSERT INTO driver_webauthn_challenges(challenge,challenge_hash,kind,driver_id,restaurant_id,email,expires_at)
   VALUES($1,$2,'register',$3,$4,$5,clock_timestamp()+interval '5 minutes')`,
   [options.challenge,digest(options.challenge),driver.id,driver.restaurant_id,driver.email]);
  const row=(await db.query(`SELECT id FROM driver_webauthn_challenges WHERE challenge_hash=$1`,[digest(options.challenge)])).rows[0];
  return{challengeId:row.id,options};
}

export async function driverPasskeyRegisterVerify(db,{sessionToken,origin,challengeId,response,deviceName}){
  const driver=await current(db,sessionToken);
  const rp=rpFrom(origin);
  const challenge=(await db.query(`SELECT * FROM driver_webauthn_challenges
   WHERE id=$1 AND kind='register' AND driver_id=$2 AND expires_at>clock_timestamp() FOR UPDATE`,
   [challengeId,driver.id])).rows[0];
  if(!challenge)fail('Die Passkey-Einrichtung ist abgelaufen. Bitte erneut beginnen.',400,'PASSKEY_CHALLENGE_EXPIRED');
  const verification=await verifyRegistrationResponse({
   response,
   expectedChallenge:challenge.challenge,
   expectedOrigin:rp.expectedOrigin,
   expectedRPID:rp.rpID,
   requireUserVerification:true,
   requireUserPresence:true,
  });
  if(!verification.verified||!verification.registrationInfo)fail('Die Passkey-Antwort konnte nicht verifiziert werden.',400,'PASSKEY_VERIFICATION_FAILED');
  const info=verification.registrationInfo;
  const credentialID=String(info.credential.id);
  const existingCredential=(await db.query('SELECT driver_id FROM driver_webauthn_credentials WHERE credential_id=$1 FOR SHARE',[credentialID])).rows[0];
  if(existingCredential&&existingCredential.driver_id!==driver.id)fail('Dieses Passkey-Gerät gehört bereits zu einem anderen Fahrerzugang.',409,'PASSKEY_CREDENTIAL_TENANT_CONFLICT');
  const publicKey=base64url(info.credential.publicKey);
  const count=Number(info.credential.counter||0);
  const transports=Array.isArray(info.credential.transports)?info.credential.transports:[];
  const name=String(deviceName||'Dieses Gerät').slice(0,60);
  const backedUp=Boolean(info.credentialBackedUp);
  if(existingCredential){
   await db.query(`UPDATE driver_webauthn_credentials SET public_key=$3,sign_count=$4,transports=$5,
    device_name=$6,backed_up=$7,revoked_at=NULL WHERE driver_id=$1 AND credential_id=$2`,
    [driver.id,credentialID,publicKey,count,transports,name,backedUp]);
  }else{
   await db.query(`INSERT INTO driver_webauthn_credentials
    (driver_id,credential_id,public_key,sign_count,transports,device_name,backed_up)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(credential_id) DO NOTHING`,
    [driver.id,credentialID,publicKey,count,transports,name,backedUp]);
   const owner=(await db.query('SELECT driver_id FROM driver_webauthn_credentials WHERE credential_id=$1',[credentialID])).rows[0];
   if(!owner||owner.driver_id!==driver.id)fail('Dieses Passkey-Gerät gehört bereits zu einem anderen Fahrerzugang.',409,'PASSKEY_CREDENTIAL_TENANT_CONFLICT');
  }
  await db.query('DELETE FROM driver_webauthn_challenges WHERE id=$1',[challenge.id]);
  return{registered:true};
}

export async function driverPasskeyRevoke(db,{sessionToken,credentialId}){
  const driver=await current(db,sessionToken);
  if(!/^[-A-Za-z0-9_]+$/.test(String(credentialId||'')))fail('Passkey-Gerät ungültig');
  const result=await db.query(`UPDATE driver_webauthn_credentials SET revoked_at=clock_timestamp()
   WHERE driver_id=$1 AND credential_id=$2 AND revoked_at IS NULL RETURNING id`,
   [driver.id,credentialId]);
  if(!result.rows.length)fail('Dieses Gerät ist nicht mehr eingerichtet.',404);
  return{revoked:true};
}

export async function driverPasskeyAuthOptions(db,{restaurantId,email,origin}){
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(restaurantId||'')))fail('Betriebskennung prüfen',400,'DRIVER_LOGIN_INPUT');
  if(typeof email!=='string'||email.length>254)fail('E-Mail-Adresse prüfen',400,'DRIVER_LOGIN_INPUT');
  const rp=rpFrom(origin);
  const driver=(await db.query(`SELECT d.id,d.restaurant_id,d.email,d.display_name
   FROM driver_accounts d WHERE d.restaurant_id=$1 AND lower(d.email)=lower($2) AND d.active=true`,
   [restaurantId,email.trim().toLowerCase()])).rows[0];
  if(!driver)fail('Für diese Zugangsdaten ist kein Passkey eingerichtet.',401,'PASSKEY_NOT_FOUND');
  const credentials=(await db.query(`SELECT credential_id FROM driver_webauthn_credentials
   WHERE driver_id=$1 AND revoked_at IS NULL`,[driver.id])).rows;
  if(!credentials.length)fail('Für dieses Gerät ist kein Passkey eingerichtet.',401,'PASSKEY_NOT_FOUND');
  const options=await generateAuthenticationOptions({
   rpID:rp.rpID,
   allowCredentials:credentials.map(row=>({id:row.credential_id,type:'public-key'})),
   userVerification:'required',
  });
  await db.query("DELETE FROM driver_webauthn_challenges WHERE (driver_id=$1 AND kind='authenticate') OR expires_at<=clock_timestamp()",[driver.id]);
  await db.query(`INSERT INTO driver_webauthn_challenges(challenge,challenge_hash,kind,driver_id,restaurant_id,email,expires_at)
   VALUES($1,$2,'authenticate',$3,$4,$5,clock_timestamp()+interval '5 minutes')`,
   [options.challenge,digest(options.challenge),driver.id,driver.restaurant_id,driver.email]);
  const row=(await db.query(`SELECT id FROM driver_webauthn_challenges WHERE challenge_hash=$1`,[digest(options.challenge)])).rows[0];
  return{challengeId:row.id,options};
}

export async function driverPasskeyLogin(db,{origin,challengeId,response}){
  const rp=rpFrom(origin);
  const challenge=(await db.query(`SELECT * FROM driver_webauthn_challenges
   WHERE id=$1 AND kind='authenticate' AND expires_at>clock_timestamp() FOR UPDATE`,
   [challengeId])).rows[0];
  if(!challenge)fail('Die Passkey-Anmeldung ist abgelaufen. Bitte erneut versuchen.',401,'PASSKEY_CHALLENGE_EXPIRED');
  const credential=(await db.query(`SELECT c.* FROM driver_webauthn_credentials c
   JOIN driver_accounts d ON d.id=c.driver_id
   WHERE c.credential_id=$1 AND c.driver_id=$2 AND c.revoked_at IS NULL AND d.active=true
   FOR UPDATE OF c`,[response?.id,challenge.driver_id])).rows[0];
  if(!credential)fail('Dieses Passkey-Gerät ist nicht mehr verfügbar.',401,'PASSKEY_CREDENTIAL_REVOKED');
  const verification=await verifyAuthenticationResponse({
   response,
   expectedChallenge:challenge.challenge,
   expectedOrigin:rp.expectedOrigin,
   expectedRPID:rp.rpID,
   credential:{id:credential.credential_id,publicKey:Buffer.from(credential.public_key,'base64url'),counter:Number(credential.sign_count||0),transports:credential.transports||[]},
   requireUserVerification:true,
  });
  if(!verification.verified)fail('Fingerabdruck/Gesicht konnte nicht verifiziert werden.',401,'PASSKEY_VERIFICATION_FAILED');
  const newCounter=Number(verification.authenticationInfo?.newCounter||0);
  if(newCounter>0&&newCounter<=Number(credential.sign_count||0))fail('Dieser Passkey wurde möglicherweise wiederholt verwendet.',401,'PASSKEY_COUNTER_REPLAY');
  await db.query('UPDATE driver_webauthn_credentials SET sign_count=$2 WHERE id=$1',[credential.id,newCounter]);
  await db.query('DELETE FROM driver_webauthn_challenges WHERE id=$1',[challenge.id]);
  const driver=(await db.query(`SELECT d.id,d.restaurant_id,d.email,d.display_name FROM driver_accounts d WHERE d.id=$1 AND d.active=true`,[challenge.driver_id])).rows[0];
  if(!driver)fail('Fahrerzugang ist nicht aktiv.',401);
  const token=crypto.randomBytes(32).toString('hex');
  await db.query("INSERT INTO driver_sessions(token_hash,driver_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[digest(token),driver.id]);
  return{signedIn:true,token,driverId:driver.id,restaurantId:driver.restaurant_id,email:driver.email};
}
