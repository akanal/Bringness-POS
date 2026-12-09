import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {PGlite} from '@electric-sql/pglite';
import {migrateTransactionalMail} from '../transactional-mail.js';
import {migrateOrderNumbers} from '../order-number.js';
import {deliveryOpeningStatus, handlePosDeliveryCatalog, migratePosDeliveryCatalog} from '../pos-delivery-catalog.js';

const db = new PGlite();
await db.exec(`
  CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),restaurant_id uuid,source text,status text,
    created_at timestamptz DEFAULT now(),total_cents int,guest_request_id uuid,qr_service_mode text);
  CREATE TABLE payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,method text,amount_cents integer);
  CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text);
  CREATE TABLE categories(id uuid PRIMARY KEY,restaurant_id uuid,name text,active boolean,sort_order int);
  CREATE TABLE products(id uuid PRIMARY KEY,restaurant_id uuid,category_id uuid,name text,description text,
    price_cents int,tax_rate numeric,active boolean,ai_stock_available boolean,image_url text);
  CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);
  CREATE TABLE sessions(user_id uuid,token_hash text,expires_at timestamptz);
  CREATE TABLE pos_deposit_rules(product_id uuid PRIMARY KEY,amount_cents int,units int);
`);
await migratePosDeliveryCatalog(db);
await migratePosDeliveryCatalog(db);
await migrateTransactionalMail({query:sql=>db.exec(sql)});
const [restaurantId, companyId, ownerId, group, first, second, other] = Array.from({length:7},randomUUID);
await db.query("INSERT INTO restaurants VALUES ($1,$2,'Testbetrieb'),($3,$3,'Anderer Betrieb')",[restaurantId,companyId,other]);
await db.query("INSERT INTO users VALUES ($1,$2,'owner','active',false)",[ownerId,companyId]);
await db.query("INSERT INTO sessions VALUES ($1,'test',now()+interval '1 day')",[ownerId]);
await db.query("INSERT INTO categories VALUES ($1,$2,'Speisen',true,1)",[group,restaurantId]);
await db.query(`INSERT INTO products VALUES
  ($1,$3,$4,'Artikel A',NULL,1234,7,true,true,NULL),
  ($2,$3,$4,'Artikel B',NULL,567,19,true,true,NULL)`,[first,second,restaurantId,group]);

await db.query('INSERT INTO pos_deposit_rules VALUES ($1,25,2)',[first]);

let customerCookie;
let customerCookieHeader;
async function call(url, body, signedIn = true, method = body ? 'PUT' : 'GET', cookie = customerCookie, headers = {}) {
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  req.method = method;
  req.headers = {...(body ? {'content-type':'application/json'} : {}), ...headers};
  if (cookie) req.headers.cookie = cookie;
  let result;
  const response = {setHeader(name,value) { if (name==='Set-Cookie') { customerCookieHeader=value; customerCookie=value.split(';')[0]; } }};
  function json(res,status,data) { result = {status,...data}; return true; }
  await handlePosDeliveryCatalog(req,response,new URL(url,'http://test'),{query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release(){}})},{
    json,
    owner:async () => signedIn ? {id:ownerId,company_id:companyId,sessionHash:'test'} : (json({},401,{}),null)
  });
  return result;
}
const privateUrl = '/api/v1/pos/delivery-catalog?restaurantId='+restaurantId;
const publicUrl = '/api/v1/delivery-catalog?category=essen&restaurantId='+restaurantId+'&postcode=10551&mode=';
const config = {version:0,enabled:true,delivery:true,pickup:true,postcode:'10551',zones:['10551'],category:'essen',
  minutes:25,feeCents:150,minimumCents:1000,groups:{[group]:'pickup'},items:{[first]:'delivery'}};

assert.equal((await call(privateUrl,undefined,false)).status,401);
assert.equal((await call(privateUrl.replace(restaurantId,other))).status,404);
assert.deepEqual((await call(publicUrl+'delivery')).restaurants,[]);
assert.equal((await call(privateUrl)).settings.enabled,false);
const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aAyoAAAAASUVORK5CYII=';
assert.equal((await call(privateUrl,{...config,cover:'https://example.com/image.jpg'})).status,400);
assert.equal((await call(privateUrl,{...config,cover:picture,logo:picture})).version,1);
assert.deepEqual((await call(privateUrl)).settings.cover,picture);
assert.equal((await call(privateUrl,config)).status,409);
await db.query('UPDATE products SET image_url=$2 WHERE id=$1',[first,picture]);
const delivery = (await call(publicUrl+'delivery')).restaurants[0];
assert.equal(delivery.menu[0].image,picture);
assert.deepEqual(delivery.shopProfile,{cover:picture,logo:picture});
assert.equal(delivery.delivery,true);
assert.equal(delivery.pickup,true);
assert.equal(delivery.feeCents,150);
assert.equal(delivery.menu[0].depositCents,50);
assert.deepEqual(delivery.menu.map(item => [item.id,item.cents,item.taxRate]),[[first,1234,7]]);
assert.deepEqual((await call(publicUrl+'pickup')).restaurants[0].menu.map(item => item.id),[second]);
await db.query('UPDATE products SET price_cents=1500 WHERE id=$1',[first]);
assert.equal((await call(publicUrl+'delivery')).restaurants[0].menu[0].cents,1500);
await db.query('UPDATE products SET ai_stock_available=false WHERE id=$1',[second]);
assert.equal((await call(publicUrl+'delivery')).restaurants[0].pickup,false);
const radiusConfig = {...config,version:1,pickup:false,zones:[],
  deliveryArea:{address:'Stromstraße 56, 10551 Berlin',latitude:52.53,longitude:13.34,radiusKm:3}};
assert.equal((await call(privateUrl,radiusConfig)).version,2);
assert.deepEqual((await call(publicUrl+'pickup')).restaurants,[]);
assert.deepEqual((await call(publicUrl+'delivery')).restaurants,[]);
const radiusPreview = (await call(publicUrl+'delivery&addressPreview=1')).restaurants[0];
assert.equal(radiusPreview.requiresDeliveryAddress,true);
const directoryUrl = publicUrl.replace('&restaurantId='+restaurantId,'')+'delivery&addressPreview=1';
const radiusList = (await call(directoryUrl)).restaurants;
assert.equal(radiusList[0].id,restaurantId);
assert.equal(radiusList[0].requiresDeliveryAddress,true);
assert.equal(radiusList[0].menu,null);
assert.deepEqual((await call(directoryUrl.replace('10551','10115'))).restaurants,[]);
assert.equal(radiusPreview.delivery,false);
assert.equal(radiusPreview.pickup,false);
assert.deepEqual(radiusPreview.menu.map(item => item.id),[first]);
const outsideShop = (await call(publicUrl+'delivery&addressPreview=1&latitude=50&longitude=13.34')).restaurants[0];
assert.equal(outsideShop.delivery,false);
assert.equal(outsideShop.deliveryAddressOutsideArea,true);
assert.equal(outsideShop.requiresDeliveryAddress,true);
assert.deepEqual((await call(directoryUrl+'&latitude=50&longitude=13.34')).restaurants,[]);
assert.equal((await call(publicUrl+'delivery&latitude=52.53&longitude=13.34')).restaurants[0].delivery,true);
await db.query("UPDATE sessions SET expires_at=now()-interval '1 second'");
assert.equal((await call(privateUrl,{...config,version:1,enabled:false})).status,409);
const testId = '8acc9c2b-3bfe-4d8d-94c2-c2cc6c8f1da8';
await db.exec(`
  CREATE TABLE order_items(order_id uuid,product_id uuid,product_name_snapshot text,unit_price_cents int,tax_rate_snapshot numeric,quantity int);
  CREATE TABLE pos_deposit_lines(order_id uuid,product_id uuid,label text,unit_cents int,tax_rate numeric,quantity int);
`);
await migrateOrderNumbers({query:sql=>db.exec(sql)});
await db.query("INSERT INTO restaurants VALUES ($1,$2,'Bringness Testbetrieb')",[testId,companyId]);
const testProduct = randomUUID();
await db.query("INSERT INTO products VALUES ($1,$2,NULL,'Getränk',NULL,299,19,true,true,NULL)",[testProduct,testId]);
await db.query("INSERT INTO pos_deposit_rules(product_id,amount_cents,units) VALUES ($1,25,1)",[testProduct]);
await db.query("INSERT INTO pos_delivery_catalog(restaurant_id,settings) VALUES ($1,$2)",[testId,{
  enabled:true,category:'essen',pickup:true,postcode:'10551',items:{[testProduct]:'pickup'}
}]);
const testOrderUrl = '/api/v1/delivery-portal/test-order';
const orderInput = {restaurantId:testId,requestId:randomUUID(),postcode:'10551',mode:'pickup',
  expectedTotalCents:648,items:[{id:testProduct,qty:2}]};
