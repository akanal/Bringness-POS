import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {PGlite} from '@electric-sql/pglite';
import {migrateTransactionalMail} from '../transactional-mail.js';
import {migrateOrderNumbers} from '../order-number.js';
import {deliveryOpeningStatus, handlePosDeliveryCatalog, migratePosDeliveryCatalog} from '../pos-delivery-catalog.js';

const db = new PGlite();
await db.exec(`
  CREATE TABLE allergen_catalog(code text PRIMARY KEY,name_de text);
  CREATE TABLE additive_catalog(code text PRIMARY KEY,name_de text);
  CREATE TABLE product_allergens(product_id uuid,code text);
  CREATE TABLE product_additives(product_id uuid,code text);
  INSERT INTO allergen_catalog VALUES ('milk','Milch');
`);

await db.exec(`
  CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),restaurant_id uuid,source text,status text,
    created_at timestamptz DEFAULT now(),total_cents int,guest_request_id uuid,qr_service_mode text);
  CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text);
  CREATE TABLE company_billing_profiles(company_id uuid PRIMARY KEY,company_name text,street text,postal_code text,city text,country text,vat_id text,document_details jsonb);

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
assert.equal((await call(privateUrl,{...config,cover:picture,logo:picture})).status,422);
await db.query("INSERT INTO company_billing_profiles VALUES ($1,'Test Firma','Testweg 5','10551','Berlin','Deutschland','DE123456789',$2),($3,'Fremdfirma','Fremdweg 3','12345','Berlin','Deutschland','DE987654321','{}')",[companyId,{email:'test-shop@example.test',phone:'030 1234567',iban:'private-bank',taxNumber:'private-tax'},other]);
assert.equal((await call(privateUrl,{...config,cover:picture,logo:picture})).status,422);
const supplement={operatorName:'Test Inhaber',legalForm:'Einzelunternehmen'};
assert.equal((await call(privateUrl,{...config,cover:picture,logo:picture,imprintSupplement:supplement})).version,1);
assert.deepEqual((await call(privateUrl)).settings.cover,picture);
assert.equal((await call(privateUrl,config)).status,409);
await db.query('UPDATE products SET image_url=$2 WHERE id=$1',[first,picture]);
await db.query("INSERT INTO product_allergens VALUES ($1,'milk')",[first]);
const delivery = (await call(publicUrl+'delivery')).restaurants[0];
const ownImprint=(await call(publicUrl+'delivery')).restaurants[0].imprint;
assert.equal(ownImprint.details.businessName,'Test Firma');
assert.equal(ownImprint.details.email,'test-shop@example.test');
assert.equal(ownImprint.coreComplete,true);
assert(!JSON.stringify(ownImprint).includes('private-'));
assert(!JSON.stringify(ownImprint).includes('Fremdfirma'));
assert.equal((await call('/api/v1/delivery-catalog?category=essen&mode=delivery&browse=1')).restaurants[0].imprint,undefined);
assert.equal((await call(privateUrl)).imprint.details.businessName,'Test Firma');
await db.query("UPDATE company_billing_profiles SET street='Neuer Testweg 6' WHERE company_id=$1",[companyId]);
assert.equal((await call(publicUrl+'delivery')).restaurants[0].imprint.details.street,'Neuer Testweg 6');
assert.equal(delivery.onlineCheckout,false);
assert.equal(delivery.onlinePaymentMode,null);
await db.query("INSERT INTO delivery_online_release(restaurant_id,company_id,connection_id,merchant_id,profile_id,active,mode) VALUES($1,$2,$3,'org_fixture','pfl_fixture',true,'test')",[restaurantId,companyId,randomUUID()]);
const testCatalogue=(await call(publicUrl+'delivery')).restaurants[0];
assert.equal(testCatalogue.onlineCheckout,true);assert.equal(testCatalogue.onlinePaymentMode,'test');assert.equal(testCatalogue.afterHoursTestCheckout,false);
await db.query("UPDATE delivery_online_release SET mode='live' WHERE restaurant_id=$1",[restaurantId]);
assert.equal((await call(publicUrl+'delivery')).restaurants[0].onlinePaymentMode,'live');
await db.query('DELETE FROM delivery_online_release WHERE restaurant_id=$1',[restaurantId]);
assert.equal(delivery.menu[0].image,picture);
assert.deepEqual(delivery.menu[0].allergens,[{code:'milk',name:'Milch'}]);
assert.deepEqual(delivery.menu[0].additives,[]);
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
  ALTER TABLE pos_deposit_rules ADD COLUMN label text DEFAULT 'Flasche', ADD COLUMN tax_rate numeric DEFAULT 19;
`);
await migrateOrderNumbers({query:sql=>db.exec(sql)});
await db.query("INSERT INTO restaurants VALUES ($1,$2,'Bringness Testbetrieb')",[testId,companyId]);
const testProduct = randomUUID();
await db.query("INSERT INTO products VALUES ($1,$2,NULL,'Getränk',NULL,299,19,true,true,NULL)",[testProduct,testId]);
await db.query("INSERT INTO pos_deposit_rules(product_id,amount_cents,units) VALUES ($1,25,1)",[testProduct]);
await db.query("INSERT INTO pos_delivery_catalog(restaurant_id,settings) VALUES ($1,$2)",[testId,{
  enabled:true,category:'essen',pickup:true,postcode:'10551',items:{[testProduct]:'pickup'}
}]);
// The public capability is scoped to the designated shop and the active test release.
const testCatalogUrl='/api/v1/delivery-catalog?restaurantId='+testId+'&mode=pickup&postcode=10551';
await db.query("INSERT INTO delivery_online_release(restaurant_id,company_id,connection_id,merchant_id,profile_id,active,mode) VALUES($1,$2,$3,'org_fixture','pfl_fixture',true,'test')",[testId,companyId,randomUUID()]);
assert.equal((await call(testCatalogUrl)).restaurants[0].afterHoursTestCheckout,true);
await db.query("UPDATE delivery_online_release SET mode='live' WHERE restaurant_id=$1",[testId]);
assert.equal((await call(testCatalogUrl)).restaurants[0].afterHoursTestCheckout,false);
await db.query('DELETE FROM delivery_online_release WHERE restaurant_id=$1',[testId]);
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
const rememberedCookie = customerCookie;
assert.equal((await call(customerUrl+'logout',{},false,'POST')).signedIn,false);
assert.match(customerCookieHeader,/Max-Age=0/);
assert.equal((await call(customerUrl+'session',undefined,false,'GET',rememberedCookie)).signedIn,false);
assert.equal((await call(customerUrl+'session',undefined,false)).signedIn,false);
assert.equal((await call(testOrderUrl,orderInput,false,'POST')).status,401);
const guestHeaders = {origin:'https://bringness.de','sec-fetch-site':'same-origin'};
await db.query("UPDATE orders SET created_at=now()-interval '2 minutes' WHERE source='shop_pickup_test'");
const beforeGuest = (await db.query('SELECT count(*)::int AS count FROM orders')).rows[0].count;
assert.equal((await call(testOrderUrl,orderInput,false,'POST',null,guestHeaders)).status,401);
assert.equal((await call(testOrderUrl,{...inRange,requestId:randomUUID()},false,'POST',null,guestHeaders)).status,401);
assert.equal((await db.query('SELECT count(*)::int AS count FROM orders')).rows[0].count,beforeGuest);
// Discovery must not require or restrict the customer's postcode.
const browseUrl='/api/v1/delivery-catalog?category=essen&mode=pickup&browse=1&restaurantId='+restaurantId;
assert.equal((await call(browseUrl,undefined,false,'GET',null)).status,200);
assert.ok((await call(browseUrl,undefined,false,'GET',null)).restaurants.some(shop=>shop.id===restaurantId));
assert.ok((await call(browseUrl+'&postcode=80331',undefined,false,'GET',null)).restaurants.some(shop=>shop.id===restaurantId));
assert.equal((await db.query("SELECT to_regclass('delivery_merchant_legal') AS name")).rows[0].name,null);
await db.query("UPDATE pos_delivery_catalog SET settings=jsonb_set(settings,'{enabled}','false') WHERE restaurant_id=$1",[restaurantId]);
assert.equal((await call(browseUrl,undefined,false,'GET',null)).restaurants.length,0);
{
  const {repairTestCatalog} = await import('../../ops/shop/repair-test-catalog.mjs');
  const burgers = randomUUID(), drinks = randomUUID();
  await db.query("INSERT INTO categories VALUES ($1,$3,'Burger',true,1),($2,$3,'Alkohol freie Getränke',true,2)",[burgers,drinks,testId]);
  const products = [
    ['cdd9d833-0247-438d-b97e-3fb129f03f90','Coka-Cola',299,drinks],
    ['8a9640f8-e545-4e91-8a84-dac51610e669','HAMBURGER',610,drinks],
    ['6f60cfd9-bb29-4ed9-ad4f-a926cc7bc199','CHILI-CHEESEBURGER',595,burgers],
    ['eb77847e-566f-4ff6-bd7a-4926d838e334','CHILI-CHEESEBURGER',750,burgers],
    ['e0133aa3-1cc4-4f32-9b0f-ce91d15547ad','Pizza Margariter',999,drinks],
  ];
  for (const [id,name,cents,category] of products) {
    await db.query('INSERT INTO products VALUES ($1,$2,$3,$4,NULL,$5,19,true,true,NULL)',[id,testId,category,name,cents]);
  }
  await db.query('UPDATE pos_delivery_catalog SET settings=$2 WHERE restaurant_id=$1',[testId,{items:{},groups:{[drinks]:'delivery',[burgers]:'both'}}]);
  const rules = async () => (await db.query('SELECT settings FROM pos_delivery_catalog WHERE restaurant_id=$1',[testId])).rows[0].settings.items;
  await repairTestCatalog(db);
  assert.deepEqual(await rules(),{'8a9640f8-e545-4e91-8a84-dac51610e669':'delivery'});
  const renamed = await db.query("SELECT name FROM products WHERE restaurant_id=$1 AND (name IN ('Coca-Cola','Pizza Margherita') OR (name='HAMBURGER' AND category_id=$2))",[testId,burgers]);
  assert.equal(renamed.rows.length,3);
  await repairTestCatalog(db,595);
  assert.equal((await rules())['eb77847e-566f-4ff6-bd7a-4926d838e334'],'off');
}
await db.close();
console.log('POS delivery catalogue: defaults, tenant, revision, mode rules, live prices and stock passed.');

