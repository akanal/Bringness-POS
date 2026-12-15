import test from 'node:test';
import assert from 'node:assert/strict';
import {readAdjustments} from './mollie-adjustments.js';
const amount=value=>({currency:'EUR',value});
const payment={id:'tr_test',amount:amount('15.00'),amountRefunded:amount('4.00'),amountChargedBack:amount('2.00')};
const refund={resource:'refund',paymentId:payment.id,id:'re_123',status:'refunded',amount:amount('4.00'),createdAt:'2026-12-01T10:00:00Z'};
const dispute={...refund,resource:'chargeback',id:'chb_123',amount:amount('2.00')};
const provider=(refunds,chargebacks=[dispute],next=null)=>async path=>{
 assert.match(path,/^payments\/tr_test\/(refunds|chargebacks)\?limit=250/);
 return {_embedded:{refunds,chargebacks},_links:{next}};
};
test('verified refund and chargeback lists reconcile against exact parent totals',async()=>{
 const result=await readAdjustments(provider([refund]),payment);
 assert.equal(result.verified,true);assert.equal(result.events.length,2);
 const reversedAt='2026-12-03T10:00:00Z';
 const reversed=await readAdjustments(provider([refund],[{...dispute,reversedAt}]),{...payment,amountChargedBack:null},{review:true});
 assert.equal(reversed.verified,true);assert.equal(reversed.events[1].reversedAt,reversedAt);
});
test('foreign, duplicate, pending, partial pages and missing permissions never confirm an adjustment',async()=>{
 for(const get of [provider([refund,refund]),provider([{...refund,paymentId:'tr_other'}]),provider([{...refund,status:'pending'}]),
 provider([refund],[dispute],{}),async()=>{throw Error('403')},provider([{...refund,amount:amount('3.99')}])]){
  assert.equal((await readAdjustments(get,payment)).verified,false);
 }
});

test('POS credential and device binding fail closed before creating any terminal payment',async()=>{
 const {terminalFor}=await import('./pos-mollie-terminal.js');
 const config=JSON.stringify({venue:{companyId:'company',terminalId:'term_one',profileId:'pfl_shop',enabled:true,key:'live_'+'X'.repeat(30)}});
 assert.equal(terminalFor('venue','other',config),null);
 assert.equal(terminalFor('venue','company',config.replace('live_','test_')),null);
 for(const wrong of [{id:'term_another'},{mode:'test'},{profileId:'pfl_other'},{status:'inactive'}]){
  const terminal=terminalFor('venue','company',config,async(url,options)=>{
   assert.equal(options.method,'GET');
   return Response.json({id:'term_one',mode:'live',profileId:'pfl_shop',status:'active',...wrong});
  });
  assert.equal(await terminal.ready(),false);
 }
});
