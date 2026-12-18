import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createDeliveryOrderPush,validDeliverySubscription,migrateDeliveryOrderPush} from './delivery-order-push.js';
const restaurantId='12345678-1234-4234-8234-123456789abc';
const orderId='87654321-1234-4234-8234-123456789abc';
const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/example',keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}};
const env={VAPID_PUBLIC_KEY:'public',VAPID_PRIVATE_KEY:'private'};
test('delivery push accepts only bounded HTTPS browser endpoints and valid key shapes',()=>{
 assert.equal(validDeliverySubscription(subscription),true);
 for(const endpoint of ['http://fcm.googleapis.com/x','https://127.0.0.1/x','https://fcm.googleapis.com.evil.example/x','https://evil@fcm.googleapis.com/x','https://fcm.googleapis.com:444/x','https://fcm.googleapis.com/x#fragment'])assert.equal(validDeliverySubscription({...subscription,endpoint}),false,endpoint);
 assert.equal(validDeliverySubscription({...subscription,keys:{auth:'short',p256dh:'short'}}),false);
});
test('migration scopes durable queue to paid merchant orders and active authorized sessions',async()=>{
 let sql;await migrateDeliveryOrderPush({query:async value=>{sql=value;}});
 for(const fragment of ["NEW.state='paid'","o.source='shop_delivery_live'","o.status='paid'","u.company_id=NEW.company_id","p.restaurant_id=NEW.restaurant_id","s.expires_at>now()","ON CONFLICT DO NOTHING","REFERENCES sessions(token_hash) ON DELETE CASCADE"])assert.ok(sql.includes(fragment),fragment);
});
function request(method,url,token,origin,body){const r=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);Object.assign(r,{method,url,headers:{...(token?{authorization:'Bearer '+token}:{}),...(origin?{origin}:{}),'content-type':'application/json'}});return r;}
function response(){return {writeHead(status){this.status=status;},end(raw){this.data=JSON.parse(raw);}};}
test('push API refuses unauthenticated, foreign-origin and unauthorized requests',async()=>{
 const runtime=createDeliveryOrderPush({query:async()=>({rows:[]})},{env});
 for(const [req,status] of [[request('GET','/api/v1/pos/delivery-push'),401],[request('POST','/api/v1/pos/delivery-push','token','https://evil.example',{}),403],[request('GET','/api/v1/pos/delivery-push','token'),403]]){
 const res=response();assert.equal(await runtime.handle(req,res),true);assert.equal(res.status,status);
 }
});
test('active worker revalidates order and subscription before sending a generic notification',async()=>{
 let sent=0,completed=false;
 const pool={query:async(sql)=>{
  if(sql.includes('SELECT p.order_id,p.endpoint'))return {rows:[{order_id:orderId,endpoint:subscription.endpoint}]};
  if(sql.includes('RETURNING attempts'))return {rows:[{attempts:1}]};
  if(sql.includes('SELECT d.subscription')){assert.match(sql,/i.state='paid'/);assert.match(sql,/s.expires_at>now/);return {rows:[{subscription,token_hash:'hash'}]};}
  if(sql.includes("SET state='sent'"))completed=true;
  return {rows:[]};
 }};
 await createDeliveryOrderPush(pool,{env,send:async(s,raw)=>{sent++;assert.deepEqual(s,subscription);assert.deepEqual(Object.keys(JSON.parse(raw)).sort(),['body','orderId','title']);}}).tick();
 assert.equal(sent,1);assert.equal(completed,true);
});
test('revoked or changed access between claim and send cannot deliver',async()=>{
 const pool={query:async sql=>({rows:sql.includes('SELECT p.order_id,p.endpoint')?[{order_id:orderId,endpoint:subscription.endpoint}]:sql.includes('RETURNING attempts')?[{attempts:1}]:[]})};
 await createDeliveryOrderPush(pool,{env,send:async()=>assert.fail('must not send')}).tick();
});
test('isolated worker never sends or queries',async()=>{
 await createDeliveryOrderPush({query:async()=>assert.fail('must not query')},{env,enabled:false}).tick();
});

test('mobile delivery push is owner-only; POS badge remains available to permitted staff',async()=>{
 for(const role of ['owner','admin','manager','waiter','cashier']){
  const pool={query:async sql=>({rows:sql.includes('SELECT u.company_id')?(['owner','admin','manager'].includes(role)?[{role,company_id:'company'}]:[]):sql.includes('SELECT id,name FROM restaurants')?[{id:restaurantId,name:'Test'}]:[]})};
  const runtime=createDeliveryOrderPush(pool,{env});
  for(const [method,url,body,expected] of [
   ['GET','/api/v1/pos/delivery-push',null,role==='owner'?200:403],
   ['GET','/api/v1/pos/delivery-push?restaurantId='+restaurantId,null,['owner','manager','admin'].includes(role)?200:403],
   ['POST','/api/v1/pos/delivery-push',{},role==='owner'?400:403],
   ['DELETE','/api/v1/pos/delivery-push',{},role==='owner'?400:403]
  ]){
   const res=response();await runtime.handle(request(method,url,'token','https://bringness.de',body),res);
   assert.equal(res.status,expected,role+' '+method+' '+url);
   if(expected===200)assert.equal(res.data.publicKey,url.includes('?')?null:'public');
  }
 }
});

test('mobile order API rejects non-owner reads and writes while the existing POS inbox retains its rights',async()=>{
 const {createDeliveryCheckoutRuntime}=await import('./delivery-checkout-http.js');
 for(const role of ['owner','admin','manager','cashier','waiter']){
  const db={query:async sql=>{
   if(sql.includes('SELECT u.company_id,u.role'))return {rows:[{company_id:'company',role}]};
   if(sql.startsWith('SELECT id FROM restaurants'))return {rows:[{id:restaurantId}]};
   if(sql.includes('SELECT o.id,o.status'))return {rows:[]};
   if(sql.includes('SELECT o.id,o.qr_ready_at'))return {rows:[{id:orderId}]};
   return {rows:[]};
  },release(){}};
  const runtime=createDeliveryCheckoutRuntime({connect:async()=>db});
  for(const [method,url,body,expected] of [
   ['GET','/api/v1/pos/delivery-app/orders?restaurantId='+restaurantId,null,role==='owner'?200:403],
   ['GET','/api/v1/pos/delivery-orders?restaurantId='+restaurantId,null,['owner','manager','admin'].includes(role)?200:403],
   ['POST','/api/v1/pos/delivery-app/orders/'+orderId+'/fulfillment',{status:'ready'},role==='owner'?200:403]
  ]){
   const res=response();assert.equal(await runtime.handle(request(method,url,'token','https://bringness.de',body),res),true);
   assert.equal(res.status,expected,role+' '+method+' '+url);
  }
 }
});