assert.equal((await call(testOrderUrl,orderInput,false,'POST')).status,401);
const customerUrl = '/api/v1/delivery-portal/customer/';
const challenge = await call(customerUrl+'request-code',{email:'customer@example.test'},false,'POST');
assert.equal(challenge.status,202);
assert.match(challenge.challengeId,/^[a-f0-9-]+$/);
const testCode = '011111';
const fixtureHash = createHash('sha256').update(challenge.challengeId+':'+testCode).digest('hex');
await db.query('UPDATE storefront_customer_challenges SET code_hash=$2 WHERE id=$1',[challenge.challengeId,fixtureHash]);
assert.equal((await call(customerUrl+'confirm-code',{challengeId:challenge.challengeId,code:'000000'},false,'POST')).status,401);
assert.equal((await call(customerUrl+'confirm-code',{challengeId:challenge.challengeId,code:testCode,remember:true},false,'POST')).signedIn,true);
assert.match(customerCookieHeader,/Max-Age=2592000; Secure; HttpOnly; SameSite=Strict/);
const {days} = (await db.query('SELECT extract(epoch FROM expires_at-now())/86400 AS days FROM storefront_customer_sessions')).rows[0];
assert.ok(Number(days)>29.99 && Number(days)<=30);
assert.equal((await call(customerUrl+'session',undefined,false)).signedIn,true);
assert.equal((await call(customerUrl+'confirm-code',{challengeId:challenge.challengeId,code:testCode},false,'POST')).status,401);
assert.equal((await call(testOrderUrl,{...orderInput,restaurantId:other},false,'POST')).status,400);
assert.equal((await call(testOrderUrl,{...orderInput,expectedTotalCents:598},true,'POST')).status,409);
const order = await call(testOrderUrl,orderInput,false,'POST');
assert.equal(order.status,201);
assert.equal(order.number,'001');
assert.deepEqual(await call(testOrderUrl,orderInput,false,'POST'),{...order,status:200});
assert.deepEqual((await db.query('SELECT source,status,total_cents FROM orders')).rows,[
  {source:'shop_pickup_test',status:'open',total_cents:648}
]);
assert.equal((await db.query('SELECT * FROM order_items WHERE order_id=$1',[order.orderId])).rows.length,2);
assert.equal((await db.query('SELECT quantity FROM pos_deposit_lines WHERE order_id=$1',[order.orderId])).rows[0].quantity,2);
for (let index = 0; index < 2; index++) {
  assert.equal((await call(testOrderUrl,{...orderInput,requestId:randomUUID()},false,'POST')).status,201);
}
assert.equal((await call(testOrderUrl,{...orderInput,requestId:randomUUID()},false,'POST')).status,429);
assert.equal((await call(testOrderUrl,orderInput,false,'POST')).status,200);
await db.query("UPDATE orders SET created_at=now()-interval '2 minutes'");
await db.query("UPDATE pos_delivery_catalog SET settings=settings || $2::jsonb WHERE restaurant_id=$1",[testId,{
  delivery:true,feeCents:100,minimumCents:500,zones:[],
  deliveryArea:{radiusKm:3,latitude:52.53,longitude:13.34,address:'Stromstraße 56, 10551 Berlin'},
  items:{[testProduct]:'both'}
}]);
const deliveryOrder = {...orderInput,requestId:randomUUID(),mode:'delivery',expectedTotalCents:748};
assert.equal((await call(testOrderUrl,deliveryOrder,false,'POST')).status,409);
assert.equal((await call(testOrderUrl,{...deliveryOrder,deliveryPoint:{latitude:50,longitude:13.34}},false,'POST')).status,409);
const inRange = {...deliveryOrder,deliveryPoint:{latitude:52.53,longitude:13.34}};
const createdDelivery = await call(testOrderUrl,inRange,false,'POST');
assert.equal(createdDelivery.status,201);
assert.deepEqual((await db.query('SELECT status,qr_service_mode,total_cents FROM orders WHERE id=$1',[createdDelivery.orderId])).rows,
  [{status:'open',qr_service_mode:'restaurant',total_cents:748}]);
