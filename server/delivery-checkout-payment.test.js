import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeliveryCheckoutPayment} from './delivery-checkout-payment.js';
const attempt={id:'10000000-0000-4000-8000-000000000001',restaurantId:'10000000-0000-4000-8000-000000000002',sellerCompanyId:'10000000-0000-4000-8000-000000000003',connectionId:'10000000-0000-4000-8000-000000000004',totalCents:748,mode:'live'};
const binding={kind:'mollie-oauth',status:'verified',sellerCompanyId:attempt.sellerCompanyId,connectionId:attempt.connectionId,profileId:'pfl_abc',merchantId:'org_abc'};
const proof={resource:'payment',id:'tr_abc',mode:'live',profileId:binding.profileId,metadata:{deliveryCheckoutId:attempt.id,restaurantId:attempt.restaurantId},amount:{currency:'EUR',value:'7.48'},status:'open',_links:{checkout:{href:'https://checkout.mollie.com/example'}}};
function setup({live=true,payment=proof,merchant=binding,org='org_abc'}={}){
 const calls=[];const api=createDeliveryCheckoutPayment({publicOrigin:'https://bringness.de',liveRestaurantIds:live?[attempt.restaurantId]:[],loadConnection:async()=>merchant,withAccessToken:async(_seller,_id,fn)=>fn('fixture'),fetcher:async(url,opts)=>{calls.push({url,opts});return Response.json(url.endsWith('/organizations/me')?{id:org}:payment);}});
 return {api,calls};
}
test('merchant-owned checkout uses exact server amount, live mode and stable idempotency key',async()=>{const {api,calls}=setup();assert.equal((await api.create(attempt)).paymentId,'tr_abc');const req=calls[1].opts;const b=JSON.parse(req.body);assert.equal(b.amount.value,'7.48');assert.equal(b.testmode,false);assert.equal(b.profileId,'pfl_abc');assert.equal(req.headers['Idempotency-Key'],'delivery-'+attempt.id);assert.equal(req.redirect,'error');});
test('no payment request without explicit restaurant rollout or verified merchant',async()=>{for(const options of [{live:false},{merchant:{...binding,status:'pending'}},{org:'org_wrong'}]){const {api,calls}=setup(options);await assert.rejects(api.create(attempt));assert.equal(calls.filter(x=>x.opts.method==='POST').length,0);}});
test('payment evidence rejects mismatched amount, provider mode, profile, metadata and unsafe URL',async()=>{for(const patch of [{amount:{currency:'EUR',value:'7.49'}},{mode:'test'},{profileId:'pfl_wrong'},{metadata:{}},{_links:{checkout:{href:'https://evil.example'}}}]){const {api}=setup({payment:{...proof,...patch}});await assert.rejects(api.create(attempt));}});
test('payment status is independently verified even after rollout closed',async()=>{const {api,calls}=setup({live:false,payment:{...proof,status:'paid'}});assert.equal((await api.status(attempt,'tr_abc')).status,'paid');assert.match(calls[1].url,/testmode=false/);});
