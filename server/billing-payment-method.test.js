import {test} from 'node:test';
import assert from 'node:assert/strict';
import {billingPaymentMethod,assertBillingPaymentMethod} from './billing-payment-method.js';
test('existing Mollie checkout stays the default; only PayPal may be forced',()=>{
 assert.equal(billingPaymentMethod(undefined),null);assert.equal(billingPaymentMethod('mollie'),null);assert.equal(billingPaymentMethod('paypal'),'paypal');
 for(const value of [null,'','creditcard',{},['paypal']])assert.throws(()=>billingPaymentMethod(value),{status:400});
});
test('PayPal is checked for the exact gross quote and first-payment support',async()=>{
 let calls=0;
 await assertBillingPaymentMethod('paypal',{billing_type:'monthly',currency:'EUR'},{grossCents:4164},{apiKey:'synthetic',request:async(url,options)=>{
 calls++;const u=new URL(url);assert.equal(u.origin,'https://api.mollie.com');assert.equal(u.searchParams.get('sequenceType'),'first');assert.equal(u.searchParams.get('amount[value]'),'41.64');assert.equal(u.searchParams.get('amount[currency]'),'EUR');assert.equal(options.headers.Authorization,'Bearer synthetic');return {ok:true,json:async()=>({_embedded:{methods:[{id:'paypal'}]}})};
 }});assert.equal(calls,1);
});
test('disabled PayPal and uncertain provider state block before checkout',async()=>{
 for(const data of [{_embedded:{methods:[]}},{_embedded:{methods:[{id:'creditcard'}]}},{}])await assert.rejects(assertBillingPaymentMethod('paypal',{billing_type:'monthly',currency:'EUR'},{grossCents:4164},{request:async()=>({ok:true,json:async()=>data})}),{status:409});
 await assert.rejects(assertBillingPaymentMethod('paypal',{billing_type:'monthly',currency:'EUR'},{grossCents:4164},{request:async()=>({ok:false})}),{status:502});
});
test('default Mollie checkout does not require another provider request',async()=>{
 await assertBillingPaymentMethod(null,{},null,{request:()=>{throw Error('unexpected request')}});
});
