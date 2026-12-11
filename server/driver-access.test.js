import test from 'node:test';
import assert from 'node:assert/strict';
import {driverInvitationLink,inviteDriver,activateDriver,driverSession} from './driver-access.js';
const token='a'.repeat(64);
test('activation link is HTTPS, fragment-only, no store',()=>{
 assert.equal(driverInvitationLink('https://bringness.de',token),'https://bringness.de/fahrer/#activate='+token);
 assert.throws(()=>driverInvitationLink('http://bringness.de',token));
 assert.throws(()=>driverInvitationLink('https://user:pass@bringness.de',token));
 assert.throws(()=>driverInvitationLink('https://bringness.de','invalid'));
});
test('no invitation without authenticated owner and matching restaurant',async()=>{
 const db={query:async()=>({rows:[]})};
 await assert.rejects(inviteDriver(db,{ownerToken:token,restaurantId:'12345678-1234-1234-1234-123456789abc',name:'Driver Test',email:'driver@example.test'}),{status:403});
});
test('invalid activation and malformed sessions are rejected',async()=>{
 const db={query:async()=>{throw Error('must not query')}};
 await assert.rejects(activateDriver(db,{token:'wrong',password:'VeryLongPassword123'}),{status:400});
 assert.equal(await driverSession(db,'invalid'),null);
});