assert.deepEqual(await call(testOrderUrl,inRange,false,'POST'),{...createdDelivery,status:200});
const profileUrl = customerUrl+'profile';
assert.equal((await call(profileUrl,undefined,false,'GET',null)).status,401);
assert.equal((await call(profileUrl,undefined,false)).details,null);
const primaryAddress = {firstName:'Erika',lastName:'Muster',street:'Musterstraße 1',postcode:'10551',city:'Berlin',phone:'+49 30 123456'};
assert.equal((await call(profileUrl,{...primaryAddress,postcode:'Berlin'},false,'POST')).status,400);
assert.deepEqual((await call(profileUrl,primaryAddress,false,'POST')).details,primaryAddress);
assert.deepEqual((await call(profileUrl,undefined,false)).details,primaryAddress);
const primaryDeliveryCatalog = '/api/v1/delivery-catalog?restaurantId='+testId+'&mode=delivery&postcode=10551&addressPreview=1&useMainAddress=1';
assert.equal((await call(primaryDeliveryCatalog,undefined,false)).restaurants[0].requiresDeliveryAddress,true);
assert.equal((await call(profileUrl,{...primaryAddress,street:'Stromstr. 56'},false,'POST')).status,200);
const verifiedPrimary = (await call(primaryDeliveryCatalog,undefined,false)).restaurants[0];
assert.equal(verifiedPrimary.delivery,true);
assert.deepEqual(verifiedPrimary.mainAddressPoint,{latitude:52.53,longitude:13.34});
assert.equal((await call(primaryDeliveryCatalog,undefined,false,'GET',null)).restaurants[0].mainAddressPoint,undefined);
assert.equal((await call(profileUrl,primaryAddress,false,'POST')).status,200);
assert.equal((await call(customerUrl+'favorite',{id:testId,active:true},false,'POST')).status,200);
for (const label of ['Stromstraße 56, 10551 Berlin','Turmstraße 21, 10559 Berlin']) {
  const saved = await call(customerUrl+'address',{label,postcode:label.match(/\d{5}/)[0],latitude:52.53,longitude:13.34},false,'POST');
  assert.equal(saved.status,200);
}
await db.query("UPDATE pos_delivery_catalog SET settings=settings || $2::jsonb WHERE restaurant_id=$1",[testId,{
  loyalty:{target:2,reward:'Ein Getränk'}
}]);
assert.equal((await call(customerUrl+'stamp-card',{id:testId},false,'POST')).status,200);
await db.query("UPDATE orders SET status='paid' WHERE id=$1",[createdDelivery.orderId]);
const ownProfile = await call(profileUrl,undefined,false);
assert.deepEqual(ownProfile.favorites,[testId]);
assert.equal(ownProfile.addresses.length,2);
assert.equal(ownProfile.orders.length,4);
assert.ok(ownProfile.orders.some(order => order.id===createdDelivery.orderId));
assert.deepEqual(ownProfile.cards.map(card=>[card.joined,card.target,card.reward,card.stamps]),[[true,2,'Ein Getränk',0]]);
const otherToken = 'a'.repeat(64);
await db.query("INSERT INTO storefront_customer_sessions VALUES($1,'different@example.test',now()+interval '1 day')",[
  createHash('sha256').update(otherToken).digest('hex')
]);
const otherCookie = '__Host-bringness-customer='+otherToken;
assert.equal((await call(profileUrl,undefined,false,'GET',otherCookie)).details,null);
const otherProfile = await call(profileUrl,undefined,false,'GET',otherCookie);
assert.deepEqual(otherProfile.orders,[]);
assert.deepEqual(otherProfile.addresses,[]);
assert.deepEqual(otherProfile.favorites,[]);
assert.equal(otherProfile.cards[0].joined,false);
assert.equal((await call(testOrderUrl,inRange,false,'POST',otherCookie)).status,409);
assert.equal((await call(customerUrl+'address',{id:ownProfile.addresses[0].id,remove:true},false,'POST',otherCookie)).status,200);
assert.equal((await call(profileUrl,undefined,false)).addresses.length,2);
const rewardPayload = {id:testId};
const rewardUrl = '/api/v1/pos/delivery-reward';
assert.equal((await call(customerUrl+'reward',rewardPayload,false,'POST')).status,409);
for (let index=0; index<2; index++) {
  const {id} = (await db.query("INSERT INTO orders(restaurant_id,source,status,total_cents) VALUES($1,'web','paid',600) RETURNING id",[testId])).rows[0];
  await db.query("INSERT INTO storefront_customer_orders(order_id,email) VALUES($1,'customer@example.test')",[id]);
}
const issuedReward = await call(customerUrl+'reward',rewardPayload,false,'POST');
assert.match(issuedReward.code,/^[0-9A-F]{20}$/);
assert.deepEqual(await call(customerUrl+'reward',rewardPayload,false,'POST'),issuedReward);
assert.equal((await call(customerUrl+'reward',rewardPayload,false,'POST',otherCookie)).status,409);
assert.equal((await call(rewardUrl,{restaurantId:testId,code:issuedReward.code},true,'POST')).status,409);
await db.query("UPDATE sessions SET expires_at=now()+interval '1 day'");
assert.equal((await call(rewardUrl,{restaurantId:restaurantId,code:issuedReward.code},true,'POST')).status,409);
assert.deepEqual(await call(rewardUrl,{restaurantId:testId,code:issuedReward.code},true,'POST'),
  {status:200,reward:'Ein Getränk',alreadyRedeemed:false});
assert.deepEqual(await call(rewardUrl,{restaurantId:testId,code:issuedReward.code},true,'POST'),
  {status:200,reward:'Ein Getränk',alreadyRedeemed:true});
assert.equal((await call(profileUrl,undefined,false)).cards[0].stamps,0);
assert.equal((await call(customerUrl+'reward',rewardPayload,false,'POST')).status,409);
await db.exec(`
  ALTER TABLE pos_deposit_rules ADD COLUMN label text DEFAULT 'Flasche';
  ALTER TABLE pos_deposit_rules ADD COLUMN tax_rate numeric DEFAULT 19;
  CREATE TABLE companies(id uuid PRIMARY KEY,name text);
  CREATE TABLE company_billing_profiles(company_id uuid,company_name text,street text,postal_code text,city text,vat_id text);
  CREATE SEQUENCE receipt_number_seq;
  CREATE TABLE receipts(order_id uuid PRIMARY KEY,receipt_number text,fiscal_status text,merchant_snapshot jsonb);
  CREATE TABLE center_mollie_credentials(restaurant_id uuid,token_envelope text,organization_id text,profile_id text,verified_at timestamptz);
  CREATE TABLE pos_delivery_merchants(restaurant_id uuid,organization_id text,profile_id text,verified_at timestamptz);
`);
await db.query("INSERT INTO companies VALUES($1,'Testbetrieb')",[companyId]);
await db.query("UPDATE restaurants SET company_id=$1 WHERE id=$2",[companyId,testId]);
await db.query("INSERT INTO center_mollie_credentials VALUES($1,'fixture','org_fixture','pfl_fixture',now())",[testId]);
await db.query("INSERT INTO pos_delivery_merchants VALUES($1,'org_fixture','pfl_fixture',now())",[testId]);
const {createDeliveryCheckout,migrateDeliveryCheckout} = await import('../delivery-checkout.js');
await migrateDeliveryCheckout(db);
const checkoutDb = {query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release(){}})};
const {createCashClosing,migrateCashClosing} = await import('../cash-closing.js');
await db.exec(`CREATE TABLE pos_trade_sales(order_id uuid PRIMARY KEY);
  CREATE TABLE pos_deposit_returns(session_id uuid,credited_order_id uuid,amount_cents integer);`);
await migrateCashClosing({query:sql=>db.exec(sql)});
const cashSessionId = randomUUID();
await db.query('INSERT INTO pos_cash_sessions(id,restaurant_id,opening_cents,opened_by) VALUES($1,$2,5000,$3)',
  [cashSessionId,testId,ownerId]);
