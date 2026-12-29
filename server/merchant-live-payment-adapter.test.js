import test from 'node:test';
import assert from 'node:assert/strict';
import {createMerchantLivePaymentAdapter} from './merchant-live-payment-adapter.js';
const id=n=>'10000000-0000-0000-0000-'+String(n).padStart(12,'0');
function setup(delivery=false){
 const order={id:id(1),companyId:id(2),intentId:id(3),connectionId:id(4),merchantId:'org_fixture',profileId:'pfl_fixture',mode:'live',liveApproved:true,state:'creating',currency:'EUR',amountCents:4990};
 const binding={kind:'mollie-oauth',status:'verified',sellerCompanyId:order.companyId,connectionId:order.connectionId,merchantId:order.merchantId,profileId:order.profileId};
 let onboarding=true,rawMode='live',amount='49.90',org='org_fixture',status='open',multiple=false,next=null,omitCheckout=false;
 const calls=[];
 const raw=()=>({amountRemaining:{currency:'EUR',value:amount},resource:'payment',id:'tr_fixture',mode:rawMode,profileId:order.profileId,sequenceType:'oneoff',status,...(status==='paid'?{paidAt:'2026-12-15T12:00:00Z'}:{}),amount:{currency:'EUR',value:amount},metadata:{bringnessOrderId:order.id,bringnessIntentId:order.intentId,bringnessMerchantCompanyId:order.companyId},_links:omitCheckout?{}:{checkout:{href:'https://checkout.mollie.com/fixture'}}});
 const adapter=createMerchantLivePaymentAdapter({delivery,publicOrigin:'https://bringness.example',loadApprovedOrder:async()=>order,loadConnection:async()=>binding,withAccessToken:async(seller,connection,fn)=>{assert.equal(seller,order.companyId);assert.equal(connection,order.connectionId);return fn('oauth_fixture_only')},fetcher:async(url,opts)=>{
  const u=new URL(url);calls.push({path:u.pathname,query:u.search,method:opts.method,body:opts.body&&JSON.parse(opts.body),key:opts.headers['Idempotency-Key']});
  assert.equal(opts.headers.Authorization,'Bearer oauth_fixture_only');
  if(u.pathname==='/v2/payments/tr_fixture/refunds'){
   if(!opts.body)return Response.json({_embedded:{refunds:[]}});
   return Response.json({...JSON.parse(opts.body),id:'re_fixture',resource:'refund',paymentId:'tr_fixture',status:'queued'});
  }
  if(u.pathname==='/v2/organizations/me')return Response.json({id:org});
  if(u.pathname==='/v2/profiles/pfl_fixture')return Response.json({id:'pfl_fixture',status:'verified'});
  if(u.pathname==='/v2/onboarding/me')return Response.json({resource:'onboarding',canReceivePayments:onboarding});
  if(u.pathname==='/v2/payments'&&opts.method==='GET')return Response.json({_embedded:{payments:[raw(),...(multiple?[{...raw(),id:'tr_other'}]:[])]},_links:{next:next?{href:next}:null}});
  if(u.pathname==='/v2/payments'||u.pathname==='/v2/payments/tr_fixture')return Response.json(raw());
  throw Error('unexpected call');
 }});
 return {adapter,order,binding,calls,change:(values)=>{if('onboarding'in values)onboarding=values.onboarding;if('rawMode'in values)rawMode=values.rawMode;if('amount'in values)amount=values.amount;if('org'in values)org=values.org;if('status'in values)status=values.status;if('multiple'in values)multiple=values.multiple;if('next'in values)next=values.next;if('omitCheckout'in values)omitCheckout=values.omitCheckout}};
}
test('live command uses exclusively the connected merchant and exact amount, no Bringness subscription, fees, or payout claim',async()=>{
 const f=setup();const p=await f.adapter.createPayment(f.order.id);
 const create=f.calls.find(c=>c.method==='POST');
 assert.equal(create.body.testmode,false);assert.equal(create.body.profileId,'pfl_fixture');assert.equal(create.body.amount.value,'49.90');assert.equal(create.body.sequenceType,'oneoff');assert.equal(create.key,'merchant-live:'+f.order.intentId);
 for(const forbidden of ['applicationFee','routing','subscriptionId','customerId'])assert(!(forbidden in create.body));
 assert.equal(p.paidVerified,false);assert.equal(p.payoutVerified,false);
 f.order.providerPaymentId=p.paymentId;f.order.state='open';f.change({status:'paid'});const proof=await f.adapter.readPayment(f.order.id);assert.equal(proof.paidVerified,true);assert.equal(proof.payoutVerified,false);assert.equal(f.calls.at(-1).query,'?testmode=false');
 await assert.rejects(f.adapter.createPayment(f.order.id),/LIVE_CREATION_NOT_RESERVED/);
});
test('uncertain creation is recovered by merchant-scoped reads without another POST',async()=>{
 const f=setup();f.order.state='uncertain';f.change({status:'paid'});
 const proof=await f.adapter.recoverPayment(f.order.id);assert.equal(proof.paidVerified,true);assert.equal(proof.paidAt,'2026-12-15T12:00:00.000Z');
 const list=f.calls.find(c=>c.path==='/v2/payments');assert.equal(list.method,'GET');assert.match(list.query,/profileId=pfl_fixture/);assert.match(list.query,/testmode=false/);
 assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
 f.change({multiple:true});await assert.rejects(f.adapter.recoverPayment(f.order.id),/LIVE_MULTIPLE_PAYMENTS/);
 f.change({multiple:false,next:'https://evil.example/payments?from=tr_next'});await assert.rejects(f.adapter.recoverPayment(f.order.id),/LIVE_RECOVERY_UNCERTAIN/);
});
test('no creation before explicit server approval, provider readiness and matching account',async()=>{
 for(const kind of ['approval','onboarding','organization','connection','uncertain']){
  const f=setup();
  if(kind==='approval')f.order.liveApproved=false;
  if(kind==='onboarding')f.change({onboarding:false});
  if(kind==='organization')f.change({org:'org_other'});
  if(kind==='connection')f.binding.connectionId=id(9);
  if(kind==='uncertain')f.order.state='uncertain';
  await assert.rejects(f.adapter.createPayment(f.order.id));assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
 }
});
test('provider response in test mode or incorrect amount never verifies a live sale',async()=>{
 for(const fault of [{rawMode:'test'},{amount:'49.91'}]){const f=setup();f.change(fault);await assert.rejects(f.adapter.createPayment(f.order.id),/LIVE_PAYMENT_MISMATCH/);}
});
test('delivery refund binds the live merchant, payment and immutable request before creating',async()=>{
 const f=setup(true);
 Object.assign(f.order,{state:'paid',providerPaymentId:'tr_fixture'});
 f.change({status:'paid'});
 const command={provider_id:'tr_fixture',nonce:id(4),cents:1000};
 await assert.rejects(f.adapter.refund(f.order.id,{...command,cents:5000},true));
 await assert.rejects(f.adapter.refund(f.order.id,{...command,provider_id:'tr_other'},true));
 await assert.rejects(f.adapter.refund(f.order.id,command,false));
 assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
 assert.equal((await f.adapter.refund(f.order.id,command,true)).status,'queued');
 const post=f.calls.find(c=>c.method==='POST');
 assert.equal(post.key,'refund-'+command.nonce);
 assert.equal(post.body.amount.value,'10.00');
 assert.equal(post.body.testmode,false);
});

