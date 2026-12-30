import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {migrateDriverAccess,inviteDriver,driverPersonnelLink} from '../driver-access.js';
import {migrateTransactionalMail} from '../transactional-mail.js';
import {migrateDriverDispatch,myDriverOrders,claimDriverOrder,advanceDriverOrder} from '../driver-dispatch.js';
import {createDeliveryOrderPush,migrateDeliveryOrderPush} from '../delivery-order-push.js';
import {createDriverOrderPush,migrateDriverOrderPush} from '../driver-order-push.js';
import {driverHistory,driverSchedules,saveDriverLocation,driverLocation} from '../driver-views.js';
import {driverRoute} from '../driver-navigation.js';
import {driverTour,customerDriverTracking,orderTour} from '../driver-tour.js';
import {saveDriverFeedback,dispatchOverview,driverHome} from '../driver-dispatch.js';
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
  await db.query("INSERT INTO delivery_checkout_intents(pos_order_id,restaurant_id,company_id,state,quote) VALUES($1,$2,$3,$4,$5)",[id,rid,cid,state,JSON.stringify({mode,paymentMode:'test',address:{street:'Teststraße 1',recipient:'Test Kunde',city:'Berlin'},postcode:'10551',deliveryPoint:{latitude:52.52,longitude:13.4}})]);
 }
 const req=Readable.from([]);Object.assign(req,{method:'GET',url:'/api/v1/pos/delivery-push?restaurantId='+restaurant,headers:{authorization:'Bearer '+tokens[0]}});
 const res={writeHead(status){this.status=status;},end(raw){this.data=JSON.parse(raw);}};
 await posPush.handle(req,res);assert.equal(res.status,200);assert.deepEqual(new Set(res.data.pending),new Set([order,pickup]));
 await posPush.tick();assert.equal(posSent.length,2);assert.ok(posSent.every(x=>x.title.includes('Test')));
 await posPush.tick();assert.equal(posSent.length,2);
 const mine=i=>db.transaction(tx=>myDriverOrders(tx,tokens[i]));
 for(const i of [1,2]){const rows=(await mine(i)).orders;assert.equal(rows.length,1);assert.equal(rows[0].id,order);assert.equal(rows[0].state,'available');assert.equal(rows[0].test,true);assert.equal(rows[0].destination,undefined);assert.equal(rows[0].destinationPoint,undefined);}
 assert.deepEqual((await mine(3)).orders.map(o=>o.id),[foreign]);
 await db.query("UPDATE driver_sessions SET expires_at=now()-interval '1 hour' WHERE token_hash=$1",[hash(tokens[2])]);await assert.rejects(mine(2),{status:401});
 await db.query("UPDATE orders SET created_at=now()-interval '2 hours' WHERE id=$1",[order]);
 await push.tick();assert.equal(driverSent.filter(x=>x.orderId===order).length,2);assert.ok(driverSent.every(x=>![pickup,pending,review].includes(x.orderId)));await push.tick();assert.equal(driverSent.length,3);
 await db.query("UPDATE driver_sessions SET expires_at=now()+interval '1 hour' WHERE token_hash=$1",[hash(tokens[2])]);
 // One actual server-scheduled diagnostic, not a local browser timer. The caller
 // can neither select another driver's device nor acknowledge their signal.
 assert.equal((await db.transaction(tx=>driverHome(tx,tokens[1]))).name,'A');
 assert.equal((await db.transaction(tx=>driverHome(tx,tokens[3]))).name,'B');
 await assert.rejects(db.transaction(tx=>driverHome(tx,'f'.repeat(64))),{status:401});
 await assert.rejects(db.transaction(tx=>push.scheduleTest(tx,tokens[1],sub('d2').endpoint)),{status:409});
 const diagnostic=await db.transaction(tx=>push.scheduleTest(tx,tokens[1],sub('d1').endpoint));
 await assert.rejects(db.transaction(tx=>push.scheduleTest(tx,tokens[1],sub('d1').endpoint)),{status:429});
 await assert.rejects(db.transaction(tx=>push.testReceipt(tx,tokens[1],diagnostic.id)),{status:404});
 await assert.rejects(db.transaction(tx=>push.testStatus(tx,tokens[2],diagnostic.id)),{status:404});
 await push.tick();assert.equal(driverSent.filter(x=>x.event==='test').length,0);
 await db.query("UPDATE driver_push_tests SET due_at=now()-interval '1 second' WHERE id=$1",[diagnostic.id]);
 await push.tick();const sent=driverSent.filter(x=>x.event==='test');assert.equal(sent.length,1);assert.equal(sent[0].endpoint,sub('d1').endpoint);assert.equal(sent[0].testId,diagnostic.id);
 const status=await db.transaction(tx=>push.testStatus(tx,tokens[1],diagnostic.id));assert.equal(status.state,'sent');assert.ok(status.sent_at);assert.equal(status.received_at,null);
 await assert.rejects(db.transaction(tx=>push.testReceipt(tx,tokens[2],diagnostic.id)),{status:404});
 assert.equal((await db.transaction(tx=>push.testReceipt(tx,tokens[1],diagnostic.id))).received,true);
 assert.ok((await db.transaction(tx=>push.testStatus(tx,tokens[1],diagnostic.id))).received_at);
 await push.tick();assert.equal(driverSent.filter(x=>x.event==='test').length,1);

 const claim=i=>db.transaction(tx=>claimDriverOrder(tx,{sessionToken:tokens[i],orderId:order}));
 await assert.rejects(claim(3),{status:404});const accepted=await claim(1);assert.equal(accepted.state,'accepted');assert.deepEqual(await claim(1),accepted);await assert.rejects(claim(2),{status:409});
 assert.deepEqual((await mine(2)).orders,[]);assert.equal((await mine(1)).orders[0].destination[1],'Teststraße 1');
 assert.deepEqual((await mine(1)).orders[0].destinationPoint,{latitude:52.52,longitude:13.4});
 await assert.rejects(driverRoute(db,tokens[2],{orderId:order}),{status:404});
 const routed=await driverRoute(db,tokens[1],{orderId:order,origin:{latitude:52.51,longitude:13.39}},async url=>{assert.match(url,/router\.project-osrm\.org/);assert(!url.includes('Kunde'));return{ok:true,json:async()=>({routes:[{duration:120,distance:1200,geometry:{coordinates:[[13.39,52.51],[13.4,52.52]]},legs:[]}]})};});
 assert.equal(routed.route.geometry.coordinates.length,2);
 await saveDriverLocation(db,tokens[1],{latitude:52.51,longitude:13.39,accuracy:10});assert.equal((await driverLocation(db,tokens[1])).latitude,52.51);
 await assert.rejects(driverLocation(db,'f'.repeat(64)),{status:401});
 const move=(revision,state)=>db.transaction(tx=>advanceDriverOrder(tx,{sessionToken:tokens[1],orderId:order,revision,state}));
 await assert.rejects(move(1,'dispatched'),{status:409});
 await db.query('UPDATE orders SET qr_ready_at=now() WHERE id=$1',[order]);await push.tick();assert.equal(driverSent.filter(x=>x.orderId===order&&x.event==='ready').length,1);
 await move(1,'dispatched');
 // Real embedded PostgreSQL: route from fresh GPS, numbered own stops and return to home.
 const second=randomUUID();
 await db.exec("CREATE TABLE pos_delivery_catalog(restaurant_id uuid PRIMARY KEY,settings jsonb)");
 await db.query("INSERT INTO pos_delivery_catalog VALUES($1,$2)",[restaurant,JSON.stringify({deliveryArea:{latitude:52.50,longitude:13.38}})]);
 await db.query("INSERT INTO orders(id,restaurant_id,source,status,pickup_number,qr_service_mode,qr_ready_at) VALUES($1,$2,'shop_pickup_test','test_paid',89,'restaurant',now())",[second,restaurant]);
 await db.query("INSERT INTO delivery_checkout_intents(pos_order_id,restaurant_id,company_id,state,quote) VALUES($1,$2,$3,'paid',$4)",[second,restaurant,company,JSON.stringify({mode:'delivery',paymentMode:'test',address:{street:'Teststraße 2',recipient:'Test Kunde 2',city:'Berlin'},postcode:'10551',deliveryPoint:{latitude:52.511,longitude:13.39}})]);
 await db.transaction(tx=>claimDriverOrder(tx,{sessionToken:tokens[1],orderId:second}));
 await db.transaction(tx=>advanceDriverOrder(tx,{sessionToken:tokens[1],orderId:second,revision:1,state:'dispatched'}));
 const fetcher=async url=>{assert.match(url,/router\.project-osrm\.org/);assert(!url.includes('Test'));const coordinates=url.split('/driving/')[1].split('?')[0].split(';').map(p=>p.split(',').map(Number));assert.deepEqual(coordinates.at(-1),[13.38,52.50]);return{ok:true,json:async()=>({routes:[{duration:coordinates.length*60,distance:1200,geometry:{coordinates},legs:coordinates.slice(1).map(()=>({duration:60,distance:400,steps:[]}))}]})};};
 const origin={latitude:52.51,longitude:13.39,accuracy:10};
 const tour=await driverTour(db,tokens[1],{origin,share:true},fetcher);
 assert.deepEqual(tour.stops.map(o=>o.id),[second,order]);assert.equal(tour.stops[1].etaSeconds,120);assert.equal(tour.home.latitude,52.5);
 assert.equal((await customerDriverTracking(db,restaurant,second)).position.latitude,52.51);
 assert.equal((await customerDriverTracking(db,restaurant,order)).position,null);
 assert.equal(await customerDriverTracking(db,other,order),null);
 assert.equal(await customerDriverTracking(db,other,foreign),null);
 const manual=await driverTour(db,tokens[1],{origin,orderIds:[foreign,order],share:true},fetcher);
 assert.deepEqual(manual.stops.map(o=>o.id),[order,second]);assert.ok((await customerDriverTracking(db,restaurant,order)).position);
 await assert.rejects(saveDriverFeedback(db,tokens[2],{orderId:order,outcome:'present',tone:'friendly'}),{status:404});
 await assert.rejects(saveDriverFeedback(db,tokens[1],{orderId:order,outcome:'unknown',tone:'friendly'}),{status:400});
 await saveDriverFeedback(db,tokens[1],{orderId:order,outcome:'present',tone:'friendly'});
 const overview=await db.transaction(tx=>dispatchOverview(tx,{ownerToken:tokens[0],restaurantId:restaurant}));assert.equal(overview.feedback[0].contact_tone,'friendly');assert.equal(overview.drivers.find(d=>d.id===d1).location.latitude,52.51);
 await db.query("UPDATE driver_tour_tracking SET updated_at=now()-interval '6 minutes' WHERE driver_id=$1",[d1]);assert.equal(await customerDriverTracking(db,restaurant,order),null);
 await driverTour(db,tokens[1],{origin,share:true},fetcher);
 await move(2,'delivered');assert.equal(await customerDriverTracking(db,restaurant,order),null);
 await db.transaction(tx=>advanceDriverOrder(tx,{sessionToken:tokens[1],orderId:second,revision:2,state:'delivered'}));
 const homeOnly=await driverTour(db,tokens[1],{origin,share:true},fetcher);assert.equal(homeOnly.stops.length,0);assert.ok(homeOnly.route);assert.deepEqual((await mine(1)).orders,[]);
 const history=await driverHistory(db,tokens[1]);const completed=history.find(o=>o.id===order);assert.equal(completed.test,true);assert.equal(completed.paid,true);assert.equal(completed.contact_outcome,'present');
 const stored=(await db.query('SELECT * FROM orders WHERE id=$1',[order])).rows[0];assert.equal(stored.status,'test_paid');assert.ok(stored.driver_dispatched_at);assert.ok(stored.pickup_collected_at);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM payments')).rows[0].n,0);assert.equal((await db.query('SELECT count(*)::int AS n FROM receipts')).rows[0].n,0);
 const mail=()=>db.transaction(tx=>inviteDriver(tx,{ownerToken:tokens[0],restaurantId:restaurant,email:'d0@example.test',delivery:'install'}));
 assert.equal((await mail()).mailStatus,'queued');await mail();assert.equal((await db.query("SELECT count(*)::int AS n FROM transactional_mail WHERE starts_with(dedupe_key,'driver-install:')")).rows[0].n,1);
 await assert.rejects(db.transaction(tx=>inviteDriver(tx,{ownerToken:tokens[0],restaurantId:other,email:'d2@example.test',delivery:'install'})),{status:403});
 }finally{await db.close();}
});