const cashClosing = createCashClosing(checkoutDb,async()=>({id:ownerId,company_id:companyId,role:'owner'}));
let paymentRequestId = randomUUID();
let providerStatus = 'open';
let providerOverrides = {};
let loseCheckoutResponse = true;
let providerCredential = 'fixture';
const createKeys = [];
const checkout = createDeliveryCheckout(checkoutDb,{
  idPattern:/^[a-f0-9-]{36}$/i,postcodePattern:/^\d{5}$/,origin:'https://bringness.de',
  liveRestaurantId:testId,deliveryFeeTaxRate:19,mode:'live',
  locateAddress:async ({street})=>[13.34,52.53+(street.endsWith('57') ? 3.01 : 2.99)/111.1949266],
  withToken:async (_db,_restaurant,operation)=>operation(providerCredential,'fixture'),
  fetcher:async (_url,options) => {
    if (options.method==='POST') {
      createKeys.push(options.headers['idempotency-key']);
      if (loseCheckoutResponse) {
        loseCheckoutResponse = false;
        throw Error('simulated lost checkout response');
      }
    }
    return Response.json({
    id:'tr_'+paymentRequestId.replaceAll('-',''),mode:'live',profileId:'pfl_fixture',status:providerStatus,paidAt:new Date().toISOString(),
    amount:{value:'6.48',currency:'EUR'},metadata:{bringnessDeliveryCheckout:paymentRequestId},
    _links:{checkout:{href:'https://checkout.mollie.com/fixture'}},
    ...providerOverrides
    });
  }
});
await db.query("INSERT INTO pos_delivery_catalog(restaurant_id,settings) VALUES($1,$2)",[other,{
  enabled:true,loyalty:{target:5,reward:'Eigene Prämie'}
}]);
assert.equal((await call(customerUrl+'stamp-card',{id:other},false,'POST')).status,200);
let orderToPay = {...orderInput,requestId:paymentRequestId};
async function callCheckout(action,cookie=customerCookie) {
  const start = action==='start';
  const webhook = action==='webhook';
  const req = Readable.from(start ? [Buffer.from(JSON.stringify(orderToPay))] :
    webhook ? [Buffer.from('id=tr_'+paymentRequestId.replaceAll('-',''))] : []);
  req.method = start || webhook ? 'POST' : 'GET';
  req.headers = start ? {'content-type':'application/json',cookie} :
    webhook ? {'content-type':'application/x-www-form-urlencoded'} : {authorization:'Bearer '+paymentRequestId};
  return checkout(req,(status,data)=>({status,data}),action);
}
assert.equal((await callCheckout('start','')).status,401);
orderToPay.expectedTotalCents--;
assert.equal((await callCheckout('start')).status,409);
orderToPay.expectedTotalCents++;
assert.equal((await callCheckout('start')).status,202);
providerCredential = 'rotated';
assert.equal((await callCheckout('start')).status,202);
assert.deepEqual(createKeys,[paymentRequestId]);
providerCredential = 'fixture';
await db.query("UPDATE pos_delivery_checkout_tests SET create_started_at=now()-interval '11 minutes' WHERE id=$1",[paymentRequestId]);
assert.equal((await callCheckout('start')).status,202);
assert.deepEqual(createKeys,[paymentRequestId]);
await db.query("UPDATE pos_delivery_checkout_tests SET create_started_at=now() WHERE id=$1",[paymentRequestId]);
assert.equal((await callCheckout('start')).status,201);
assert.deepEqual(createKeys,[paymentRequestId,paymentRequestId]);
assert.equal((await callCheckout('start',otherCookie)).status,409);
assert.equal((await callCheckout('status')).data.status,'pending');
assert.equal((await call(profileUrl,undefined,false)).cards.find(card=>card.id===testId).stamps,0);
providerStatus = 'paid';
for (const overrides of [
  {profileId:'pfl_other'},
  {amount:{value:'6.49',currency:'EUR'}},
  {amount:{value:'6.48',currency:'USD'}},
  {metadata:{bringnessDeliveryCheckout:randomUUID()}},
  {mode:'test'}
]) {
  providerOverrides = overrides;
  assert.equal((await callCheckout('webhook')).status,503);
  assert.equal((await callCheckout('status')).status,503);
  const {rows:[attempt]} = await db.query(
    'SELECT order_id FROM pos_delivery_checkout_tests WHERE id=$1',[paymentRequestId]);
  assert.equal(attempt.order_id,null);
}
providerOverrides = {};
assert.equal((await callCheckout('webhook')).status,200);
const paid = (await callCheckout('status')).data;
assert.equal(paid.status,'paid');
assert.equal(paid.fulfillmentStatus,'open');
assert.equal((await callCheckout('webhook')).status,200);
assert.deepEqual((await callCheckout('status')).data,paid);
assert.equal((await call(profileUrl,undefined,false)).cards.find(card=>card.id===testId).stamps,1);
assert.equal((await call(profileUrl,undefined,false,'GET',otherCookie)).orders.length,0);
const {rows:[accounting]} = await db.query(`SELECT
  (SELECT count(*)::int FROM receipts WHERE order_id=$1) AS receipts,
  (SELECT count(*)::int FROM payments WHERE order_id=$1 AND method='mollie_delivery') AS payments,
  (SELECT count(*)::int FROM pos_cash_payments cp JOIN payments p ON p.id=cp.payment_id WHERE p.order_id=$1 AND cp.session_id=$2) AS journal`,
  [paid.orderId,cashSessionId]);
assert.deepEqual(accounting,{receipts:1,payments:1,journal:1});
let cashReport;
await cashClosing({method:'GET',url:'/api/v1/cash-sessions?restaurantId='+testId},{
  writeHead(status){assert.equal(status,200);},
  end(body){cashReport=JSON.parse(body).sessions[0];}
});
assert.equal(cashReport.expectedCents,5000);
assert.deepEqual(cashReport.payments,[{method:'mollie_delivery',mode:'retail',amount_cents:648}]);

await db.query("UPDATE pos_delivery_catalog SET settings=settings-'loyalty' WHERE restaurant_id=$1",[testId]);
paymentRequestId = randomUUID();
orderToPay = {...orderInput,requestId:paymentRequestId};
providerStatus = 'open';
assert.equal((await callCheckout('start')).status,201);
providerStatus = 'paid';
assert.equal((await callCheckout('webhook')).status,200);
const paidWithoutStamp = (await callCheckout('status')).data;
assert.equal(paidWithoutStamp.status,'paid');
const profileAfterPause = await call(profileUrl,undefined,false);
assert.ok(profileAfterPause.orders.some(order => order.id===paidWithoutStamp.orderId));
assert.equal(profileAfterPause.cards.find(card=>card.id===testId).stamps,1);
const cardsByShop = new Map((await call(profileUrl,undefined,false)).cards.map(card=>[card.id,card]));
assert.equal(cardsByShop.get(testId).stamps,1);
assert.equal(cardsByShop.get(other).stamps,0);
assert.equal(cardsByShop.get(other).target,5);



for (const status of ['canceled','expired','failed']) {
  paymentRequestId = randomUUID();
  orderToPay = {...orderInput,requestId:paymentRequestId};
  providerStatus = 'open';
  assert.equal((await callCheckout('start')).status,201);
  providerStatus = status;
  assert.equal((await callCheckout('webhook')).status,200);
  assert.deepEqual((await callCheckout('status')).data,{status});
  const {rows:[attempt]} = await db.query(
    'SELECT order_id FROM pos_delivery_checkout_tests WHERE id=$1',[paymentRequestId]);
  assert.equal(attempt.order_id,null);
}

paymentRequestId = randomUUID();
orderToPay = {...deliveryOrder,requestId:paymentRequestId,address:{
  recipient:'Testkunde',street:'Stromstraße 56',city:'Berlin'
}};
providerOverrides = {amount:{value:'7.48',currency:'EUR'}};
providerStatus = 'open';
const insideAddress = orderToPay.address;
orderToPay.address = {...insideAddress,street:'Stromstraße 57'};
assert.equal((await callCheckout('start')).status,409);
orderToPay.address = insideAddress;
await db.query("UPDATE pos_delivery_catalog SET settings=jsonb_set(settings,'{minimumCents}','599') WHERE restaurant_id=$1",[testId]);
assert.equal((await callCheckout('start')).status,409);
await db.query("UPDATE pos_delivery_catalog SET settings=jsonb_set(settings,'{minimumCents}','500') WHERE restaurant_id=$1",[testId]);
await db.query("UPDATE pos_delivery_catalog SET settings=jsonb_set(settings,'{feeCents}','120') WHERE restaurant_id=$1",[testId]);
assert.equal((await callCheckout('start')).status,409);
orderToPay.expectedTotalCents = 768;
providerOverrides = {amount:{value:'7.68',currency:'EUR'}};
assert.equal((await callCheckout('start')).status,201);
providerStatus = 'paid';
assert.equal((await callCheckout('webhook')).status,200);
assert.equal((await callCheckout('webhook')).status,200);
const paidDelivery = (await callCheckout('status')).data;
assert.equal(paidDelivery.status,'paid');
await db.query("UPDATE pos_delivery_catalog SET settings=jsonb_set(settings,'{feeCents}','100') WHERE restaurant_id=$1",[testId]);