test('delivery test mode explicitly creates sandbox payment, skips live onboarding and reads sandbox only',async()=>{
 const f=setup(true);f.order.mode='test';f.change({onboarding:false,rawMode:'test'});
 const p=await f.adapter.createPayment(f.order.id);
 assert.equal(p.mode,'test');assert.equal(p.status,'open');assert.match(p.checkoutUrl,/checkout.mollie.com/);
 const post=f.calls.find(c=>c.method==='POST');
 assert.equal(post.body.testmode,true);assert.equal(f.calls.some(c=>c.path==='/v2/onboarding/me'),false);
 f.order.providerPaymentId=p.paymentId;f.order.state='open';f.change({status:'paid'});
 assert.equal((await f.adapter.readPayment(f.order.id)).paidVerified,true);
 assert.equal(f.calls.at(-1).query,'?testmode=true');
 f.order.state='paid';await f.adapter.readPayment(f.order.id);
 assert.equal(f.calls.at(-1).query,'?testmode=true');
 assert.equal(f.calls.some(c=>c.path.endsWith('/refunds')),false);
 f.change({rawMode:'live'});await assert.rejects(f.adapter.readPayment(f.order.id),/LIVE_PAYMENT_MISMATCH/);
 const nonDelivery=setup();nonDelivery.order.mode='test';nonDelivery.change({rawMode:'test'});
 await assert.rejects(nonDelivery.adapter.createPayment(nonDelivery.order.id),/LIVE_ORDER_NOT_APPROVED/);
});

test('delivery processing and authorized proofs need no checkout URL in either payment mode',async()=>{
 for(const mode of ['live','test']){
  const f=setup(true);f.order.mode=mode;f.change({rawMode:mode});
  const p=await f.adapter.createPayment(f.order.id);
  f.order.providerPaymentId=p.paymentId;f.order.state='open';
  for(const status of ['pending','authorized']){
   for(const omitCheckout of [false,true]){
    f.change({status,omitCheckout});
    const result=await f.adapter.readPayment(f.order.id);
    assert.equal(result.status,status);assert.equal(result.checkoutUrl,null);assert.equal(result.paidVerified,false);
   }
  }
  f.change({status:'open',omitCheckout:true});
  await assert.rejects(f.adapter.readPayment(f.order.id),/LIVE_CHECKOUT_INVALID/);
 }
});

test('delivery return keeps the original shop category in Mollie test and live modes',async()=>{
 for(const mode of ['test','live']){
  const f=setup(true);
  Object.assign(f.order,{mode,category:'mode',restaurantId:id(6),postcode:'10551',fulfilment:'delivery'});
  f.change({rawMode:mode});
  await f.adapter.createPayment(f.order.id);
  const post=f.calls.find(c=>c.method==='POST'&&c.path==='/v2/payments');
  const redirect=new URL(post.body.redirectUrl);
  assert.equal(redirect.searchParams.get('category'),'mode');
  assert.equal(redirect.searchParams.get('restaurant'),f.order.restaurantId);
  assert.equal(post.body.testmode,mode==='test');
 }
});
