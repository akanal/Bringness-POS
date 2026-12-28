import test from 'node:test';
import assert from 'node:assert/strict';
import {driverInvitationLink,inviteDriver,activateDriver,driverSession,authenticateDriver,requestDriverPasswordReset} from './driver-access.js';
const token='a'.repeat(64);
test('activation link is HTTPS, fragment-only, no store',()=>{
 assert.equal(driverInvitationLink('https://bringness.de',token),'https://bringness.de/fahrer/#activate='+token);
 assert.throws(()=>driverInvitationLink('http://bringness.de',token));
 assert.throws(()=>driverInvitationLink('https://user:pass@bringness.de',token));
 assert.throws(()=>driverInvitationLink('https://bringness.de','invalid'));
});
test('no invitation without authenticated owner and matching restaurant',async()=>{
 const db={query:async()=>({rows:[]})};
 await assert.rejects(inviteDriver(db,{ownerToken:token,restaurantId:'12345678-1234-1234-1234-123456789abc',name:'Driver Test',email:'driver@example.de'}),{status:403});
});
test('invalid activation and malformed sessions are rejected',async()=>{
 const db={query:async()=>{throw Error('must not query')}};
 await assert.rejects(activateDriver(db,{token:'wrong',password:'VeryLongPassword123'}),{status:400});
 assert.equal(await driverSession(db,'invalid'),null);
});
test('empty driver password has clear code',async()=>{await assert.rejects(authenticateDriver({query:async()=>({rows:[]})},{restaurantId:'12345678-1234-1234-1234-123456789abc',email:'driver@example.de',password:''}),e=>e.code==='DRIVER_PASSWORD_REQUIRED'&&/Passwort ist Pflicht/.test(e.message))});
test('password reset mails one-hour link only for active driver',async()=>{const calls=[];const db={query:async(q,a)=>{calls.push([q,a]);return{rows:q.startsWith('SELECT')?[{id:'d1',display_name:'Driver Test',email:'driver@example.de'}]:[]}}};const r=await requestDriverPasswordReset(db,{restaurantId:'12345678-1234-1234-1234-123456789abc',email:'driver@example.de',origin:'https://bringness.de'});assert.equal(r.code,'DRIVER_RESET_SENT');assert.ok(calls.some(c=>String(c[0]).includes('invitation_expires_at')));assert.ok(calls.some(c=>JSON.stringify(c).includes('transactional_mail')))});
test('password reset does not reveal unknown account',async()=>{const r=await requestDriverPasswordReset({query:async()=>({rows:[]})},{restaurantId:'12345678-1234-1234-1234-123456789abc',email:'none@example.de',origin:'https://bringness.de'});assert.equal(r.code,'DRIVER_RESET_SENT')});

test('password reset also mails invited not yet activated driver',async()=>{const calls=[];const db={query:async(q,a)=>{calls.push(String(q));return{rows:String(q).startsWith('SELECT')?[{id:'d2',display_name:'Driver Test',email:'driver@example.de'}]:[]}}};const r=await requestDriverPasswordReset(db,{restaurantId:'12345678-1234-1234-1234-123456789abc',email:'driver@example.de',origin:'https://bringness.de'});assert.equal(r.code,'DRIVER_RESET_SENT');assert.match(r.message,/24 Stunden/);assert.match(r.message,/Spam/);assert.ok(calls[0].includes('invitation_hash IS NOT NULL'))});