const rememberedCookie = customerCookie;
assert.equal((await call(customerUrl+'logout',{},false,'POST')).signedIn,false);
assert.match(customerCookieHeader,/Max-Age=0/);
assert.equal((await call(customerUrl+'session',undefined,false,'GET',rememberedCookie)).signedIn,false);
assert.equal((await call(customerUrl+'session',undefined,false)).signedIn,false);
assert.equal((await call(testOrderUrl,orderInput,false,'POST')).status,401);
const guestHeaders = {origin:'https://bringness.de','sec-fetch-site':'same-origin'};
await db.query("UPDATE orders SET created_at=now()-interval '2 minutes' WHERE source='shop_pickup_test'");
assert.equal((await call(testOrderUrl,orderInput,false,'POST',null,guestHeaders)).status,409);
const guestInput = {...inRange,requestId:randomUUID()};
const guestOrder = await call(testOrderUrl,guestInput,false,'POST',null,guestHeaders);
assert.equal(guestOrder.status,201);
assert.deepEqual(await call(testOrderUrl,guestInput,false,'POST',null,guestHeaders),{...guestOrder,status:200});
assert.equal((await db.query('SELECT count(*)::int AS count FROM storefront_customer_orders WHERE order_id=$1',[guestOrder.orderId])).rows[0].count,0);
console.log('POS delivery catalogue: defaults, tenant, revision, mode rules, live prices and stock passed.');

const {readFileSync} = await import('node:fs');
const {JSDOM} = await import('jsdom');
const kitchen = new JSDOM('<body data-pos-view="kueche"><input id="restaurant"><div id="moduleBody"></div></body>',
  {runScripts:'outside-only'}).window;
kitchen.document.getElementById('restaurant').value = testId;
const appSource = readFileSync(new URL('../../apps/web/public/pos/app.js',import.meta.url),'utf8');
const board = appSource.slice(appSource.indexOf('function isCurrentOrderBoard('),appSource.indexOf('function updateHeaderClock('));
kitchen.eval("const $=id=>document.getElementById(id),esc=s=>String(s??''),euro=n=>String(n);let kitchenBoardSignature='',kitchenSoundEnabled=false;const trackKitchenOrders=()=>{},kitchenActionsInFlight=new Set();"+board);
const {rows:kitchenOrders} = await db.query(`SELECT o.id,o.source,o.status,o.created_at,o.total_cents,
  o.delivery_test_address delivery_address,
  EXISTS (SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.method='mollie_delivery' AND p.amount_cents=o.total_cents) online_paid,
  (SELECT json_agg(json_build_object('name',i.product_name_snapshot,'quantity',i.quantity))
     FROM order_items i WHERE i.order_id=o.id) items
  FROM orders o WHERE o.restaurant_id=$1 AND o.id=ANY($2::uuid[])`,
  [testId,[paid.orderId,paidDelivery.orderId,order.orderId]]);
assert.equal(kitchenOrders.length,3);
for (const state of ['open','preparing']) {
  await kitchen.renderOrderBoard('kueche',testId,{orders:kitchenOrders.map(order=>({...order,status:state}))});
  for (const [id,label,total] of [[paid.orderId,'Abholung',648],[paidDelivery.orderId,'Lieferung',768]]) {
    const ticket = kitchen.document.querySelector(`[data-team-order="${id}"]`);
    assert.equal(ticket.querySelector('[data-payment-status]').textContent,'Bezahlt');
    assert.match(ticket.textContent,new RegExp(label));
    assert.match(ticket.textContent,/2 × Getränk/);
    assert.match(ticket.textContent,/2 × Pfand/);
    assert.equal(ticket.querySelector('.kitchenfoot strong').textContent,String(total));
  }
  assert.equal(kitchen.document.querySelectorAll('[data-payment-status="paid"]').length,2);
}
assert.equal(kitchen.document.querySelectorAll('[data-online-refund]').length,0);
kitchen.document.body.dataset.posView='bestellungen';
await kitchen.renderOrderBoard('bestellungen',testId,{orders:kitchenOrders});
assert.equal(kitchen.document.querySelectorAll('[data-online-refund]').length,2);
const refundButton=kitchen.document.querySelector(`[data-online-refund="${paid.orderId}"]`);
const refundCalls=[];
const refundMessages=[];
const requestId=randomUUID();
let refundState='no_request';
kitchen.alert=message=>refundMessages.push(message);
kitchen.api=async (path,options)=>{
  const url=new URL(path,'https://bringness.de');
  const action=url.pathname.split('/').at(-1);
  const input=JSON.parse(options.body);
  refundCalls.push(action);
  assert.equal(options.method,'POST');
  assert.equal(url.searchParams.get('restaurantId'),testId);
  assert.equal(input.orderId,paid.orderId);
  if(action==='refund-status')return refundState==='refunded'
    ?{state:refundState,creditReceipt:{receiptNumber:'ST-TEST-1'}}
    :{state:refundState,requestId};
  if(action==='refund-request'){
    assert.equal(input.amountCents,648);
    assert.match(input.requestId,/^[a-f0-9-]{36}$/i);
    refundState='reserved';
    return {state:refundState,requestId};
  }
  assert.equal(action,'refund-submit');
  assert.equal(input.requestId,requestId);
  refundState='submission_unconfirmed';
  return {state:refundState};
};
kitchen.confirm=message=>{assert.match(message,/648/);return false;};
await refundButton.onclick();
assert.deepEqual(refundCalls,['refund-status']);
assert.equal(refundButton.disabled,false);
kitchen.confirm=()=>true;
await refundButton.onclick();
assert.deepEqual(refundCalls,['refund-status','refund-status','refund-request','refund-submit']);
assert.match(refundMessages.at(-1),/ungeklärt/);
await refundButton.onclick();
assert.equal(refundCalls.filter(action=>action==='refund-submit').length,1);
refundState='refunded';
await refundButton.onclick();
assert.match(refundMessages.at(-1),/ST-TEST-1/);
assert.equal(refundCalls.filter(action=>action==='refund-request').length,1);
assert.equal(refundCalls.filter(action=>action==='refund-submit').length,1);
console.log('POS refund browser DOM: confirmation, single submission, status recovery and counter receipt passed.');
kitchen.close();
await db.close();

