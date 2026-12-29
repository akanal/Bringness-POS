import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {migrateDriverAccess,inviteDriver} from '../driver-access.js';
import {migrateTransactionalMail} from '../transactional-mail.js';
import {migrateDriverDispatch,myDriverOrders,claimDriverOrder,advanceDriverOrder} from '../driver-dispatch.js';
import {createDeliveryOrderPush,migrateDeliveryOrderPush} from '../delivery-order-push.js';
import {createDriverOrderPush,migrateDriverOrderPush} from '../driver-order-push.js';
import {driverHistory} from '../driver-views.js';
import {Readable} from 'node:stream';
const hash=t=>createHash('sha256').update(t).digest('hex');
const sub=tag=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+tag,keys:{auth:'A'.repeat(22),p256dh:'B'.repeat(87)}});
test('verified test delivery reaches POS and drivers, single claimant, ready gate, history, no fiscal mutations',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text);
 CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);
 CREATE TABLE sessions(user_id uuid,token_hash text PRIMARY KEY,expires_at timestamptz);
 CREATE TABLE orders(id uuid PRIMARY KEY,restaurant_id uuid,source text,qr_service_mode text,status text,qr_ready_at timestamptz,pickup_collected_at timestamptz,pickup_number bigint,created_at timestamptz DEFAULT now());
 CREATE TABLE delivery_checkout_intents(id uuid DEFAULT gen_random_uuid(),created_at timestamptz DEFAULT now(),provider_payment_id text,checkout_url text,pos_order_id uuid,restaurant_id uuid,company_id uuid,state text,quote jsonb);
 CREATE TABLE delivery_online_release(restaurant_id uuid,company_id uuid,connection_id uuid,merchant_id text,profile_id text,active boolean);
 CREATE TABLE delivery_mollie_connections(seller_company_id uuid,connection_id uuid,merchant_id text,profile_id text,status text);
 CREATE TABLE receipts(order_id uuid); CREATE TABLE payments(order_id uuid);`);
 const migration={query:s=>db.exec(s)};
 await migrateDriverAccess(migration);await migrateDriverDispatch(migration);await migrateDeliveryOrderPush(migration);await migrateDriverOrderPush(migration);await migrateTransactionalMail(migration);
 const [company,restaurant,other,owner,d1,d2,d3,order,pickup,pending,foreign,review]=Array.from({length:12},randomUUID);
 const tokens=['a','b','c','d'].map(c=>c.repeat(64));
 await db.query("INSERT INTO restaurants VALUES($1,$2,'A'),($3,$3,'B')",[restaurant,company,other]);
 await db.query("INSERT INTO users VALUES($1,$2,'owner','active',false)",[owner,company]);
 await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[owner,hash(tokens[0])]);
 for(const [idx,d] of [d1,d2,d3].entries()){
  await db.query("INSERT INTO driver_accounts(id,restaurant_id,email,display_name,active) VALUES($1,$2,$3,'Driver',true)",[d,idx===2?other:restaurant,'d'+idx+'@example.test']);
  await db.query("INSERT INTO driver_sessions VALUES($1,$2,now()+interval '1 hour')",[hash(tokens[idx+1]),d]);
 }
 const env={VAPID_PUBLIC_KEY:'public',VAPID_PRIVATE_KEY:'private'};
 const posSent=[],driverSent=[];
 const posPush=createDeliveryOrderPush(db,{env,send:async(s,p)=>posSent.push(JSON.parse(p))});
 const push=createDriverOrderPush(db,{env,send:async(s,p)=>driverSent.push({endpoint:s.endpoint,...JSON.parse(p)})});
 await db.query("INSERT INTO delivery_push_subscriptions(endpoint,restaurant_id,token_hash,subscription) VALUES($1,$2,$3,$4)",[sub('pos').endpoint,restaurant,hash(tokens[0]),JSON.stringify(sub('pos'))]);
 // Avoid advisory locks in embedded PG; insert the same session-scoped subscriptions directly.
 for(let i=1;i<=3;i++)await db.query("INSERT INTO driver_push_subscriptions VALUES($1,$2,$3)",[sub('d'+i).endpoint,hash(tokens[i]),JSON.stringify(sub('d'+i))]);
 for(const [id,rid,cid,mode,state,status] of [[order,restaurant,company,'delivery','paid','test_paid'],[pickup,restaurant,company,'pickup','paid','test_paid'],[pending,restaurant,company,'delivery','open','test_paid'],[foreign,other,other,'delivery','paid','test_paid'],[review,restaurant,company,'delivery','paid','payment_review']]){
  await db.query("INSERT INTO orders(id,restaurant_id,source,status,pickup_number,qr_service_mode) VALUES($1,$2,'shop_pickup_test',$3,88,'restaurant')",[id,rid,status]);
  await db.query("INSERT INTO delivery_checkout_intents(pos_order_id,restaurant_id,company_id,state,quote) VALUES($1,$2,$3,$4,$5)",[id,rid,cid,state,JSON.stringify({mode,paymentMode:'test',address:{street:'Teststraße 1'}})]);
 }
 const req=Readable.from([]);Object.assign(req,{method:'GET',url:'/api/v1/pos/delivery-push?restaurantId='+restaurant,headers:{authorization:'Bearer '+tokens[0]}});
 const res={writeHead(status){this.status=status;},end(raw){this.data=JSON.parse(raw);}};
 await posPush.handle(req,res);assert.equal(res.status,200);assert.deepEqual(new Set(res.data.pending),new Set([order,pickup]));
 await posPush.tick();assert.equal(posSent.length,2);assert.ok(posSent.every(x=>x.title.includes('Test')));
 await posPush.tick();assert.equal(posSent.length,2);
 const mine=i=>db.transaction(tx=>myDriverOrders(tx,tokens[i]));
 for(const i of [1,2]){const rows=(await mine(i)).orders;assert.equal(rows.length,1);assert.equal(rows[0].id,order);assert.equal(rows[0].state,'available');assert.equal(rows[0].test,true);assert.equal(rows[0].destination,undefined);}
 assert.deepEqual((await mine(3)).orders.map(o=>o.id),[foreign]);
 await push.tick();assert.equal(driverSent.filter(x=>x.orderId===order).length,2);assert.ok(driverSent.every(x=>![pickup,pending,review].includes(x.orderId)));await push.tick();assert.equal(driverSent.length,3);
 const claim=i=>db.transaction(tx=>claimDriverOrder(tx,{sessionToken:tokens[i],orderId:order}));
 await assert.rejects(claim(3),{status:404});const accepted=await claim(1);assert.equal(accepted.state,'accepted');assert.deepEqual(await claim(1),accepted);await assert.rejects(claim(2),{status:409});
 assert.deepEqual((await mine(2)).orders,[]);assert.equal((await mine(1)).orders[0].destination[1],'Teststraße 1');
 const move=(revision,state)=>db.transaction(tx=>advanceDriverOrder(tx,{sessionToken:tokens[1],orderId:order,revision,state}));
 await assert.rejects(move(1,'dispatched'),{status:409});
 await db.query('UPDATE orders SET qr_ready_at=now() WHERE id=$1',[order]);await push.tick();assert.equal(driverSent.filter(x=>x.orderId===order&&x.event==='ready').length,1);
 await move(1,'dispatched');await move(2,'delivered');assert.deepEqual((await mine(1)).orders,[]);
 const history=await driverHistory(db,tokens[1]);assert.equal(history[0].id,order);assert.equal(history[0].test,true);assert.equal(history[0].paid,true);
 const stored=(await db.query('SELECT * FROM orders WHERE id=$1',[order])).rows[0];assert.equal(stored.status,'test_paid');assert.ok(stored.driver_dispatched_at);assert.ok(stored.pickup_collected_at);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM payments')).rows[0].n,0);assert.equal((await db.query('SELECT count(*)::int AS n FROM receipts')).rows[0].n,0);
 const mail=()=>db.transaction(tx=>inviteDriver(tx,{ownerToken:tokens[0],restaurantId:restaurant,email:'d0@example.test',delivery:'install'}));
 assert.equal((await mail()).mailStatus,'queued');await mail();assert.equal((await db.query("SELECT count(*)::int AS n FROM transactional_mail WHERE starts_with(dedupe_key,'driver-install:')")).rows[0].n,1);
 await assert.rejects(db.transaction(tx=>inviteDriver(tx,{ownerToken:tokens[0],restaurantId:other,email:'d2@example.test',delivery:'install'})),{status:403});
 }finally{await db.close();}
});
