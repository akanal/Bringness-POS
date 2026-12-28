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
 const calls=[];const db={query:async(q,a)=>{calls.push([q,a]);return{rows:q.startsWith('SELECT')?[{id:'d1',email,recently_requested:false}]:[]}}};
 const result=await requestDriverLoginLink(db,{restaurantId,email});
 assert.equal(result.code,'DRIVER_LINK_REQUESTED');assert.match(result.message,/60 Minuten ab Versand/);assert.match(result.message,/Spam/);
 assert.match(calls[0][0],/restaurant_id=\$1 AND email=\$2/);assert.match(calls[0][0],/invitation_hash IS NOT NULL/);assert.match(calls[0][0],/FOR UPDATE/);assert.match(calls[0][0],/m\.status IN \('pending','sending'\)/);
 const stored=calls.find(([q])=>q.includes('SET login_hash'));assert.match(stored[1][1],/^[a-f0-9]{64}$/);
 const queued=calls.find(([q])=>q.startsWith('INSERT INTO transactional_mail'));assert.equal(queued[1][1],email);assert.ok(!queued[1][2].includes('#login='));
 assert.ok(!JSON.stringify(result).includes(stored[1][1]));
 assert.deepEqual(result,await requestDriverLoginLink({query:async()=>({rows:[]})},{restaurantId,email:'none@example.de'}));
});
test('repeated request within one minute cannot invalidate the previous link',async()=>{
 let count=0;const db={query:async()=>{count++;return{rows:[{id:'d1',email,recently_requested:true}]}}};
 assert.equal((await requestDriverLoginLink(db,{restaurantId,email})).code,'DRIVER_LINK_REQUESTED');assert.equal(count,1);
});