const {readFileSync} = await import('node:fs');
const {JSDOM} = await import('jsdom');
const storefront = path => readFileSync(new URL('../../apps/web/public/bestellen/'+path,import.meta.url),'utf8');
const freeBrowse = new JSDOM(storefront('index.html'),{url:'https://bringness.de/bestellen/',runScripts:'outside-only'});
let browseRequest=false;
freeBrowse.window.fetch=async path=>{if(path.startsWith('/api/v1/delivery-catalog?')){browseRequest=true;assert.equal(new URL(path,'https://bringness.de').searchParams.get('browse'),'1');}return {ok:true,json:async()=>({restaurants:[]})};};
freeBrowse.window.eval(storefront('preview.js'));
await new Promise(resolve=>setTimeout(resolve,0));
assert.ok(browseRequest);assert.equal(freeBrowse.window.document.querySelector('.shop-categories').hidden,false);
assert.equal(freeBrowse.window.document.querySelector('section[aria-labelledby="results-heading"]').hidden,false);
assert.equal(freeBrowse.window.document.getElementById('customerLogin').open,false);
freeBrowse.window.close();
const {window} = new JSDOM(storefront('index.html'),{
  url:'https://bringness.de/bestellen/?mode=delivery&postcode=10551&restaurant='+restaurantId,
  runScripts:'outside-only'
});
window.fetch = async path => {
  assert.match(path,/delivery-catalog/);
  return {ok:true,json:async()=>({restaurants:[{...delivery,pickup:false}]})};
};
window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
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
assert.equal(document.querySelector('#finishDemo').disabled,false);
document.querySelector('#finishDemo').click();
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(document.querySelector('#customerLogin').open,true);
assert.equal(document.querySelector('#orderReview').hidden,true);
document.querySelector('#customerLogin').close();
assert.equal(document.querySelector('#orderReview').hidden,true);
const viewButtons = [...window.document.querySelectorAll('.shop-view-switch button')];
assert.equal(viewButtons[1].getAttribute('aria-pressed'),'true');
assert.equal(window.document.querySelector('#storefrontMenu').dataset.layout,'grid');
assert.equal(window.document.querySelector('#storefrontCategories a').textContent.trim(),'Alle');
assert.equal(window.document.querySelector('.unified-storefront .unified-shop-caption #storefrontName').textContent,'Testbetrieb');
assert.ok(document.querySelector('.shop-hero > .shop-branding + .unified-shop-caption'));
assert.ok(document.querySelector('.shop-assortment-top #storefrontMenuHeading'));
assert.ok(document.querySelector('.shop-assortment-top #shopProductQuery'));
assert.equal(document.querySelector('#shopProductQuery').placeholder,'Im Sortiment suchen …');
assert.ok(document.querySelector('.shop-filter-row #storefrontCategories'));
assert.ok(document.querySelector('.shop-filter-row .shop-view-switch'));
assert.equal(document.querySelectorAll('#storefrontTerms .shop-fact svg').length,4);
assert.match(document.querySelector('#storefrontTerms').textContent,/Liefer-PLZ 10551/);
assert.equal(document.querySelectorAll('#shopOpeningNotice .shop-fact svg').length,1);
viewButtons[1].click();
assert.equal(window.document.querySelector('#storefrontMenu').dataset.layout,'grid');
viewButtons[0].click();
assert.equal(window.document.querySelector('#storefrontMenu').dataset.layout,'list');
assert.equal(window.document.querySelector('#storefrontCover').getAttribute('src'),picture);
assert.equal(window.document.querySelector('#storefrontLogo').getAttribute('src'),picture);
window.close();