const storefront = path => readFileSync(new URL('../../apps/web/public/bestellen/'+path,import.meta.url),'utf8');
const {window} = new JSDOM(storefront('index.html'),{
  url:'https://bringness.de/bestellen/?mode=delivery&postcode=10551&restaurant='+restaurantId,
  runScripts:'outside-only'
});
window.fetch = async path => {
  assert.match(path,/delivery-catalog/);
  return {ok:true,json:async()=>({restaurants:[{...delivery,pickup:false}]})};
};
window.eval(storefront('preview.js'));
await new Promise(resolve => setTimeout(resolve,0));
const document = window.document;
assert.equal(document.querySelector('#storefrontName').textContent,'Testbetrieb');
assert.equal(document.querySelector('.shop-fulfillment a[data-mode=pickup]').hidden,true);
assert.match(document.querySelector('.shop-product-deposit').textContent,/0,50.*Pfand/);
document.querySelector('.shop-product button[title="Zum Warenkorb hinzufügen"]').click();
assert.match(document.querySelector('#basketTotal').textContent,/14,34/);
assert.match(document.querySelector('#shopBasketSummary').textContent,/Pfand0,50/);
assert.match(document.querySelector('#shopBasketSummary').textContent,/MwSt.*7 %.*0,81/);
document.querySelector('.shop-quantity button:last-child').click();
assert.match(document.querySelector('#basketTotal').textContent,/27,18/);
assert.equal(document.querySelector('#finishDemo').disabled,true);
const viewButtons = [...window.document.querySelectorAll('.shop-view-switch button')];
assert.equal(viewButtons[0].getAttribute('aria-pressed'),'true');
viewButtons[1].click();
assert.equal(window.document.querySelector('#storefrontMenu').dataset.layout,'grid');
viewButtons[0].click();
assert.equal(window.document.querySelector('#storefrontMenu').dataset.layout,'list');
assert.equal(window.document.querySelector('#storefrontCover').getAttribute('src'),picture);
assert.equal(window.document.querySelector('#storefrontLogo').getAttribute('src'),picture);
window.close();

for (const category of ['essen','lebensmittel','kiosk','blumen','mode']) {
  for (const scenario of ['empty','found','offline']) {
    const {window} = new JSDOM(storefront('index.html'),{
      url:'https://bringness.de/bestellen/?mode=delivery&postcode=10115&category='+category,
      runScripts:'outside-only'
    });
    window.fetch = async path => {
      assert.equal(new URL(path,'https://bringness.de').searchParams.get('category'),category);
      if (scenario === 'offline') throw Error('offline');
      return {ok:true,json:async()=>({restaurants:scenario === 'found' ? [delivery] : []})};
    };
    window.eval(storefront('preview.js'));
    await new Promise(resolve => setTimeout(resolve,0));
    const document = window.document;
    for (const id of ['restaurantDiscovery','restaurantControls','restaurantToolbar','restaurantHighlights']) {
      assert.equal(document.getElementById(id).hidden,false,category+' '+scenario+' '+id);
    }
    assert.equal(document.getElementById('restaurantEmptyActions'),null);
    assert.equal(document.querySelectorAll('#restaurants article').length,scenario === 'found' ? 1 : 0);
    if (scenario === 'found') {
      assert.equal(new URL(document.querySelector('.restaurant-shop-link').href).searchParams.get('category'),category);
    }
    window.close();
  }
}

const testShopPage = new JSDOM(storefront('index.html'),{
  url:'https://bringness.de/bestellen/?mode=delivery&postcode=10551&category=essen&demo=1',
  runScripts:'outside-only'
});
testShopPage.window.fetch = async () => ({ok:true,json:async()=>({restaurants:[]})});
testShopPage.window.eval(storefront('preview.js'));
testShopPage.window.eval(storefront('language.js'));
await new Promise(resolve => setTimeout(resolve,0));
const testShopDocument = testShopPage.window.document;
const sampleLink = testShopDocument.querySelector('.restaurant-shop-link');
assert.match(sampleLink.textContent,/Bringness-Testbetrieb/);
assert.equal(sampleLink.querySelectorAll('p').length,0);
assert.equal(new URL(sampleLink.href).searchParams.get('demo'),'1');
const languages = testShopDocument.querySelector('#languageSelect');
for (const code of ['en','tr','ar','pl','ru','uk','fr','es','it','fa','vi']) {
  languages.value = code;
  languages.dispatchEvent(new testShopPage.window.Event('change'));
  assert.doesNotMatch(testShopDocument.querySelector('#restaurantControls').textContent,/Angebote & Vorteile|Ernährung/);
  assert.doesNotMatch(sampleLink.textContent,/Mindestbestellwert/);
}
testShopPage.window.close();

const weeklyHours = ['18:00-02:00','','','','','',''];
assert.equal(deliveryOpeningStatus(weeklyHours,new Date('2026-11-30T17:00:00Z')).isOpen,true);
assert.equal(deliveryOpeningStatus(weeklyHours,new Date('2026-12-01T00:30:00Z')).isOpen,true);
assert.equal(deliveryOpeningStatus(weeklyHours,new Date('2026-12-01T01:00:00Z')).isOpen,false);
assert.equal(deliveryOpeningStatus(null),null);

const aliasUrl = 'https://bringness.de/bestellen/?mode=delivery&postcode=10551&category=essen&restaurant=Bringness-Testbetrieb&demo=1';
const aliasPage = new JSDOM(storefront('index.html'),{url:aliasUrl,runScripts:'outside-only'});
const catalogRequests = [];
aliasPage.window.fetch = async path => {
  if (path === customerUrl+'profile') return {ok:false,status:401,json:async()=>({})};
  const requestedId = new URL(path,aliasUrl).searchParams.get('restaurantId');
  catalogRequests.push(requestedId);
  return {ok:true,json:async()=>({restaurants:[{...delivery,name:'Bringness Testbetrieb'}]})};
};
aliasPage.window.eval(storefront('preview.js'));
await new Promise(resolve => setTimeout(resolve,0));
assert.deepEqual(catalogRequests,[null,restaurantId]);
assert.match(aliasPage.window.document.querySelector('#storefrontMenu').textContent,/Artikel A/);
aliasPage.window.close();

const directoryPage = new JSDOM(storefront('index.html'),{
  url:'https://bringness.de/bestellen/?mode=pickup&postcode=10551',
  runScripts:'outside-only'
});
directoryPage.window.fetch = async path => {
  const params = new URL(path,directoryPage.window.location.href).searchParams;
  if (params.get('mode') === 'pickup') return {ok:true,json:async()=>({restaurants:[]})};
  assert.equal(params.get('addressPreview'),'1');
  return {ok:true,json:async()=>({restaurants:radiusList})};
};
directoryPage.window.eval(storefront('preview.js'));
await new Promise(resolve => setTimeout(resolve,0));
const directoryDocument = directoryPage.window.document;
assert.equal(directoryDocument.getElementById('shopHeaderLogin').hidden,false);
assert.equal(directoryDocument.getElementById('orderingMenu').hidden,true);
assert.equal(directoryDocument.getElementById('restaurantArrows').hidden,false);
assert.equal(new URL(directoryDocument.querySelector('.restaurant-shop-link').href).searchParams.get('mode'),'delivery');
directoryPage.window.close();

