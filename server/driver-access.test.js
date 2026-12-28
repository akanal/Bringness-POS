import test from 'node:test';
import assert from 'node:assert/strict';
import {driverInvitationLink,inviteDriver,redeemDriverLink,driverSession,requestDriverLoginLink,driverLoginInput} from './driver-access.js';
const token='a'.repeat(64),restaurantId='12345678-1234-1234-1234-123456789abc',email='driver@example.de';
test('driver links are HTTPS, fragment-only and typed',()=>{
 assert.equal(driverInvitationLink('https://bringness.de',token),'https://bringness.de/fahrer/#activate='+token);
 assert.equal(driverInvitationLink('https://bringness.de',token,'login'),'https://bringness.de/fahrer/#login='+token);
 assert.throws(()=>driverInvitationLink('http://bringness.de',token));
 assert.throws(()=>driverInvitationLink('https://user:pass@bringness.de',token));
 assert.throws(()=>driverInvitationLink('https://bringness.de','invalid'));
 assert.throws(()=>driverInvitationLink('https://bringness.de',token,'other'));
});
test('no invitation without authenticated owner and matching restaurant',async()=>{
 const db={query:async()=>({rows:[]})};
 await assert.rejects(inviteDriver(db,{ownerToken:token,restaurantId,name:'Driver Test',email}),{status:403});
});
test('invalid links and malformed sessions are rejected before database access',async()=>{
 const db={query:async()=>{throw Error('must not query')}};
 for(const body of [{token:'wrong',kind:'login'},{token,kind:'other'},{token:[token],kind:'activate'}])await assert.rejects(redeemDriverLink(db,body),{status:400,code:'DRIVER_LINK_EXPIRED'});
 assert.equal(await driverSession(db,'invalid'),null);
});
test('valid login input is normalized, incorrect data has a clear code',()=>{
 assert.deepEqual(driverLoginInput({restaurantId:' '+restaurantId.toUpperCase()+' ',email:' DRIVER@EXAMPLE.DE '}),{restaurantId,email});
 for(const input of [{restaurantId:'wrong',email},{restaurantId,email:'invalid'},{restaurantId,email:[email]}])assert.throws(()=>driverLoginInput(input),{status:400,code:'DRIVER_LOGIN_INPUT'});
});
test('login link is encrypted in queue, not returned; unknown and revoked are indistinguishable',async()=>{
 const calls=[];const db={query:async(q,a)=>{calls.push([q,a]);return{rows:q.startsWith('SELECT id,email')?[{id:'d1',email}]:q.startsWith('SELECT count')?[{count:0,recently_requested:false}]:[]}}};
 const result=await requestDriverLoginLink(db,{restaurantId,email});
 assert.equal(result.code,'DRIVER_LINK_REQUESTED');assert.match(result.message,/2 Stunden ab Versand/);assert.match(result.message,/Spam/);
 assert.match(calls[0][0],/restaurant_id=\$1 AND email=\$2/);assert.match(calls[0][0],/invitation_hash IS NOT NULL/);assert.match(calls[0][0],/FOR UPDATE/);assert.match(calls[2][0],/m\.status IN \('pending','sending'\)/);
 const stored=calls.find(([q])=>q.startsWith('INSERT INTO driver_login_links'));assert.match(stored[1][1],/^[a-f0-9]{64}$/);
 const queued=calls.find(([q])=>q.startsWith('INSERT INTO transactional_mail'));assert.equal(queued[1][1],email);assert.ok(!queued[1][2].includes('#login='));
 assert.ok(!JSON.stringify(result).includes(stored[1][1]));
 assert.deepEqual(result,await requestDriverLoginLink({query:async()=>({rows:[]})},{restaurantId,email:'none@example.de'}));
});
test('repeated request within one minute cannot invalidate the previous link',async()=>{
 for(const state of [{count:1,recently_requested:true},{count:5,recently_requested:false}]){
 const calls=[];const db={query:async(q)=>{calls.push(q);return{rows:q.startsWith('SELECT id,email')?[{id:'d1',email}]:q.startsWith('SELECT count')?[state]:[]}}};
 assert.equal((await requestDriverLoginLink(db,{restaurantId,email})).code,'DRIVER_LINK_REQUESTED');
 assert.ok(calls.every(q=>!q.startsWith('INSERT')));
 }
});
import {loginDriver} from './driver-access.js';
import {saltedSecretHash} from './secret-derivation.js';
test('link alone does not sign in: password must be set, then session starts immediately',async()=>{
 const calls=[];const db={query:async(q,a)=>{calls.push([q,a]);if(q.startsWith('SELECT'))return{rows:[{id:'d1',restaurant_id:restaurantId,email,active:false}]};if(q.includes('UPDATE driver_accounts'))return{rows:[{id:'d1',restaurant_id:restaurantId,email}]};return{rows:[]};}};
 const first=await redeemDriverLink(db,{token,kind:'activate'});
 assert.equal(first.needsPassword,true);assert.ok(!calls.some(([q])=>q.startsWith('UPDATE')||q.startsWith('INSERT')||q.startsWith('DELETE')));
 await assert.rejects(redeemDriverLink(db,{token,kind:'activate',password:'kurz'}),{status:400});
 const done=await redeemDriverLink(db,{token,kind:'activate',password:'sicheres-passwort'});
 assert.ok(done.token);const upd=calls.find(([q])=>q.includes('password_hash'));assert.ok(upd);assert.ok(!JSON.stringify(upd[1]).includes('sicheres-passwort'));
 assert.ok(calls.some(([q])=>q.includes('INSERT INTO driver_sessions')));
});
test('password login requires the correct password',async()=>{
 const password_hash=await saltedSecretHash('sicheres-passwort');const calls=[];
 const db={query:async(q,a)=>{calls.push([q,a]);return q.startsWith('SELECT')?{rows:[{id:'d1',restaurant_id:restaurantId,email,password_hash}]}:{rows:[]};}};
 await assert.rejects(loginDriver(db,{restaurantId,email,password:'falsch-falsch'}),{status:401,code:'DRIVER_LOGIN_INVALID'});
 await assert.rejects(loginDriver(db,{restaurantId,email,password:''}),{status:401});
 const ok=await loginDriver(db,{restaurantId,email,password:'sicheres-passwort'});assert.ok(ok.token);
});