test('driver profile reports only the uniquely linked active employee of the same restaurant',async()=>{
 const db=new PGlite();try{
 await db.exec(`CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text);
 CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,email text,status text,role text,must_change_password boolean);
 CREATE TABLE sessions(user_id uuid,token_hash text PRIMARY KEY,expires_at timestamptz);
 CREATE TABLE personnel_unlocks(token_hash text PRIMARY KEY,session_hash text,user_id uuid,expires_at timestamptz);
 CREATE TABLE employees(id uuid PRIMARY KEY,restaurant_id uuid,user_id uuid,display_name text,role text,active boolean);
 CREATE TABLE waiter_schedules(id uuid PRIMARY KEY,restaurant_id uuid,employee_id uuid,starts_at timestamptz,ends_at timestamptz,coverage_state text);
 CREATE TABLE personnel_time_entries(id uuid PRIMARY KEY,restaurant_id uuid,employee_id uuid,action text,recorded_at timestamptz,effective_at timestamptz,correction_reason text);`);
 await migrateDriverAccess({query:s=>db.exec(s)});
 const [company,restaurant,otherCompany,otherRestaurant,user,foreignUser,employee,foreignEmployee,driver,unlinked,duplicate]=Array.from({length:11},randomUUID);
 const token='a'.repeat(64),otherToken='b'.repeat(64),email='driver@example.test';
 await db.query("INSERT INTO restaurants VALUES($1,$2,'A'),($3,$4,'B')",[restaurant,company,otherRestaurant,otherCompany]);
 await db.query("INSERT INTO users(id,company_id,email,status) VALUES($1,$2,$3,'active'),($4,$5,$3,'active')",[user,company,email,foreignUser,otherCompany]);
 await db.query("INSERT INTO employees VALUES($1,$2,$3,'Own','waiter',true),($4,$5,$6,'Foreign','waiter',true)",[employee,restaurant,user,foreignEmployee,otherRestaurant,foreignUser]);
 await db.query("INSERT INTO driver_accounts(id,restaurant_id,email,display_name,active) VALUES($1,$2,$3,'Driver',true),($4,$2,'unlinked@example.test','Unlinked',true)",[driver,restaurant,email,unlinked]);
 await db.query("INSERT INTO driver_sessions VALUES($1,$2,now()+interval '1 hour'),($3,$4,now()+interval '1 hour')",[hash(token),driver,hash(otherToken),unlinked]);
 const shift=randomUUID();
 await db.query("INSERT INTO waiter_schedules VALUES($1,$2,$3,now()+interval '1 day',now()+interval '1 day 4 hours','planned'),(gen_random_uuid(),$4,$5,now()+interval '1 day',now()+interval '1 day 8 hours','planned')",[shift,restaurant,employee,otherRestaurant,foreignEmployee]);
 for(const [rid,e,hours] of [[restaurant,employee,4],[otherRestaurant,foreignEmployee,8]]){
  await db.query("INSERT INTO personnel_time_entries VALUES(gen_random_uuid(),$1,$2,'start','2025-01-03T08:00:00Z','2025-01-03T08:00:00Z',NULL),(gen_random_uuid(),$1,$2,'end','2025-01-03T08:00:00Z'::timestamptz+($3::int*interval '1 hour'),'2025-01-03T08:00:00Z'::timestamptz+($3::int*interval '1 hour'),NULL)",[rid,e,hours]);
 }
 const report=t=>db.transaction(tx=>driverSchedules(tx,t,'2025-01'));
 const own=await report(token);assert.equal(own.personnelLinked,true);assert.deepEqual(own.shifts.map(s=>s.id),[shift]);assert.equal(own.attendance.totals[0].workMinutes,240);
 assert.equal(own.attendance.shifts.length,1);assert.equal(own.attendance.totals[0].employeeId,employee);
 const none=await report(otherToken);assert.equal(none.personnelLinked,false);assert.equal(none.attendance,null);assert.deepEqual(none.shifts,[]);
 await db.query("INSERT INTO employees VALUES($1,$2,$3,'Duplicate','waiter',true)",[duplicate,restaurant,user]);
 assert.equal((await report(token)).attendance,null);await assert.rejects(report('c'.repeat(64)),{status:401});
 const owner=randomUUID(),ownerToken='d'.repeat(64),unlockToken='e'.repeat(64);
 await db.query("INSERT INTO users VALUES($1,$2,'owner@example.test','active','owner',false)",[owner,company]);
 await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[owner,hash(ownerToken)]);
 await db.query("INSERT INTO personnel_unlocks VALUES($1,$2,$3,now()+interval '1 hour')",[hash(unlockToken),hash(ownerToken),owner]);
 const link=(employeeId,grant=unlockToken)=>db.transaction(tx=>driverPersonnelLink(tx,{restaurantId:restaurant,driverId:unlinked,ownerToken,unlockToken:grant,employeeId}));
 await assert.rejects(link(employee,'f'.repeat(64)),{status:403});
 await assert.rejects(link(foreignEmployee),{status:404});
 assert.equal((await link(employee)).employeeId,employee);
 assert.deepEqual((await report(otherToken)).shifts.map(s=>s.id),[shift]);
 await link(null);assert.equal((await report(otherToken)).personnelLinked,false);
 }finally{await db.close();}
});
