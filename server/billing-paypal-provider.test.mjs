import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paypalBillingConfiguration,validatePaypalSubscriptionPlan,paypalSubscriptionMatches,paypalTransactionMatches,createPaypalBillingProvider} from './billing-paypal-provider.mjs';
const expected={planId:'P-123456789',subscriptionId:'I-123456789',checkoutId:'checkout-123',amountCents:4164};
const plan={id:expected.planId,status:'ACTIVE',billing_cycles:[{tenure_type:'REGULAR',sequence:1,total_cycles:0,frequency:{interval_unit:'MONTH',interval_count:1},pricing_scheme:{fixed_price:{currency_code:'EUR',value:'41.64'}}}],payment_preferences:{auto_bill_outstanding:false}};
test('requires explicit environment and complete app configuration',()=>{
 assert.equal(paypalBillingConfiguration({}),null);
 assert.equal(paypalBillingConfiguration({BILLING_PAYPAL_MODE:'production'}),null);
 const config=paypalBillingConfiguration({BILLING_PAYPAL_MODE:'sandbox',BILLING_PAYPAL_CLIENT_ID:'example',BILLING_PAYPAL_CLIENT_SECRET:'fixture',BILLING_PAYPAL_WEBHOOK_ID:'fixture'});
 assert.equal(config.origin,'https://api-m.sandbox.paypal.com');
 assert.throws(()=>createPaypalBillingProvider({...config,origin:'https://example.com'}));
});
test('validates gross amount and full monthly schedule, rejects trials and extra taxes',()=>{
 assert.equal(validatePaypalSubscriptionPlan(plan,expected),true);
 for(const change of [p=>p.billing_cycles[0].frequency.interval_count=2,p=>p.billing_cycles[0].pricing_scheme.fixed_price.value='34.99',p=>p.billing_cycles.push({...p.billing_cycles[0],tenure_type:'TRIAL'}),p=>p.taxes={percentage:'19'},p=>p.payment_preferences.auto_bill_outstanding=true,p=>p.payment_preferences.setup_fee={currency_code:'EUR',value:'1.00'}]){
  const copy=structuredClone(plan);change(copy);assert.equal(validatePaypalSubscriptionPlan(copy,expected),false);
 }
});
test('subscription identity is bound to stored checkout and never alone proves payment',()=>{
 const sub={id:expected.subscriptionId,plan_id:expected.planId,custom_id:expected.checkoutId,quantity:'1',status:'ACTIVE'};
 assert.equal(paypalSubscriptionMatches(sub,expected),true);
 for(const key of ['id','plan_id','custom_id','quantity','status'])assert.equal(paypalSubscriptionMatches({...sub,[key]:'wrong'},expected),false);
 assert.equal(paypalSubscriptionMatches({...sub,plan_overridden:true},expected),false);
 assert.equal(paypalTransactionMatches(sub,expected),false);
});
test('paid transaction requires completed exact EUR gross payment and valid time',()=>{
 const tx={id:'123456789ABC',status:'COMPLETED',time:'2026-12-02T18:00:00Z',amount_with_breakdown:{gross_amount:{currency_code:'EUR',value:'41.64'}}};
 assert.equal(paypalTransactionMatches(tx,expected),true);
 for(const status of ['PENDING','REFUNDED','DENIED'])assert.equal(paypalTransactionMatches({...tx,status},expected),false);
 assert.equal(paypalTransactionMatches({...tx,time:'invalid'},expected),false);
 assert.equal(paypalTransactionMatches({...tx,amount_with_breakdown:{gross_amount:{currency_code:'USD',value:'41.64'}}},expected),false);
});
test('checkout rejects unsafe return URL before credentials or external requests',async()=>{
 let calls=0;const api=createPaypalBillingProvider({mode:'sandbox',origin:'https://api-m.sandbox.paypal.com'},()=>{calls++;throw Error('unexpected');});
 for(const url of ['http://bringness.de/','https://bringness.de.attacker.invalid/','https://bringness.de@attacker.invalid/','https://bringness.de:444/'])await assert.rejects(api.createSubscription(expected,url,'https://bringness.de/'));
 assert.equal(calls,0);
});
test('sandbox checkout uses exact request ID and validates the approval host',async()=>{
 const requests=[];let malicious=false;
 const api=createPaypalBillingProvider({mode:'sandbox',origin:'https://api-m.sandbox.paypal.com',clientId:'fixture',secret:'fixture'},async(url,options)=>{
  requests.push({url,options});
  let data=url.endsWith('/token')?{access_token:'fixture-token',token_type:'Bearer'}:url.includes('/plans/')?plan:{id:expected.subscriptionId,plan_id:expected.planId,custom_id:expected.checkoutId,status:'APPROVAL_PENDING',links:[{rel:'approve',href:malicious?'https://attacker.invalid/':'https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=fixture'}]};
  return {ok:true,status:200,json:async()=>data};
 });
 assert.equal((await api.createSubscription(expected,'https://bringness-pos.de/pos/','https://bringness-pos.de/pos/')).mode,'sandbox');
 const request=requests.find(r=>r.url.endsWith('/subscriptions'));
 assert.equal(request.options.headers['PayPal-Request-Id'],expected.checkoutId);
 assert.equal(JSON.parse(request.options.body).custom_id,expected.checkoutId);
 malicious=true;await assert.rejects(api.createSubscription(expected,'https://bringness-pos.de/pos/','https://bringness-pos.de/pos/'),/APPROVAL_INVALID/);
});
test('webhook missing transmission proof fails without an external call',async()=>{
 const api=createPaypalBillingProvider({mode:'sandbox',origin:'https://api-m.sandbox.paypal.com'},()=>{throw Error('unexpected request');});
 assert.equal(await api.verifyWebhook({}, {id:'fixture'}),false);
});