const deliveryOnlyPage = new JSDOM(storefront('index.html'),{
  url:'https://bringness.de/bestellen/?mode=pickup&postcode=10551&restaurant='+restaurantId,
  runScripts:'outside-only'
});
const deliveryOnlyWindow = deliveryOnlyPage.window;
deliveryOnlyWindow.fetch = async path => {
  const params = new URL(path,deliveryOnlyWindow.location.href).searchParams;
  if (params.get('mode') === 'pickup') return {ok:true,json:async()=>({restaurants:[]})};
  assert.equal(params.get('addressPreview'),'1');
  return {ok:true,json:async()=>({restaurants:[radiusPreview]})};
};
deliveryOnlyWindow.eval(storefront('preview.js'));
await new Promise(resolve => setTimeout(resolve,0));
const deliveryOnlyDocument = deliveryOnlyWindow.document;
assert.equal(new URL(deliveryOnlyWindow.location.href).searchParams.get('mode'),'delivery');
assert.equal(deliveryOnlyDocument.getElementById('headerPickup').hidden,true);
assert.equal(deliveryOnlyDocument.getElementById('headerDelivery').hidden,false);
assert.match(deliveryOnlyDocument.getElementById('storefrontCategories').textContent,/Speisen/);
assert.match(deliveryOnlyDocument.getElementById('storefrontMenu').textContent,/Artikel A/);
const renderedPhoto = deliveryOnlyDocument.querySelector('.shop-product img');
assert.equal(renderedPhoto.getAttribute('src'),picture);
renderedPhoto.dispatchEvent(new deliveryOnlyWindow.Event('error'));
assert.equal(deliveryOnlyDocument.querySelector('.shop-product.has-image'),null);
assert.equal(deliveryOnlyDocument.getElementById('shopDeliveryAddressPrompt'),null);
assert.equal(deliveryOnlyDocument.getElementById('locationSummary').hidden,true);
assert.equal(deliveryOnlyDocument.getElementById('shopHeaderLogin').hidden,false);
assert.equal(deliveryOnlyDocument.getElementById('orderingMenu').hidden,true);
const addBeforeAddress = deliveryOnlyDocument.querySelector('.shop-product button[title="Zum Warenkorb hinzufügen"]');
assert.equal(addBeforeAddress.disabled,false);
addBeforeAddress.click();
assert.match(deliveryOnlyDocument.getElementById('basketTotal').textContent,/Gesamt/);
const finishWithoutAddress = deliveryOnlyDocument.getElementById('finishDemo');
assert.equal(finishWithoutAddress.disabled,true);
assert.equal(finishWithoutAddress.textContent,'Lieferadresse auswählen');
assert.equal(deliveryOnlyDocument.getElementById('basketAddressLoginNotice').hidden,false);
assert.equal(deliveryOnlyDocument.getElementById('locationEditor').open,false);
finishWithoutAddress.click();
assert.equal(deliveryOnlyDocument.getElementById('locationEditor').open,false);
deliveryOnlyWindow.setCustomerSignedIn(true);
assert.equal(finishWithoutAddress.disabled,false);
assert.equal(deliveryOnlyDocument.getElementById('basketAddressLoginNotice').hidden,true);
finishWithoutAddress.click();
await new Promise(resolve => setTimeout(resolve,0));
assert.equal(deliveryOnlyDocument.getElementById('locationEditor').open,false);
assert.equal(finishWithoutAddress.hidden,true);
deliveryOnlyWindow.eval(storefront('address-search.js'));
const deliveryAddressForm = deliveryOnlyDocument.getElementById('search');
assert.ok(deliveryAddressForm.closest('.shop-basket-checkout'));
const onlyPostcode = new deliveryOnlyWindow.Event('submit',{cancelable:true,bubbles:true});
assert.equal(deliveryAddressForm.dispatchEvent(onlyPostcode),false);
assert.match(deliveryOnlyDocument.getElementById('addressMessage').textContent,/Straße, Hausnummer und PLZ/);
deliveryOnlyWindow.close();

const closedPage = new JSDOM(storefront('index.html'),{
  url:'https://bringness.de/bestellen/?mode=delivery&postcode=10115&category=essen',
  runScripts:'outside-only'
});
closedPage.window.fetch = async () => ({ok:true,json:async()=>({restaurants:[{...delivery,openingStatus:{isOpen:false}}]})});
closedPage.window.eval(storefront('preview.js'));
await new Promise(resolve => setTimeout(resolve,0));
assert.equal(closedPage.window.document.querySelector('.restaurant-closed-badge').textContent,'Geschlossen');
assert.equal(closedPage.window.document.querySelector('.restaurant-shop-link'),null);
closedPage.window.close();

const settingsPage = new JSDOM('<select id="restaurant"><option value="test">Test</option></select><div id="settings"></div>',{
  url:'https://bringness.de/pos/',runScripts:'outside-only'
});
const settingsWindow = settingsPage.window;
settingsWindow.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
settingsWindow.localStorage.setItem('bringness-pos-token','test');
let access = false;
let saves = 0;
let openedPhoto;
settingsWindow.bnProductPhotos = {open:id => { openedPhoto = id; }};
settingsWindow.ensurePersonnelAccess = async () => access;
settingsWindow.fetch = async (url,options) => {
  if (options.method === 'PUT') {
    saves++;
    assert.equal(JSON.parse(options.body).minutes,45);
    return {ok:true,json:async () => ({version:2})};
  }
  return {ok:true,json:async () => ({settings:{...config,groups:{},items:{}},version:1,items:[{id:first,name:"Artikel A"}],groups:[]})};
};
settingsWindow.eval(readFileSync(new URL('../../apps/web/public/pos/delivery-catalog.js',import.meta.url),'utf8'));
const settingsRoot = settingsWindow.document.querySelector('#settings');
settingsWindow.bnRenderPosDeliveryCatalog(settingsRoot);
settingsRoot.querySelector('button').click();
await new Promise(resolve => setTimeout(resolve,0));
const settingsForm = settingsWindow.document.querySelector('.pos-delivery-dialog form');
settingsForm.querySelector('button[aria-label="Foto bearbeiten: Artikel A"]').click();
assert.equal(openedPhoto,first);
const saveStatus = settingsForm.querySelector('.pos-delivery-footer [role=status]');
settingsForm.elements.minutes.value = '45';
settingsForm.requestSubmit();
await new Promise(resolve => setTimeout(resolve,0));
assert.equal(saves,0);
assert.match(saveStatus.textContent,/PIN/);
assert.equal(settingsForm.elements.minutes.value,'45');
access = true;
settingsForm.requestSubmit();
await new Promise(resolve => setTimeout(resolve,0));
assert.equal(saves,1);
assert.match(saveStatus.textContent,/gespeichert/);
settingsWindow.close();

const pickupShop = {...delivery,name:'Bringness Testbetrieb',delivery:false,pickup:true};
const pickupCatalog = async path => {
  const pickup = new URL(path,aliasUrl).searchParams.get('mode') === 'pickup';
  return {ok:true,json:async()=>({restaurants:pickup ? [pickupShop] : []})};
};
for (const url of [aliasUrl, aliasUrl.replace('Bringness-Testbetrieb',restaurantId)]) {
  const unavailableMode = new JSDOM(storefront('index.html'),{url,runScripts:'outside-only'});
  unavailableMode.window.fetch = pickupCatalog;
  let target;
  unavailableMode.window.testLocation = {
    search:new URL(url).search, hash:'', replace:path => { target = new URL(path,url); }
  };
  unavailableMode.window.eval('(location => {' + storefront('preview.js') + '\n})(testLocation)');
  await new Promise(resolve => setTimeout(resolve,0));
  target ??= new URL(unavailableMode.window.location.href);
  assert.equal(target.searchParams.get('restaurant'),restaurantId);
  assert.equal(target.searchParams.get('postcode'),new URL(url).searchParams.get('postcode'));
  assert.equal(target.searchParams.get('mode'),'pickup');
  assert.equal(target.searchParams.has('demo'),url !== aliasUrl);
  unavailableMode.window.close();

  const pickupPage = new JSDOM(storefront('index.html'),{url:target.href,runScripts:'outside-only'});
  pickupPage.window.fetch = pickupCatalog;
  pickupPage.window.eval(storefront('preview.js'));
  await new Promise(resolve => setTimeout(resolve,0));
  const pickupDocument = pickupPage.window.document;
  assert.match(pickupDocument.querySelector('#storefrontMenu').textContent,/Artikel A/);
  assert.equal(pickupDocument.querySelector('#storefrontBack'),null);
  assert.deepEqual([...pickupDocument.querySelectorAll('.shop-fulfillment a:not([hidden])')]
    .map(link => link.dataset.mode),['pickup']);
  pickupPage.window.close();
}