for (const productCategory of ['Pullover','Socken']) {
  const page = new JSDOM(storefront('index.html'), {
    url:'https://bringness.de/bestellen/?category=mode&mode=pickup&postcode=10551&restaurant='+restaurantId+'&product='+second,
    runScripts:'outside-only'
  });
  const w=page.window;
  w.fetch=async()=>({ok:true,json:async()=>({restaurants:[{
    ...delivery,pickup:true,openingStatus:{isOpen:false},openingHoursToday:'09:00-17:00',menu:[
      {...delivery.menu[0],id:first,name:'Modeartikel A',category:productCategory,image:picture},
      {...delivery.menu[0],id:second,name:'Modeartikel B',category:productCategory}
    ]
  }]})});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.eval(storefront('preview.js'));
  await new Promise(resolve=>setTimeout(resolve,0));
  const d=w.document;
  assert.match(d.querySelector('#shopOpeningNotice').textContent,/09:00.*17:00.*Geschlossen.*rund um die Uhr/);
  assert.match(d.querySelector('#fashionProduct').textContent,/Modeartikel B/,'Direct product URL opens exact product');
  d.querySelector('.fashion-back').click();
  assert.equal(new URL(w.location.href).searchParams.has('product'),false);
  assert.equal(d.querySelector('#storefrontCategories a').textContent.trim(),productCategory+'2');
  const open=d.querySelector('.shop-product button[title="Produkt ansehen"]');
  assert.ok(open,'Mode products must open their own detail page for '+productCategory);
  assert.equal(d.querySelector('#storefrontMenu').dataset.layout,'grid','Fashion opens its product catalogue, not restaurant rows');
  assert.equal(open.textContent,'Produkt ansehen');
  assert.equal(d.querySelector('.shop-product-info').title,'Produktdetails anzeigen');
  for(const entry of ['.fashion-product-name','.fashion-product-photo','.shop-product-info']) {
    d.querySelector(entry).click();
    assert.match(d.querySelector('#fashionProduct').textContent,/Produktbeschreibung/);
    assert.doesNotMatch(d.querySelector('#fashionProduct').textContent,/Weitere Artikelinformationen|Allergene|Zusatzstoffe/);
    assert.match(d.querySelector('#fashionProduct').textContent,/Modeartikel A/);
    assert.equal(new URL(w.location.href).searchParams.get('product'),first);
    d.querySelector('.fashion-back').click();
  }
  assert.ok(d.getElementById('fashionOrders'),'Fashion order history has a visible entry');
  open.click();
  assert.equal(d.querySelector('#storefrontMenu').hidden,true);
  assert.match(d.querySelector('#fashionProduct').textContent,/Modeartikel A/);
  assert.ok(d.body.classList.contains('fashion-detail'));
  d.querySelector('#fashionProduct .fashion-back').click();
  assert.equal(d.querySelector('#storefrontMenu').hidden,false);
  assert.equal(d.querySelector('#fashionProduct'),null);
  open.click();
  d.querySelector('.fashion-add').click();
  w.setCustomerSignedIn(true);
  d.getElementById('finishDemo').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(d.getElementById('orderReview').hidden,false,'Mode checkout review remains reachable');
  assert.match(d.getElementById('orderReviewItems').textContent,/Modeartikel A/);
  d.getElementById('orderReviewBack').click();
  assert.equal(d.getElementById('orderReview').hidden,true);
  w.close();
}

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
    window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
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
testShopPage.window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
testShopPage.window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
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
aliasPage.window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
aliasPage.window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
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
directoryPage.window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
directoryPage.window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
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
  if (params.get('mode') === 'pickup') return {ok:true,json:async()=>({restaurants:[{...radiusPreview,pickup:false,delivery:true}]})};
  assert.equal(params.get('addressPreview'),'1');
  return {ok:true,json:async()=>({restaurants:[radiusPreview]})};
};
deliveryOnlyWindow.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
deliveryOnlyWindow.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
deliveryOnlyWindow.eval(storefront('preview.js'));
await new Promise(resolve => setTimeout(resolve,0));
const deliveryOnlyDocument = deliveryOnlyWindow.document;
assert.equal(new URL(deliveryOnlyWindow.location.href).searchParams.get('mode'),'delivery');
assert.equal(deliveryOnlyDocument.getElementById('headerPickup').hidden,true);
assert.equal(deliveryOnlyDocument.getElementById('headerDelivery').hidden,false);
assert.match(deliveryOnlyDocument.getElementById('storefrontCategories').textContent,/Speisen/);
assert.match(deliveryOnlyDocument.getElementById('storefrontMenu').textContent,/Artikel A/);
assert.equal(deliveryOnlyDocument.querySelector('.shop-product-info').title,'Zutaten, Allergene und Zusatzstoffe');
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
assert.equal(finishWithoutAddress.disabled,false);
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
closedPage.window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
closedPage.window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
closedPage.window.eval(storefront('preview.js'));
await new Promise(resolve => setTimeout(resolve,0));
assert.equal(closedPage.window.document.querySelector('.restaurant-closed-badge').textContent,'Geschlossen');
assert.ok(closedPage.window.document.querySelector('.restaurant-shop-link'),'Closed shops remain browsable');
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
settingsWindow.fetch = async (url,options={}) => {
  if(url==='/api/v1/shop/address-reference')return {ok:true,json:async()=>({postcodes:{"10551":["Berlin"]}})};
  if (options.method === 'PUT') {
    saves++;
    assert.equal(JSON.parse(options.body).minutes,45);
    return {ok:true,json:async () => ({version:2})};
  }
  return {ok:true,json:async () => ({settings:{...config,businessAddress:"Musterstraße 12–14",deliveryArea:{address:"Musterstraße 12-14, 10551 Berlin",latitude:52.53,longitude:13.34,radiusKm:10},groups:{},items:{}},version:1,items:[{id:first,name:"Artikel A"}],groups:[]})};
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
assert.equal(settingsForm.elements.zones,undefined);assert.equal(settingsForm.elements.loyaltyEnabled,undefined);
assert.equal(settingsForm.elements.deliveryCenter.value,'Musterstraße 12–14');
const standard=settingsForm.querySelector('[aria-label="Standardöffnungszeit"]');standard.value='10:00-20:00';
const closed=settingsForm.elements.closedDay1;closed.checked=true;closed.dispatchEvent(new settingsWindow.Event('change'));
[...settingsForm.querySelectorAll('button')].find(button=>button.textContent==='Für die ganze Woche übernehmen').click();
assert.equal(settingsForm.elements.openingHours0.value,'10:00-20:00');assert.equal(settingsForm.elements.openingHours1.value,'');assert(closed.checked);
settingsForm.elements.openingHours2.value='12:00-18:00';settingsForm.elements.openingHours2.dispatchEvent(new settingsWindow.Event('input'));
standard.value='09:00-19:00';[...settingsForm.querySelectorAll('button')].find(button=>button.textContent==='Für die ganze Woche übernehmen').click();
assert.equal(settingsForm.elements.openingHours2.value,'12:00-18:00');assert.equal(settingsForm.elements.openingHours1.value,'');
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
  unavailableMode.window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
unavailableMode.window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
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
  pickupPage.window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
pickupPage.window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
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
let pickupSignedIn = false;
testPickupWindow.fetch = async (path,options) => {
  if (path === customerUrl+'session') return {ok:true,json:async()=>({signedIn:pickupSignedIn})};
  if (path === testOrderUrl) {
    assert.equal(options.headers.authorization,undefined);
    sentOrder = JSON.parse(options.body);
    return {ok:true,json:async()=>order};
  }
  assert.match(path,/delivery-catalog/);
  return {ok:true,json:async()=>({restaurants:[{...pickupShop,id:testId}]})};
};
testPickupWindow.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
testPickupWindow.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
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
testPickupWindow.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
testPickupWindow.HTMLDialogElement.prototype.close = function () { this.open = false; };
testPickupDocument.querySelector('#finishDemo').click();
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(sentOrder,undefined);
assert.equal(testPickupDocument.getElementById('orderReview').hidden,true);
assert.equal(loginDialog.open,true);
assert.equal(sentOrder,undefined);
pickupSignedIn = true;
testPickupWindow.setCustomerSignedIn(true);
loginDialog.close();
testPickupDocument.querySelector('#finishDemo').click();
await new Promise(resolve=>setTimeout(resolve,0));
testPickupDocument.getElementById('orderReviewConfirm').click();
await new Promise(resolve=>setTimeout(resolve,0));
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
testDeliveryWindow.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
testDeliveryWindow.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
testDeliveryWindow.eval(storefront('preview.js'));
await new Promise(resolve=>setTimeout(resolve,0));
const testDeliveryDocument = testDeliveryWindow.document;
testDeliveryDocument.querySelector('.shop-product button[title="Zum Warenkorb hinzufügen"]').click();
const finishDelivery = testDeliveryDocument.getElementById('finishDemo');
assert.equal(finishDelivery.disabled,false);
testDeliveryWindow.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
testDeliveryWindow.HTMLDialogElement.prototype.close = function () { this.open = false; };
testDeliveryWindow.setCustomerSignedIn(true);
finishDelivery.click();
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(sentDelivery,undefined);
assert.equal(testDeliveryDocument.getElementById('orderReview').hidden,false);
testDeliveryDocument.getElementById('orderReviewConfirm').click();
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

for (const shopCategory of ['essen','lebensmittel','kiosk','blumen','mode']) {
for (const status of ['open','failed','paid','review','signedout']) {
  const {window} = new JSDOM(storefront('index.html'),{
    url:'https://bringness.de/bestellen/?category='+shopCategory+'#onlinezahlung='+restaurantId,
    runScripts:'outside-only'
  });
  window.fetch = async path => {
    assert.equal(path,'/api/v1/delivery-portal/payment-status');
    return {ok:status!=='signedout',status:status==='signedout'?401:200,json:async()=>({status,orderId:first,orderNumber:'B-42',fulfillmentStatus:'delivered'})};
  };
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.showModal ??= function(){this.open=true;};
window.HTMLDialogElement.prototype.close ??= function(){this.open=false;};
window.eval(storefront('preview.js'));
  await new Promise(resolve=>setTimeout(resolve,0));
  const document = window.document;
  assert.equal(document.getElementById('orderTrackingNumber').hidden,status !== 'paid');
  assert.equal(document.getElementById('orderTrackingHeading').textContent,
    {open:'Zahlung wird geprüft',failed:'Zahlung nicht bestätigt',paid:'Danke für deine Bestellung!',review:'Zahlung wird abgeglichen',signedout:'Zahlung wird geprüft'}[status]);
  if(status==='signedout'){
    const login=document.querySelector('#testTrackingStatus button');assert.equal(login.textContent,'Anmelden');login.click();
    assert.equal(document.getElementById('customerLogin').open,true);
  }
  if (status === 'paid') {
    assert.match(document.getElementById('orderTrackingNumber').textContent,/B-42/);
    assert.match(document.getElementById('testTrackingStatus').textContent,/Zugestellt/);
  }
  window.close();
}

}

for(const category of ['essen','lebensmittel','kiosk','blumen']){
  const {window:w}=new JSDOM(storefront('index.html'),{url:`https://bringness.de/bestellen/?category=${category}&restaurant=${restaurantId}&product=${second}`,runScripts:'outside-only'});
  w.fetch=async()=>({ok:true,json:async()=>({restaurants:[{...delivery,menu:[{...delivery.menu[0],id:first,name:'Artikel A'},{...delivery.menu[0],id:second,name:'Artikel B',depositCents:25}]}]})});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.eval(storefront('preview.js'));await new Promise(resolve=>setTimeout(resolve,0));
  assert.match(w.document.getElementById('fashionProduct').textContent,/Artikel B/);
  assert.match(w.document.querySelector('.fashion-price').textContent,/Pfand/);
  w.document.querySelector('.fashion-back').click();
  assert.equal(new URL(w.location.href).searchParams.has('product'),false);
  const info=w.document.querySelector('.shop-product-info');
  if (category !== 'essen') {
    info.click();
    assert.match(w.document.querySelector('#fashionProduct').textContent,/Artikel A/);
    assert.doesNotMatch(w.document.querySelector('#fashionProduct').textContent,/Weitere Artikelinformationen|Allergene/);
    w.document.querySelector('.fashion-back').click();
  } else assert.match(info.title,/Allergene/);
  const link=w.document.querySelector('.shop-product-title a');assert.equal(new URL(link.href).searchParams.get('category'),category);assert.equal(new URL(link.href).searchParams.get('product'),first);
  w.close();
}

{
  const {window:w} = new JSDOM(storefront('index.html'),{
    url:'https://bringness.de/bestellen/?login=1&mode=delivery&postcode=10551',runScripts:'outside-only'
  });
  let resolveProfile;
  const pending = new Promise(resolve => { resolveProfile = resolve; });
  w.fetch = async path => path === customerUrl+'profile' ? pending :
    {ok:true,json:async()=>({restaurants:[{...delivery,name:'Bringness Testbetrieb'}]})};
  w.eval(storefront('preview.js'));
  const byId = id => w.document.getElementById(id);
  assert.equal(byId('shopHeaderLogin').hidden,true);
  resolveProfile({ok:true,json:async()=>({favorites:[],addresses:[],details:null})});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(byId('orderingMenu').hidden,false);
  assert.equal(byId('customerLogin').open,false);
  const input = byId('restaurantQuery');
  input.value='Bringness-Testbetrieb';
  input.dispatchEvent(new w.Event('input'));
  assert.equal(w.document.querySelector('.restaurant-shop-link').parentElement.hidden,false);
  w.close();
}

// Customer-facing marketplace checkout: missing address errors are visible in
// the review, repeated provider requests use the same immutable request, and
// a withheld merchant release cannot be turned into another payment method.
for(const [category,online,mode] of [['essen',true,'test'],['mode',true,'live'],['mode',false,null]]){
 const rid=category==='essen'?testId:restaurantId;
 const {window:w}=new JSDOM(storefront('index.html'),{url:'https://bringness.de/bestellen/?category='+category+'&mode=delivery&postcode=10551&restaurant='+rid,runScripts:'outside-only'});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const posts=[],shop={...delivery,id:rid,name:'Synthetic shop',onlineCheckout:online,onlinePaymentMode:mode,requiresDeliveryAddress:online,minimumCents:0,delivery:!online,openingStatus:{isOpen:true}};
 const detail={firstName:'Test',lastName:'Kunde',postcode:'10551',street:'',city:'Berlin'};
 w.fetch=async(path,opt)=>{
  if(path===customerUrl+'profile')return {ok:true,json:async()=>({favorites:[],addresses:[],details:detail})};
  if(path===customerUrl+'session')return {ok:true,json:async()=>({signedIn:true})};
  if(path==='/api/v1/delivery-portal/checkout'){
   posts.push(JSON.parse(opt.body));
   if(posts.length===1)return {ok:false,status:503,json:async()=>({errorCode:'BRG-ADRESSE-02',error:'Adressprüfung vor Zahlung nicht verfügbar.'})};
   if(posts.length===2)return {ok:false,status:503,json:async()=>({errorCode:'BRG-PAY-03',error:'Antwort fehlt.'})};
   return {ok:true,status:200,json:async()=>({intentId:restaurantId,status:'failed',paymentMode:mode})};
  }
  return {ok:true,json:async()=>({restaurants:[shop]})};
 };
 w.eval(storefront('preview.js'));await new Promise(r=>setTimeout(r,0));
 const d=w.document,$=id=>d.getElementById(id);
 if(category==='mode'){
  if(!d.querySelector('.fashion-add'))d.querySelector('.shop-product button[title="Produkt ansehen"]').click();
  d.querySelector('.fashion-add').click();
 }else d.querySelector('.shop-product button[title="Zum Warenkorb hinzufügen"]').click();
 w.setCustomerSignedIn(true);
 $('finishDemo').click();await new Promise(r=>setTimeout(r,0));
 assert.equal($('orderReview').hidden,false);
 assert.equal($('orderReviewConfirm').disabled,!online);
 if(!online){
  assert.match($('orderReviewNote').textContent,/BRG-PAY-01/);
  assert.equal($('orderReviewPaymentEdit').hidden,true);
  $('orderReviewConfirm').click();assert.equal(posts.length,0);w.close();continue;
 }
 assert.equal($('orderReviewPaymentEdit').hidden,false);
 $('orderReviewPaymentEdit').click();
 assert.equal($('orderReviewPaymentOptions').hidden,false);
 assert.equal($('orderReviewAddressFields').contains($('deliveryAddress')),true);
 if(mode==='test')assert.match($('orderReviewConfirm').textContent,/Testzahlung/);
 else assert.match($('orderReviewConfirm').textContent,/zahlungspflichtig/);
 $('deliveryStreet').value='';$('orderReviewConfirm').click();await new Promise(r=>setTimeout(r,0));
 assert.equal(posts.length,0);assert.equal($('orderReview').hidden,false);
 assert.match($('orderReviewFeedback').textContent,/Lieferadresse vollständig/);
 $('deliveryRecipient').value='Test Kunde';$('deliveryStreet').value='Teststraße 1';$('deliveryCity').value='Berlin';
 $('orderReviewConfirm').click();await new Promise(r=>setTimeout(r,0));
 assert.equal(posts.length,1);assert.equal(posts[0].expectedPaymentMode,mode);
 assert.equal($('orderReview').hidden,false);assert.match($('orderReviewFeedback').textContent,/BRG-ADRESSE-02/);
 assert.equal($('orderReviewAddressEdit').disabled,false);
 $('deliveryStreet').value='Teststraße 2';$('orderReviewConfirm').click();await new Promise(r=>setTimeout(r,0));
 assert.equal(posts.length,2);assert.notEqual(posts[0].requestId,posts[1].requestId);assert.equal(posts[1].address.street,'Teststraße 2');
 assert.match($('orderReviewFeedback').textContent,/BRG-PAY-03/);
 assert.equal($('orderReviewAddressEdit').disabled,true);assert.equal($('orderReviewPaymentEdit').disabled,true);
 $('orderReviewConfirm').click();await new Promise(r=>setTimeout(r,0));
 assert.equal(posts.length,3);assert.deepEqual(posts[1],posts[2]);
 assert.match($('orderReviewFeedback').textContent,/BRG-PAY-07/);
 assert.equal($('orderReviewAddressEdit').disabled,false);assert.equal($('orderReviewPaymentEdit').disabled,false);
 w.close();
}
console.log('Marketplace review: visible editable address, actual payment mode, blocked merchant, immutable same-request retry and proven terminal recovery passed.');

// A signed-in customer with a complete main address can enter a direct shop
// link without a postcode, reuse a pre-existing basket, and confirm using the
// stored details without client-side geocoding or any repeated input.
for(const scenario of ['primary','legacy','explicit-postcode','alternative','timeout']){
 const rid=testId,shop={...delivery,id:rid,name:'Synthetic shop',onlineCheckout:true,onlinePaymentMode:'test',
  requiresDeliveryAddress:true,minimumCents:0,delivery:false,openingStatus:{isOpen:true}};
 const detail={firstName:'Test',lastName:'Kunde',postcode:'10551',street:'Teststr. 1',city:'Berlin'};
 const postcode=scenario==='explicit-postcode'?'10115':['alternative','legacy'].includes(scenario)?'10551':'';
 const {window:w}=new JSDOM(storefront('index.html'),{url:'https://bringness.de/bestellen/?mode=delivery&postcode='+postcode+'&restaurant='+rid,runScripts:'outside-only'});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const timer=w.setTimeout.bind(w);
 if(scenario==='timeout')w.setTimeout=(fn,ms,...args)=>timer(fn,ms===10000?10:ms,...args);
 const posts=[],queries=[];
 let stalled=scenario==='timeout';
 if(scenario==='primary')w.sessionStorage.setItem('bringness-shop-basket:'+rid+':delivery:',JSON.stringify([{id:shop.menu[0].id,qty:2}]));
 if(scenario==='legacy')w.sessionStorage.setItem('bringness-delivery-point',JSON.stringify({postcode:'10551',latitude:52.53,longitude:13.34}));
 if(scenario==='alternative')w.sessionStorage.setItem('bringness-delivery-point',JSON.stringify({postcode:'10551',label:'Andere Straße 9, 10551 Berlin',latitude:52.53,longitude:13.34,accountAddress:true}));
 w.fetch=async(path,opt)=>{
  if(path===customerUrl+'profile')return {ok:true,json:async()=>({favorites:[],addresses:[],details:detail})};
  if(path===customerUrl+'logout')return {ok:true,json:async()=>({})};
  if(path==='/api/v1/delivery-portal/checkout'){posts.push(JSON.parse(opt.body));return {ok:true,json:async()=>({intentId:restaurantId,status:'failed',paymentMode:'test'})};}
  assert.match(path,/^\/api\/v1\/delivery-catalog\?/);queries.push(new URL(path,'https://bringness.de').searchParams);
  if(stalled)return new Promise(()=>{});
  return {ok:true,json:async()=>({restaurants:[shop]})};
 };
 w.eval(storefront('preview.js'));w.eval(storefront('address-search.js'));
 await new Promise(r=>setTimeout(r,scenario==='timeout'?35:0));
 const d=w.document,$=id=>d.getElementById(id);
 if(scenario==='timeout'){
  assert.match($('status').textContent,/Shop konnte nicht geladen werden/);
  assert.match($('shopOpeningNotice').textContent,/nicht verfügbar/);
  stalled=false;$('status').querySelector('button').click();await new Promise(r=>setTimeout(r,0));
 }
 assert.equal(queries.at(-1).get('postcode'),postcode||'10551');
 assert.equal(new URL(w.location.href).searchParams.get('postcode'),postcode||'10551');
 assert(!queries.some(q=>q.has('useMainAddress')),'online checkout verifies its submitted address on the server');
 if(scenario==='primary'){
  assert.equal($('basketItems').children.length,1);
  assert.equal($('basketItems').querySelector('[aria-label=Menge]').textContent,'2');
 }else d.querySelector('.shop-product button[title="Zum Warenkorb hinzufügen"]').click();
 assert.equal($('deliveryAddress').hidden,true);
 if(scenario==='explicit-postcode'){
  assert.equal($('shopBasketAddress').hidden,true);
  $('finishDemo').click();assert.equal($('orderReviewAddressFields').hidden,false);
  assert.equal($('deliveryStreet').value,''); // an explicit other postcode must not silently use the main street
  $('orderReviewConfirm').click();assert.equal(posts.length,0);
 }else{
  const street=scenario==='alternative'?'Andere Straße 9':'Teststr. 1';
  assert.match($('shopBasketAddressText').textContent,new RegExp(street.replace('.','\\.')));
  assert.equal($('shopBasketPostcode').parentElement.hidden,true);
  $('finishDemo').click();assert.equal($('orderReviewAddressFields').hidden,true);
  assert.equal($('deliveryRecipient').value,'Test Kunde');
  assert.equal($('deliveryStreet').value,street);
  $('orderReviewConfirm').click();await new Promise(r=>setTimeout(r,0));
  assert.equal(posts.length,1);assert.equal(posts[0].postcode,'10551');
  assert.equal(posts[0].address.street,street);assert.equal(posts[0].expectedPaymentMode,'test');
  $('orderReviewBack').click();
  $('menuCustomerLogout').click();await new Promise(r=>setTimeout(r,0));
  assert.equal($('deliveryStreet').value,'');assert.equal($('shopBasketAddressText').textContent,'');
  assert.equal(w.sessionStorage.getItem('bringness-delivery-point'),null);
 }
 w.close();
}
console.log('Saved main address, explicit alternate postcode/address, preserved basket, bounded catalogue retry and logout privacy passed.');

// Closed-shop cart survives reload and stays visible. Only the server-advertised
// sandbox permission of the designated demo store may allow after-hours checkout.
for(const [rid,mode,capability,allowed] of [
 [restaurantId,'live',false,false],[restaurantId,'test',true,false],
 [testId,'live',true,false],[testId,'test',false,false],[testId,'test',true,true]
]){
 const shop={...delivery,id:rid,category:'essen',onlineCheckout:true,onlinePaymentMode:mode,
  afterHoursTestCheckout:capability,openingStatus:{isOpen:false},openingHoursToday:'11:00-22:00',minimumCents:0,delivery:true};
 const {window:w}=new JSDOM(storefront('index.html'),{url:'https://bringness.de/bestellen/?category=essen&mode=delivery&postcode=10551&restaurant='+rid,runScripts:'outside-only'});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const key='bringness-shop-basket:'+rid+':delivery:10551';
 w.sessionStorage.setItem(key,JSON.stringify([{id:shop.menu[0].id,qty:2}]));
 let posts=0;
 w.fetch=async(path,opt)=>{
  if(path===customerUrl+'profile')return {ok:true,json:async()=>({favorites:[],addresses:[],details:null})};
  if(path===customerUrl+'session')return {ok:true,json:async()=>({signedIn:true})};
  if(opt?.method==='POST')posts++;
  return {ok:true,json:async()=>({restaurants:[shop]})};
 };
 w.eval(storefront('preview.js'));await new Promise(r=>setTimeout(r,0));
 const d=w.document,$=id=>d.getElementById(id);
 assert.equal($('demoBasket').hidden,false);assert.equal($('basketItems').children.length,1);
 assert.equal($('basketItems').querySelector('[aria-label=Menge]').textContent,'2');
 assert.equal($('basketAvailability').hidden,false);
 assert.equal($('finishDemo').disabled,!allowed);
 assert.equal(d.querySelector('.shop-product button[title="Zum Warenkorb hinzufügen"]').disabled,!allowed);
 if(allowed){assert.match($('basketAvailability').textContent,/Keine echte Abbuchung/);assert.match($('shopOpeningNotice').textContent,/Testbestellungen möglich/);}
 else{assert.match($('basketAvailability').textContent,/geschlossen/);$('finishDemo').click();assert.equal($('orderReview').hidden,true);}
 assert.equal(posts,0);assert.equal(JSON.parse(w.sessionStorage.getItem(key))[0].qty,2);
 w.close();
}
console.log('Closed shop preserves visible draft; only the designated server-enabled Mollie test checkout may proceed after hours.');
