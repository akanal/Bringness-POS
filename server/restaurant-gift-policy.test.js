import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantGiftQuote as quote,standardGiftExpiry as expiry,giftRedemption as redeem,dueGiftReminder as reminder} from './restaurant-gift-policy.js';
test('commission is 5% of face value, not existing goods-net policy',()=>{
 assert.deepEqual(quote(10000),{currency:'EUR',faceValueCents:10000,rateBasisPoints:500,commissionCents:500,restaurantShareCents:9500});
 assert.equal(quote(10).commissionCents,1);
 assert.equal(quote(Number.MAX_SAFE_INTEGER).restaurantShareCents+quote(Number.MAX_SAFE_INTEGER).commissionCents,Number.MAX_SAFE_INTEGER);
 for(const n of [0,-1,1.1,NaN,Infinity,'100'])assert.throws(()=>quote(n));
});
test('standard expiry follows purchase calendar year, validates dates',()=>{
 assert.equal(expiry('2026-12-31'),'2029-12-31');
 assert.equal(expiry('2027-01-01'),'2030-12-31');
 assert.throws(()=>expiry('2026-02-29'));assert.throws(()=>expiry('2026-1-1'));
});
const state={issuerId:'r1',actorCompanyId:'r1',faceValueCents:5000,remainingCents:5000,amountCents:2000,paymentVerified:true,usable:true};
test('partial and full redemption arithmetic',()=>{
 assert.deepEqual(redeem(state),{redeemedCents:2000,remainingCents:3000});
 assert.equal(redeem({...state,remainingCents:3000,amountCents:3000}).remainingCents,0);
});
test('wrong issuer, unverified payment, blocked card and overspending rejected',()=>{
 for(const changes of [{actorCompanyId:'r2'},{paymentVerified:false},{usable:false},{amountCents:5001},{amountCents:0},{remainingCents:6000},{remainingCents:0}])assert.throws(()=>redeem({...state,...changes}));
});
const base={expiry:'2029-12-31',today:'2029-10-02',remainingCents:5000,paymentVerified:true,usable:true};
test('reminder milestones and suppression',()=>{
 assert.equal(reminder(base),90);
 assert.equal(reminder({...base,today:'2029-12-01'}),30);
 assert.equal(reminder({...base,today:'2029-12-24'}),7);
 for(const changes of [{sentDays:[90]},{remainingCents:0},{usable:false},{paymentVerified:false},{today:'2029-12-31'},{today:'2029-09-01'}])assert.equal(reminder({...base,...changes}),null);
});
