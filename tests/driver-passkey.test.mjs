import test from 'node:test';
import assert from 'node:assert/strict';
import {
 migrateDriverPasskeys,
 driverPasskeyStatus,
 driverPasskeyRevoke,
 driverPasskeyAuthOptions,
 driverPasskeyRegisterVerify,
} from '../server/driver-passkey.js';

test('Passkey-Migration legt Challenge-Ablauf und Credentials mandantengebunden an',async()=>{
 const statements=[];
 await migrateDriverPasskeys({query:async(sql)=>{statements.push(sql);return{rows:[]};}});
 assert.ok(statements.some(sql=>sql.includes('driver_webauthn_credentials')));
 assert.ok(statements.some(sql=>sql.includes('driver_webauthn_challenges')));
 assert.ok(statements.join('\\n').includes('expires_at'));
});

test('Passkey-Anmeldung listet nur fremdfreie Challenge-Anmeldungen und verweigert fremde Credentials',async()=>{
 const restaurant='12345678-1234-1234-1234-123456789abc',driver='22345678-1234-1234-1234-123456789abc';
 let calls=[];
 const db={query:async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM driver_sessions'))return{rows:[{id:driver,restaurant_id:restaurant,display_name:'Fahrer',email:'fahrer@example.test'}]};
  if(sql.includes('FROM driver_webauthn_credentials')&&sql.includes('SELECT credential_id'))return{rows:[{credential_id:'allowed-credential'}]};
  if(sql.includes('INSERT INTO driver_webauthn_challenges'))return{rows:[{id:'challenge-1'}]};
  if(sql.includes('SELECT id FROM driver_webauthn_challenges'))return{rows:[{id:'challenge-1'}]};
  return{rows:[{id:'device-1',credential_id:'allowed-credential',device_name:'Telefon'}]};
 }};
 const options=await driverPasskeyAuthOptions(db,{restaurantId:restaurant,email:'fahrer@example.test',origin:'https://bringness.de'});
 assert.equal(typeof options.options.challenge,'string');
 assert.equal(options.options.allowCredentials[0].id,'allowed-credential');
 await assert.rejects(driverPasskeyLoginForForeignTest(db,options.challengeId,'foreign-credential'),{code:'PASSKEY_CREDENTIAL_REVOKED'});
});

async function driverPasskeyLoginForForeignTest(db,challengeId,credentialId){
 const calls=[];const challengeDb={query:async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM driver_webauthn_challenges'))return{rows:[{id:challengeId,challenge:'challenge',kind:'authenticate',driver_id:'22345678-1234-1234-1234-123456789abc'}]};
  if(sql.includes('FROM driver_webauthn_credentials'))return{rows:[]};
  return{rows:[]};
 }};
 const {driverPasskeyLogin}=await import('../server/driver-passkey.js');
 await driverPasskeyLogin(challengeDb,{origin:'https://bringness.de',challengeId,response:{id:credentialId}});
}

test('Passkey-Gerät kann nur vom eigenen aktiven Fahrerzugang widerrufen werden',async()=>{
 const calls=[];
 const db={query:async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('FROM driver_sessions'))return{rows:[{id:'d1',restaurant_id:'r1',display_name:'Fahrer',email:'fahrer@example.test'}]};
  if(sql.includes('UPDATE driver_webauthn_credentials'))return{rows:[{id:'device-1'}]};
  return{rows:[]};
 }};
 assert.deepEqual(await driverPasskeyRevoke(db,{sessionToken:'a'.repeat(64),credentialId:'credential-1'}),{revoked:true});
 assert.match(calls.find(call=>call.sql.includes('UPDATE driver_webauthn_credentials')).sql,/driver_id=\$1/);
 await assert.rejects(driverPasskeyRevoke(db,{sessionToken:'a'.repeat(64),credentialId:'bad credential'}),{status:400});
});
