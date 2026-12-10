import test from 'node:test';
import assert from 'node:assert/strict';
import {buildShift4Checkout,verifyShift4PaidSession,createShift4SessionReader} from './shop-shift4-checkout.js';
const expected={sessionId:'chse_abc',merchantId:'merchant-1',orderReference:'order-1',amountCents:1299};
const session={id:'chse_abc',vendorReference:'order-1',action:'payment',capture:true,status:'paid',
  lineItems:[{quantity:1,product:{currencyCode:'EUR',amount:{total:12.99}}}],
  lastTransaction:{merchant:{mid:'merchant-1'},amount:{total:12.99},transaction:{invoice:'inv1',responseCode:'A',saleFlag:'S'}}};
test('builds a fixed EUR checkout, rejects foreign callbacks',()=>{
 const options={orderReference:'order-1',amountCents:1299,redirectUrl:'https://bringness.de/return',webhookUrl:'https://bringness.de/webhook'};
 assert.equal(buildShift4Checkout(options).checkoutSession.lineItems[0].product.amount.total,12.99);
 assert.throws(()=>buildShift4Checkout({...options,redirectUrl:'https://other.example/return'}),/CALLBACK_INVALID/);
});
test('validates captured payment against trusted order and merchant',()=>{
 assert.equal(verifyShift4PaidSession(session,expected).invoice,'inv1');
 for(const patch of [{status:'active'},{capture:false},{vendorReference:'other'},{id:'chse_other'}])
   assert.throws(()=>verifyShift4PaidSession({...session,...patch},expected),/SHIFT4_/);
 for(const patch of [{merchantId:'other'},{amountCents:1300}])
   assert.throws(()=>verifyShift4PaidSession(session,{...expected,...patch}),/SHIFT4_/);
});
test('reads only fixed provider endpoint and does not return card data or token',async()=>{
 const reader=createShift4SessionReader({accessToken:'test-token',mode:'test',fetchImpl:async(url,opts)=>{
  assert.equal(url,'https://api.shift4test.com/api/rest/v1/checkoutsessions/retrieve');
  assert.equal(opts.method,'GET'); assert.equal(opts.redirect,'error');
  return {ok:true,json:async()=>({result:[{checkoutSession:session}]})};
 }});
 assert.deepEqual(await reader(expected),{provider:'shift4',sessionId:'chse_abc',orderReference:'order-1',merchantId:'merchant-1',amountCents:1299,currency:'EUR',invoice:'inv1'});
});