const {window: testPickupWindow} = new JSDOM(storefront('index.html'),{
  url:'https://bringness.de/bestellen/?mode=pickup&postcode=10551&restaurant='+testId,
  runScripts:'outside-only'
});
let sentOrder;
testPickupWindow.fetch = async (path,options) => {
  if (path === customerUrl+'session') return {ok:true,json:async()=>({signedIn:false})};
  if (path === testOrderUrl) {
    assert.equal(options.headers.authorization,undefined);
    sentOrder = JSON.parse(options.body);
    return {ok:true,json:async()=>order};
  }
  assert.match(path,/delivery-catalog/);
  return {ok:true,json:async()=>({restaurants:[{...pickupShop,id:testId}]})};
};
testPickupWindow.eval(storefront('preview.js'));
await new Promise(resolve=>setTimeout(resolve,0));
const testPickupDocument = testPickupWindow.document;
testPickupDocument.querySelector('.shop-product button[title="Zum Warenkorb hinzufügen"]').click();
assert.equal(testPickupDocument.querySelector('#shopMobileBasket').hidden,false);
assert.equal(testPickupDocument.querySelector('.shop-basket-content #basketItems').children.length,1);
assert.equal(testPickupDocument.querySelector('.shop-basket-checkout #finishDemo').disabled,false);
const loginDialog = testPickupDocument.getElementById('customerLogin');
loginDialog.showModal = () => { loginDialog.open = true; };
loginDialog.close = () => { loginDialog.open = false; };
testPickupDocument.querySelector('#finishDemo').click();
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(loginDialog.open,false);
assert.equal(sentOrder.restaurantId,testId);
assert.equal(sentOrder.mode,'pickup');
assert.equal(testPickupDocument.querySelector('#testTracking').hidden,false);
assert.equal(testPickupDocument.querySelector('#orderTrackingHeading').textContent,'Danke für Ihre Bestellung!');
assert.equal(testPickupDocument.querySelector('#orderTrackingNumber').textContent,'Ihre Bestellnummer: 001');
assert.equal(testPickupDocument.querySelector('#pickupConfirmationDetails').hidden,false);
assert.equal(testPickupDocument.activeElement.id,'orderTrackingHeading');
assert.match(testPickupDocument.querySelector('#pickupConfirmationTotal').textContent,/12,84/);
testPickupDocument.querySelector('#pickupConfirmationClose').click();
assert.equal(testPickupDocument.querySelector('#testTracking').hidden,true);
assert.equal(testPickupDocument.body.classList.contains('pickup-order-confirmed'),false);
assert.equal(testPickupDocument.activeElement.id,'shopProductQuery');
testPickupWindow.close();

const {window:testDeliveryWindow} = new JSDOM(storefront('index.html'),{
  url:'https://bringness.de/bestellen/?mode=delivery&postcode=10551&restaurant='+testId,
  runScripts:'outside-only'
});
testDeliveryWindow.sessionStorage.setItem('bringness-delivery-point',JSON.stringify({postcode:'10551',...inRange.deliveryPoint}));
let sentDelivery;
testDeliveryWindow.fetch = async (path,options) => {
  if (path === customerUrl+'session') return {ok:true,json:async()=>({signedIn:true})};
  if (path === customerUrl+'profile') return {ok:true,json:async()=>({
    favorites:[],addresses:[],cards:[],orders:sentDelivery ? [{
      id:createdDelivery.orderId,number:createdDelivery.number,shop:'Bringness Testbetrieb',mode:'delivery',totalCents:748
    }] : []
  })};
  if (path === testOrderUrl) {
    sentDelivery = JSON.parse(options.body);
    return {ok:true,json:async()=>createdDelivery};
  }
  return {ok:true,json:async()=>({restaurants:[{...delivery,id:testId}]})};
};
testDeliveryWindow.eval(storefront('preview.js'));
await new Promise(resolve=>setTimeout(resolve,0));
const testDeliveryDocument = testDeliveryWindow.document;
testDeliveryDocument.querySelector('.shop-product button[title="Zum Warenkorb hinzufügen"]').click();
const finishDelivery = testDeliveryDocument.getElementById('finishDemo');
assert.equal(finishDelivery.disabled,false);
finishDelivery.click();
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(sentDelivery.mode,'delivery');
assert.deepEqual(sentDelivery.deliveryPoint,inRange.deliveryPoint);
assert.match(testDeliveryDocument.getElementById('orderTrackingNumber').textContent,/Bestellnummer/);
assert.match(testDeliveryDocument.getElementById('testTracking').textContent,/Test-Lieferbestellung/);
const historyDialog = testDeliveryDocument.getElementById('orderHistory');
historyDialog.showModal = () => { historyDialog.open = true; };
historyDialog.close = () => { historyDialog.open = false; };
testDeliveryDocument.getElementById('confirmationHistory').click();
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(historyDialog.open,true);
assert.match(historyDialog.textContent,/Bestellung.*Lieferung/);
assert.equal(testDeliveryWindow.sessionStorage.getItem('bringness-order-history'),null);
testDeliveryDocument.querySelector('#orderHistoryList button').click();
assert.equal(historyDialog.open,false);
assert.match(testDeliveryDocument.getElementById('orderTrackingHeading').textContent,/Danke/);
testDeliveryWindow.close();

for (const status of ['open','failed','paid']) {
  const {window} = new JSDOM(storefront('index.html'),{
    url:'https://bringness.de/bestellen/#onlinezahlung='+restaurantId,
    runScripts:'outside-only'
  });
  window.fetch = async path => {
    assert.equal(path,'/api/v1/delivery-portal/payment-status');
    return {ok:true,json:async()=>({status,orderId:first,orderNumber:'B-42',fulfillmentStatus:'delivered'})};
  };
  window.eval(storefront('preview.js'));
  await new Promise(resolve=>setTimeout(resolve,0));
  const document = window.document;
  assert.equal(document.getElementById('orderTrackingNumber').hidden,status !== 'paid');
  assert.equal(document.getElementById('orderTrackingHeading').textContent,
    {open:'Zahlung wird geprüft',failed:'Zahlung nicht bestätigt',paid:'Danke für deine Bestellung!'}[status]);
  if (status === 'paid') {
    assert.match(document.getElementById('orderTrackingNumber').textContent,/B-42/);
    assert.match(document.getElementById('testTrackingStatus').textContent,/Zugestellt/);
  }
  window.close();
}
