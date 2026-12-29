import {providerRefund,reconcileRefunds} from './mollie-refund-command.js';
import {handleCreditNotes} from "./mollie-credits.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {randomUUID,createHash} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import pg from 'pg';
import {migratePosDeliveryCatalog,handlePosDeliveryCatalog} from './pos-delivery-catalog.js';
import {migrateDeliveryCommission} from './delivery-commission.js';
import {migrateDeliveryCommissionLedger} from './delivery-commission-ledger.js';
import {migrateDeliveryCheckout} from './delivery-checkout-store.js';
import {resolveDeliveryAddress} from './delivery-address-proof.js';
import {createDeliveryCheckoutRuntime} from './delivery-checkout-http.js';
import {createDeliveryOnlineRelease} from './delivery-online-release.js';
import {quoteDeliveryCheckout,deliveryCheckoutInput} from './delivery-checkout-quote.js';
import {createMarketplaceConnections,migrateMarketplaceConnections} from './shop-mollie-marketplace-connection.js';

async function fixture({restaurantId}={}){
 let pool,cleanup,exec;
 if(process.env.DELIVERY_COMMISSION_TEST_DATABASE_URL){
  const root=new pg.Pool({connectionString:process.env.DELIVERY_COMMISSION_TEST_DATABASE_URL}),schema='delivery_checkout_'+randomUUID().replaceAll('-','');
  await root.query('CREATE SCHEMA '+schema);pool=new pg.Pool({connectionString:process.env.DELIVERY_COMMISSION_TEST_DATABASE_URL,options:'-c search_path='+schema});
  exec=sql=>pool.query(sql);cleanup=async()=>{await pool.end();await root.query('DROP SCHEMA '+schema+' CASCADE');await root.end();};
 }else{const db=new PGlite();pool={query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release(){}})};exec=sql=>db.exec(sql);cleanup=()=>db.close();}
 await exec(`
 CREATE TABLE companies(id uuid PRIMARY KEY,name text);
 CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid REFERENCES companies(id),name text);
 CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);
 CREATE TABLE sessions(user_id uuid,token_hash text,expires_at timestamptz);
 CREATE TABLE categories(id uuid PRIMARY KEY,restaurant_id uuid,name text,active boolean,sort_order int);
 CREATE TABLE products(id uuid PRIMARY KEY,restaurant_id uuid,category_id uuid,name text,description text,price_cents int,tax_rate numeric,active boolean,ai_stock_available boolean,image_url text);
 CREATE TABLE pos_deposit_rules(product_id uuid PRIMARY KEY,amount_cents int,units int,label text,tax_rate numeric);
 CREATE TABLE orders(id uuid PRIMARY KEY,restaurant_id uuid,source text,status text,total_cents int,guest_request_id uuid,qr_service_mode text,guest_email text,
 created_at timestamptz DEFAULT now(),closed_at timestamptz,pickup_number bigint,qr_ready_at timestamptz,pickup_collected_at timestamptz);
 CREATE TABLE order_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,product_id uuid,product_name_snapshot text,unit_price_cents int,tax_rate_snapshot numeric,quantity int);
 CREATE TABLE payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,method text,amount_cents int);
 CREATE TABLE receipts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid UNIQUE,receipt_number text,merchant_snapshot jsonb);
 CREATE TABLE pos_deposit_lines(order_id uuid,product_id uuid,label text,unit_cents int,tax_rate numeric,quantity int);
 CREATE TABLE company_billing_profiles(company_id uuid PRIMARY KEY,company_name text,street text,postal_code text,city text,vat_id text);
 CREATE TABLE delivery_mollie_connections(seller_company_id uuid PRIMARY KEY,connection_id uuid,status text,merchant_id text,profile_id text);
 CREATE SEQUENCE receipt_number_seq;
 `);
 await migratePosDeliveryCatalog(pool);await migrateDeliveryCommission(pool);await migrateDeliveryCommissionLedger(pool);await migrateDeliveryCheckout(pool);await migrateDeliveryCheckout(pool);
 const [company,randomRestaurant,group,product,second,owner,connection]=Array.from({length:7},randomUUID);
 const restaurant=restaurantId||randomRestaurant;
 await pool.query("INSERT INTO companies VALUES($1,'Betrieb')",[company]);
 await pool.query("INSERT INTO restaurants VALUES($1,$2,'Restaurant')",[restaurant,company]);
 await pool.query("INSERT INTO categories VALUES($1,$2,'Speisen',true,1)",[group,restaurant]);
 await pool.query("INSERT INTO products VALUES($1,$2,$3,'Artikel',NULL,1234,7,true,true,NULL),($4,$2,$3,'Zweiter Artikel',NULL,567,19,true,true,NULL)",[product,restaurant,group,second]);
 await pool.query("INSERT INTO pos_deposit_rules VALUES($1,25,2,'Flasche',19)",[product]);
 await pool.query("INSERT INTO users VALUES($1,$2,'owner','active',false)",[owner,company]);
 await pool.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 day')",[owner,createHash('sha256').update('owner-fixture').digest('hex')]);
 await pool.query("INSERT INTO delivery_mollie_connections VALUES($1,$2,'verified','org_fixture','pfl_fixture')",[company,connection]);
 const settings={enabled:true,pickup:true,delivery:true,category:'essen',postcode:'10551',zones:['10551'],items:{},groups:{[group]:'both'},feeCents:100,deliveryTaxRate:19,minimumCents:1000,minutes:20};
 await pool.query('INSERT INTO pos_delivery_catalog VALUES($1,$2,1)',[restaurant,settings]);
 const cookie='ab'.repeat(32),email='buyer@example.test';
 await pool.query("INSERT INTO storefront_customer_sessions VALUES($1,$2,now()+interval '1 day')",[createHash('sha256').update(cookie).digest('hex'),email]);
 const input={requestId:randomUUID(),restaurantId:restaurant,mode:'delivery',postcode:'10551',items:[{id:product,qty:2}],expectedTotalCents:2668,
  address:{recipient:'Käufer',street:'Stromstraße 56',city:'Berlin'},deliveryPoint:{latitude:0,longitude:0}};
 const binding={kind:'mollie-oauth',status:'verified',sellerCompanyId:company,connectionId:connection,merchantId:'org_fixture',profileId:'pfl_fixture'};
 let ready=true,status='open',createCount=0,lost=false,providerFailure=false,addressFailure=false,proofChange={};
 const connections={configured:true,livePaymentReadiness:async()=>({providerPaymentReadiness:ready?'provider_ready':'not_confirmed'}),loadConnection:async()=>binding};
 let runtime;
 async function proof(id){const order=await runtime.store.loadApprovedOrder(id,'read');return {paymentId:'tr_'+id.replaceAll('-',''),status,mode:order.mode,merchantId:'org_fixture',amountCents:order.amountCents,currency:'EUR',
  checkoutUrl:['open','pending','authorized'].includes(status)?'https://checkout.mollie.com/fixture':null,paidVerified:status==='paid',paidAt:'2026-12-15T12:00:00Z',...proofChange};}
 const adapter={createPayment:async id=>{createCount++;if(providerFailure)throw Object.assign(Error('LIVE_PROVIDER_UNCERTAIN'),{providerStatus:422,providerDetail:'fixture-private-provider-detail'});if(lost)throw Error('NETWORK_LOST');return proof(id);},readPayment:proof,recoverPayment:proof};
 runtime=createDeliveryCheckoutRuntime(pool,{connections,adapter,verifyAddress:async(address,postcode)=>addressFailure?resolveDeliveryAddress(address,postcode,{fetcher:async()=>{throw Error('offline');}}):({latitude:52.53,longitude:13.34})});
 const release=createDeliveryOnlineRelease(pool,{connections,publicOrigin:'https://bringness.de'});
 async function call(path,{body,method=body?'POST':'GET',headers={},customer=true,handler=runtime.handle,form=false}={}){
  const req=Readable.from(body?[form?body:JSON.stringify(body)]:[]);Object.assign(req,{url:path,method,headers:{origin:'https://bringness.de',
   ...(body?{'content-type':form?'application/x-www-form-urlencoded':'application/json'}:{}),...(customer?{cookie:'__Host-bringness-customer='+cookie}:{}),...headers}});
  let result;const res={writeHead(status){result={status}},end(data){result.data=JSON.parse(data)}};
  await handler(req,res);return result;
 }
 await pool.query('CREATE TABLE personnel_unlocks(token_hash text,session_hash text,user_id uuid,expires_at timestamptz)');
 await pool.query("INSERT INTO personnel_unlocks SELECT $1,token_hash,user_id,expires_at FROM sessions",[createHash('sha256').update('release-pin').digest('hex')]);
 const ownerUrl='/api/v1/pos/delivery/online?restaurantId='+restaurant;
 async function enable(mode='live'){return call(ownerUrl,{method:'PUT',body:{active:true,revision:0,confirm:true,mode},headers:{authorization:'Bearer owner-fixture','x-personnel-unlock':'release-pin'},handler:release});}
 async function wake(id){await pool.query('UPDATE delivery_checkout_intents SET next_check_at=clock_timestamp() WHERE id=$1',[id]);}
 return {pool,exec,cleanup,input,runtime,release,call,enable,wake,ownerUrl,settings,restaurant,product,second,company,binding,cookie,email,
  changes:value=>{if('ready'in value)ready=value.ready;if('status'in value)status=value.status;if('lost'in value)lost=value.lost;if('providerFailure'in value)providerFailure=value.providerFailure;if('addressFailure'in value)addressFailure=value.addressFailure;if('proof'in value)proofChange=value.proof;},creates:()=>createCount};
}

test('merchant activation is explicit, provider-gated, tenant-bound and revision checked',async()=>{
 const f=await fixture();try{
  assert.equal((await f.call(f.ownerUrl,{handler:f.release,customer:false})).status,401);
  f.changes({ready:false});assert.equal((await f.enable()).status,409);
  f.changes({ready:true});const active=await f.enable();assert.equal(active.status,200);assert.equal(active.data.active,true);
  assert.equal((await f.enable()).status,409);
  assert.equal((await f.call(f.ownerUrl,{handler:f.release,method:'PUT',body:{active:false,revision:1,confirm:true},headers:{authorization:'Bearer owner-fixture',origin:'https://evil.example'}})).status,403);
  for(const pin of [undefined,'invalid']){
   const denied=await f.call(f.ownerUrl,{handler:f.release,method:'PUT',body:{active:false,revision:1,confirm:true},headers:{authorization:'Bearer owner-fixture','x-personnel-unlock':pin}});
   assert.equal(denied.status,403);
  }
  const disabled=await f.call(f.ownerUrl,{handler:f.release,method:'PUT',body:{active:false,revision:1,confirm:true},headers:{authorization:'Bearer owner-fixture','x-personnel-unlock':'release-pin'}});
  assert.equal(disabled.data.active,false);assert.equal(disabled.data.revision,2);
 }finally{await f.cleanup();}
});

test('real checkout creates one provider payment and atomically posts order, payment, receipt and zero commission',async()=>{
 const f=await fixture();try{
  assert.equal((await f.call('/api/v1/delivery-portal/checkout',{body:f.input})).status,409);
  await f.enable();
  assert.equal((await f.call('/api/v1/delivery-portal/checkout',{body:f.input,customer:false})).status,401);
  const created=await f.call('/api/v1/delivery-portal/checkout',{body:f.input});
  assert.equal(created.status,200);assert.equal(created.data.status,'open');assert.match(created.data.checkoutUrl,/checkout.mollie.com/);
  const id=created.data.intentId;
  const repeat=await f.call('/api/v1/delivery-portal/checkout',{body:f.input});assert.equal(repeat.data.intentId,id);assert.equal(f.creates(),1);
  assert.equal((await f.call('/api/v1/delivery-portal/checkout',{body:{...f.input,expectedTotalCents:1}})).status,409);
  const newKey=await f.call('/api/v1/delivery-portal/checkout',{body:{...f.input,requestId:randomUUID()}});
  assert.equal(newKey.status,409);assert.equal(newKey.data.resumeIntentId,id);assert.equal(f.creates(),1);
  const ledger=(await f.pool.query('SELECT snapshot FROM delivery_commission_orders WHERE order_id=$1',[id])).rows[0];
  assert.equal(ledger.snapshot.rateBps,0);assert.equal(ledger.snapshot.goodsNetCents,2307);
  f.changes({status:'paid'});
  const notify=await f.call('/api/v1/delivery-portal/payment-notification',{body:'id=tr_'+id.replaceAll('-',''),form:true,customer:false});assert.equal(notify.status,200);
  const paid=await f.call('/api/v1/delivery-portal/payment-status',{headers:{authorization:'Bearer '+id}});
  assert.equal(paid.data.status,'paid');assert.equal(paid.data.orderId,id);
  const inbox='/api/v1/pos/delivery-orders?restaurantId='+f.restaurant;
  assert.equal((await f.call(inbox,{customer:false})).status,401);
  assert.equal((await f.call('/api/v1/pos/delivery-orders?restaurantId='+randomUUID(),{headers:{authorization:'Bearer owner-fixture'}})).status,404);
  const received=await f.call(inbox,{headers:{authorization:'Bearer owner-fixture'}});
  assert.equal(received.status,200);assert.equal(received.data.orders.length,1);assert.equal(received.data.orders[0].id,id);
  assert.equal(received.data.orders[0].payment_status,'paid');assert.equal(received.data.orders[0].customer_address.street,'Stromstraße 56');assert(received.data.orders[0].items.length);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n,1);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM payments')).rows[0].n,1);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM receipts')).rows[0].n,1);
  assert.equal((await f.pool.query('SELECT sum(unit_price_cents*quantity)::int AS n FROM order_items')).rows[0].n,2668);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM delivery_commission_entries')).rows[0].n,0);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM delivery_commission_collections')).rows[0].n,0);
  await f.wake(id);await f.runtime.reconcile(id);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM receipts')).rows[0].n,1);
  const path='/api/v1/pos/delivery-orders/'+id+'/fulfillment';
  assert.equal((await f.call(path,{body:{status:'details'},headers:{authorization:'Bearer owner-fixture'}})).status,400);
  const detail=await f.call(path.replace('/fulfillment',''),{headers:{authorization:'Bearer owner-fixture'}});assert.equal(detail.data.address.street,'Stromstraße 56');
  assert.equal((await f.call(path,{body:{status:'complete'},headers:{authorization:'Bearer owner-fixture'}})).status,409);
  assert.equal((await f.call(path,{body:{status:'ready'},headers:{authorization:'Bearer owner-fixture'}})).status,200);
  assert.equal((await f.call(path,{body:{status:'complete'},headers:{authorization:'Bearer owner-fixture'}})).status,200);
  assert.equal((await f.runtime.store.status(id,f.email)).fulfillmentStatus,'delivered');
  await assert.rejects(f.runtime.store.status(id,'other@example.test'),/nicht gefunden/);
 }finally{await f.cleanup();}
});

test('lost creation response recovers the existing payment, including after its idempotency window, without creating again',async()=>{
 const f=await fixture();try{
  await f.enable();f.changes({lost:true});
  const first=await f.call('/api/v1/delivery-portal/checkout',{body:f.input});assert.equal(first.data.status,'uncertain');assert.equal(f.creates(),1);
  const id=first.data.intentId;
  await f.pool.query("UPDATE delivery_checkout_intents SET created_at=clock_timestamp()-interval '2 hours',next_check_at=clock_timestamp() WHERE id=$1",[id]);
  f.changes({status:'paid'});await f.runtime.reconcile(id);
  assert.equal((await f.runtime.store.status(id,f.email)).status,'paid');assert.equal(f.creates(),1);
 }finally{await f.cleanup();}
});

test('duplicate request cannot recover or replace a reservation before its first creation claim',async()=>{
 const f=await fixture();try{
  await f.enable();
  const reserved=await f.runtime.store.reserve(f.email,f.input);assert.equal(reserved.fresh,true);
  const duplicate=await f.call('/api/v1/delivery-portal/checkout',{body:f.input});
  assert.equal(duplicate.data.status,'creating');assert.equal(f.creates(),0);
  await f.runtime.reconcile(reserved.row.id,{fresh:true});
  assert.equal(f.creates(),1);assert.equal((await f.runtime.store.status(reserved.row.id,f.email)).status,'open');
 }finally{await f.cleanup();}
});

test('unresolved production delivery intent blocks replacing its OAuth merchant connection',async()=>{
 const f=await fixture();try{
  await f.enable();await f.runtime.store.reserve(f.email,f.input);
  await f.pool.query('CREATE TABLE save_taste_offers(id uuid,restaurant_id uuid,pickup_end timestamptz)');
  await f.pool.query('CREATE TABLE save_taste_reservations(offer_id uuid,test_connection_id uuid,test_released_at timestamptz,test_captured_at timestamptz)');
  await migrateMarketplaceConnections(f.pool,'delivery');
  const connections=createMarketplaceConnections(f.pool,{purpose:'delivery',publicOrigin:'https://bringness.de',
   clientId:'app_fixture',clientSecret:'fixture_client_secret',tokenKey:'a'.repeat(64),fetcher:async()=>{throw Error('Network must not be used by begin');}});
  await assert.rejects(connections.begin({token:'owner-fixture'}),/MARKET_CONNECTION_IN_USE/);
  await f.pool.query("UPDATE delivery_checkout_intents SET state='paid',notification_id=gen_random_uuid(),created_at=now()-interval '45 days'");
  await assert.rejects(connections.begin({token:'owner-fixture'}),/MARKET_CONNECTION_IN_USE/);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM delivery_mollie_states')).rows[0].n,0);
 }finally{await f.cleanup();}
});

test('failed finalization rolls back all sale rows and remains recoverable with the original provider payment',async()=>{
 const f=await fixture();try{
  await f.enable();f.changes({status:'paid'});
  await f.pool.query('ALTER TABLE receipts ADD CONSTRAINT force_checkout_rollback CHECK(false) NOT VALID');
  const first=await f.call('/api/v1/delivery-portal/checkout',{body:f.input});const id=first.data.intentId;
  assert.equal(first.data.status,'uncertain');
  for(const table of ['orders','order_items','payments','receipts'])assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM '+table)).rows[0].n,0);
  await f.pool.query('ALTER TABLE receipts DROP CONSTRAINT force_checkout_rollback');await f.wake(id);await f.runtime.reconcile(id);
  assert.equal((await f.runtime.store.status(id,f.email)).status,'paid');assert.equal(f.creates(),1);
 }finally{await f.cleanup();}
});

test('server quote handles mixed VAT and deposits and rejects price, stock, radius and fee-tax mismatches',async()=>{
 const f=await fixture();try{
  await f.enable();const input=deliveryCheckoutInput({...f.input,items:[...f.input.items,{id:f.second,qty:1}],expectedTotalCents:3235});
  const db=await f.pool.connect();try{await db.query('BEGIN');const quote=await quoteDeliveryCheckout(db,input);assert.equal(quote.goodsNetCents,2783);assert.equal(quote.totalCents,3235);await db.query('ROLLBACK');}finally{db.release();}
  await f.pool.query("UPDATE products SET ai_stock_available=false WHERE id=$1",[f.product]);
  assert.equal((await f.call('/api/v1/delivery-portal/checkout',{body:f.input})).status,409);
  await f.pool.query("UPDATE products SET ai_stock_available=true WHERE id=$1",[f.product]);
  await f.pool.query('UPDATE pos_delivery_catalog SET settings=$2 WHERE restaurant_id=$1',[f.restaurant,{...f.settings,deliveryTaxRate:null}]);
  assert.equal((await f.call('/api/v1/delivery-portal/checkout',{body:f.input})).status,409);
  await f.pool.query('UPDATE pos_delivery_catalog SET settings=$2 WHERE restaurant_id=$1',[f.restaurant,{...f.settings,deliveryArea:{latitude:50,longitude:10,radiusKm:1}}]);
  assert.equal((await f.call('/api/v1/delivery-portal/checkout',{body:f.input})).status,409);
  assert.equal(f.creates(),0);
 }finally{await f.cleanup();}
});

test('mismatched provider proof cannot create a paid sale',async()=>{
 const f=await fixture();try{
  await f.enable();f.changes({status:'paid',proof:{amountCents:1}});
  const result=await f.call('/api/v1/delivery-portal/checkout',{body:f.input});assert.equal(result.data.status,'uncertain');
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n,0);
 }finally{await f.cleanup();}
});

test('PostgreSQL duplicate checkout requests claim one creation',{skip:!process.env.DELIVERY_COMMISSION_TEST_DATABASE_URL},async()=>{
 const f=await fixture();try{
  await f.enable();const results=await Promise.all([f.call('/api/v1/delivery-portal/checkout',{body:f.input}),f.call('/api/v1/delivery-portal/checkout',{body:f.input})]);
  assert(results.every(r=>r.status===200));assert.equal(results[0].data.intentId,results[1].data.intentId);assert.equal(f.creates(),1);
 }finally{await f.cleanup();}
});

test('late notification survives outage and flags only the disputed sale during a new checkout',async()=>{
 const f=await fixture();try{
  await f.enable();
  f.changes({status:'paid'});
  const checkout='/api/v1/delivery-portal/checkout';
  const id=(await f.call(checkout,{body:f.input})).data.intentId;
  await f.pool.query("UPDATE delivery_checkout_intents SET created_at=now()-interval '40 days' WHERE id=$1",[id]);
  f.changes({status:'open'});
  const next=(await f.call(checkout,{body:{...f.input,requestId:randomUUID()}})).data.intentId;
  let reads=0;
  const worker=createDeliveryCheckoutRuntime(f.pool,{adapter:{async readPayment(key){
   assert.equal(key,id);
   throw Error(++reads===1?'NETWORK_LOST':'LIVE_PAYMENT_MISMATCH');
  }}});
  await f.call('/api/v1/delivery-portal/payment-notification',{body:'id=tr_'+id.replaceAll('-',''),form:true,customer:false});
  await worker.tick();
  assert.equal((await worker.store.load(id)).state,'paid');
  await f.wake(id);await worker.tick();
  assert.equal(reads,2);
  assert.equal((await worker.store.load(id)).state,'review');
  assert.equal((await worker.store.load(next)).state,'open');
  assert.deepEqual((await f.pool.query('SELECT status FROM orders')).rows,[{status:'payment_review'}]);
  assert.equal(f.creates(),2);
 }finally{await f.cleanup();}
});

test('partial refund, dispute, reversal and full refund keep original receipt and correct goods net only once',async()=>{
 const f=await fixture();try{
  await f.enable();f.changes({status:'paid'});
  const id=(await f.call('/api/v1/delivery-portal/checkout',{body:f.input})).data.intentId;
  const {quote}=await f.runtime.store.load(id);
  const event={id:'re_one',kind:'refund',cents:100,createdAt:'2026-12-16T10:00:00Z'};
  const dispute={...event,id:'chb_two',kind:'chargeback'};
  const events=[event,dispute];
  async function sync(refunded,disputed){
   f.changes({proof:{adjustments:{verified:true,events,refunded,disputed}}});
   await f.wake(id);await f.runtime.reconcile(id);
  }
  await sync(100,100);await sync(100,100);
  assert.equal((await f.runtime.store.load(id)).state,'review');
  assert.equal((await f.pool.query('SELECT * FROM mollie_receipt_adjustments')).rows.length,2);
  const balance=async()=>Number((await f.pool.query('SELECT refunded_goods_net_cents FROM delivery_commission_orders')).rows[0].refunded_goods_net_cents);
  assert.equal(await balance(),0);
  dispute.reversedAt='2026-12-17T10:00:00Z';
  await sync(100,0);
  events.push({...event,id:'re_two',cents:quote.totalCents-100});
  await sync(quote.totalCents,0);await sync(quote.totalCents,0);
  assert.equal(await balance(),quote.goodsNetCents);
  assert.equal((await f.pool.query('SELECT * FROM mollie_receipt_adjustments')).rows.length,4);
  assert.equal((await f.pool.query('SELECT * FROM receipts')).rows.length,1);
  assert.equal((await f.pool.query('SELECT * FROM orders')).rows[0].status,'payment_review');
 }finally{await f.cleanup();}
});

test('mandatory stock workflow prevents merchant activation and payment creation',async()=>{
 const f=await fixture();try{
  await f.pool.query('CREATE TABLE pos_stock_links(restaurant_id uuid PRIMARY KEY,active boolean)');
  await f.pool.query('INSERT INTO pos_stock_links VALUES($1,true)',[f.restaurant]);
  assert.equal((await f.enable()).status,409);
  await f.pool.query('UPDATE pos_stock_links SET active=false');
  assert.equal((await f.enable()).status,200);
  await f.pool.query('UPDATE pos_stock_links SET active=true');
  assert.equal((await f.call('/api/v1/delivery-portal/checkout',{body:f.input})).status,409);
  assert.equal(f.creates(),0);
 }finally{await f.cleanup()}
});

test('partial allocation requires owner PIN, preserves original VAT and excludes fees from commission',async()=>{
 const f=await fixture();try{
  await f.enable();f.changes({status:'paid'});
  const id=(await f.call('/api/v1/delivery-portal/checkout',{body:f.input})).data.intentId;
  const event={id:'re_partial',kind:'refund',cents:200,createdAt:'2026-12-16T10:00:00Z'};
  f.changes({proof:{adjustments:{verified:true,events:[event],refunded:200,disputed:0}}});
  await f.wake(id);await f.runtime.reconcile(id);
  await f.pool.query('CREATE TABLE pos_terminal_attempts(company_id uuid, request_key uuid,provider_id text,adjustment jsonb,restaurant_id uuid,state text)');
  await f.pool.query('CREATE TABLE pos_checkout_requests(company_id uuid,request_key uuid,order_id uuid)');

  await f.pool.query("INSERT INTO personnel_unlocks SELECT $1,token_hash,user_id,expires_at FROM sessions",[createHash('sha256').update('unlock').digest('hex')]);
  const receipt=(await f.pool.query('SELECT id FROM receipts')).rows[0];
  const path='/api/v1/receipts/'+receipt.id+'/mollie-credits';
  const handler=(req,res)=>handleCreditNotes(req,res,f.pool);
  const headers={authorization:'Bearer owner-fixture'};
  const result=await f.call(path,{headers,handler});
  assert.equal(result.status,200);
  const goods=result.data.items.find(i=>i.product_name_snapshot==='Artikel');
  const fee=result.data.items.find(i=>i.product_name_snapshot==='Liefergebühr');
  const body={refundedCents:200,lines:[{itemId:goods.id,grossCents:100},{itemId:fee.id,grossCents:100}]};
  assert.equal((await f.call(path,{headers,handler,body})).status,403);
  headers['x-personnel-unlock']='unlock';
  assert.equal((await f.call(path,{headers,handler,body:{...body,lines:[body.lines[0]]}})).status,409);
  for(let i=0;i<2;i++){
   const credited=await f.call(path,{headers,handler,body});
   assert.equal(credited.status,200);assert.equal(credited.data.credits.length,1);
  }
  let posts=0,stored;
  const provider=async(payment,command,fresh)=>{
   const parent={id:payment.provider_id,status:'paid',mode:'live',amount:{currency:'EUR',value:'26.68'},amountRemaining:{currency:'EUR',value:'24.68'}};
   return providerRefund(async(path,body,key)=>{
    if(!body)return {_embedded:{refunds:stored?[stored]:[]}};
    posts++;
    assert.equal(body.testmode,false);
    assert.equal(key,'refund-'+command.nonce);
    stored={...body,resource:'refund',id:'re_second',paymentId:parent.id,status:'refunded'};
    throw Error('lost reply');
   },parent,command,fresh,true);
  };
  const submit=(data,locations=[f.restaurant])=>f.call(path.replace('credits','refunds'),{headers,body:data,
   handler:(req,res)=>handleCreditNotes(req,res,f.pool,provider,locations)});
  const cmd={confirm:true,requestKey:randomUUID(),amountCents:500,reason:'Fehlende Artikel'};
  assert.equal((await submit(cmd,[])).status,403);
  assert.equal((await submit({...cmd,amountCents:2600})).status,409);
  assert.equal((await submit(cmd)).data.status,'uncertain');
  assert.equal((await submit({...cmd,requestKey:randomUUID()})).status,409);
  assert.equal((await submit({...cmd,amountCents:200})).status,409);
  await f.pool.query("UPDATE mollie_refund_commands SET next_check_at=now()");
  await reconcileRefunds(f.pool,provider);
  assert.equal((await f.pool.query('SELECT state FROM mollie_refund_commands')).rows[0].state,'refunded');
  assert.equal((await submit(cmd)).data.status,'refunded');
  assert.equal((await submit(cmd)).data.status,'refunded');
  assert.equal(posts,1);
  assert.equal(Number((await f.pool.query('SELECT refunded_goods_net_cents FROM delivery_commission_orders')).rows[0].refunded_goods_net_cents),93);
 }finally{await f.cleanup()}
});

test('driver QR closes on verified payment, transfers once and requires kitchen handoff',async()=>{
 const {migrateDriverAccess}=await import('./driver-access.js');
 const {migrateDriverDispatch,collectionQR,advanceDriverOrder}=await import('./driver-dispatch.js');
 const previous=process.env.BRINGNESS_DRIVER_ACCESS_ENABLED;
 const f=await fixture();
 try{
  process.env.BRINGNESS_DRIVER_ACCESS_ENABLED='true';
  await migrateDriverAccess({query:f.exec});await migrateDriverDispatch(f.pool);
  await f.enable();
  const created=await f.call('/api/v1/delivery-portal/checkout',{body:f.input});
  const id=created.data.intentId,driver=randomUUID(),sessionToken='c'.repeat(64);
  await f.pool.query("INSERT INTO driver_accounts(id,restaurant_id,email,display_name,active) VALUES($1,$2,'test@example.test','Test',true)",[driver,f.restaurant]);
  await f.pool.query("INSERT INTO driver_sessions VALUES($1,$2,now()+interval '10 minutes')",[createHash('sha256').update(sessionToken).digest('hex'),driver]);
  await f.pool.query("UPDATE delivery_checkout_intents SET collection_driver_id=$1 WHERE id=$2",[driver,id]);
  assert.equal((await collectionQR(f.pool,sessionToken,id)).cents,2668);
  for(const [status,expected] of [['pending','pending'],['open','pending'],['authorized','authorized'],['pending','authorized'],['open','authorized']]){
   f.changes({status});
   await f.wake(id);await f.runtime.reconcile(id);
   const current=await f.runtime.store.status(id,f.email);
   assert.equal(current.status,expected);
   assert.equal(current.checkoutUrl,null);
   assert.equal(current.orderId,null);
   assert.equal((await f.runtime.store.load(id)).checkout_url,null);
   await assert.rejects(collectionQR(f.pool,sessionToken,id),{status:409});
  }
  f.changes({status:'paid'});
  for(let n=0;n<2;n++){await f.wake(id);await f.runtime.reconcile(id)}
  assert.equal(f.creates(),1);
  await assert.rejects(collectionQR(f.pool,sessionToken,id),{status:409});
  const change=status=>f.call('/api/v1/pos/delivery-orders/'+id+'/fulfillment',{body:{status},headers:{authorization:'Bearer owner-fixture'}});
  const move=(revision,state)=>advanceDriverOrder(f.pool,{sessionToken,orderId:id,revision,state});
  await move(1,'accepted');
  await assert.rejects(move(2,'dispatched'),{status:409});
  assert.equal((await change('ready')).status,200);
  assert.equal((await change('complete')).status,409);
  await move(2,'dispatched');
  assert.equal((await f.runtime.store.status(id,f.email)).fulfillmentStatus,'dispatched');
  await move(3,'delivered');
  assert.equal((await f.runtime.store.status(id,f.email)).fulfillmentStatus,'delivered');
 }finally{
  if(previous===undefined)delete process.env.BRINGNESS_DRIVER_ACCESS_ENABLED;
  else process.env.BRINGNESS_DRIVER_ACCESS_ENABLED=previous;
  await f.cleanup();
 }
});

test('only fashion accepts checkout outside store hours and still requires release',async()=>{
 const f=await fixture();try{
  const checkout=()=>f.call('/api/v1/delivery-portal/checkout',{body:{...f.input,requestId:randomUUID()}});
  const configure=(category,enabled=true)=>f.pool.query('UPDATE pos_delivery_catalog SET settings=$2 WHERE restaurant_id=$1',
    [f.restaurant,{...f.settings,category,enabled,hours:Array(7).fill('')}]);
  await configure('mode');
  assert.equal((await checkout()).status,409);
  assert.equal((await f.enable()).status,200);
  for(const category of ['essen','lebensmittel','kiosk','blumen']){
   await configure(category);
   assert.equal((await checkout()).status,409);
  }
  await configure('mode',false);
  assert.equal((await checkout()).status,409);
  assert.equal(f.creates(),0);
  await configure('mode');
  assert.equal((await checkout()).status,200);
  assert.equal(f.creates(),1);
 }finally{await f.cleanup();}
});

test('after-hours exception is limited to the designated test shop, never to live checkout',async()=>{
 for(const [restaurantId,mode] of [[undefined,'test'],['8acc9c2b-3bfe-4d8d-94c2-c2cc6c8f1da8','live']]){
  const f=await fixture({restaurantId});try{
   await f.pool.query('UPDATE pos_delivery_catalog SET settings=$2 WHERE restaurant_id=$1',[f.restaurant,{...f.settings,hours:Array(7).fill('')}]);
   assert.equal((await f.enable(mode)).status,200);
   const response=await f.call('/api/v1/delivery-portal/checkout',{body:{...f.input,expectedPaymentMode:mode}});
   assert.equal(response.status,409);assert.match(response.data.error,/derzeit nicht verfügbar/);assert.equal(f.creates(),0);
  }finally{await f.cleanup();}
 }
});
test('Mollie test delivery at 2 EUR after closing: open redirect, idempotency, webhook and test-only POS payment state',async()=>{
 const f=await fixture({restaurantId:'8acc9c2b-3bfe-4d8d-94c2-c2cc6c8f1da8'});try{
  f.changes({ready:false});
  assert.equal((await f.enable('live')).status,409);
  assert.equal((await f.enable('test')).data.mode,'test');
  await f.pool.query('UPDATE products SET price_cents=100 WHERE id=$1',[f.product]);
  await f.pool.query('DELETE FROM pos_deposit_rules WHERE product_id=$1',[f.product]);
  await f.pool.query('UPDATE pos_delivery_catalog SET settings=$2 WHERE restaurant_id=$1',[f.restaurant,{...f.settings,minimumCents:100,hours:Array(7).fill('')}]);
  const input={...f.input,items:[{id:f.product,qty:1}],expectedTotalCents:200,expectedPaymentMode:'test'};
  const checkout='/api/v1/delivery-portal/checkout';
  const open=await f.call(checkout,{body:input});
  assert.equal(open.status,200,JSON.stringify(open.data));assert.equal(open.data.status,'open');
  assert.equal(open.data.paymentMode,'test');assert.equal(open.data.checkoutUrl,'https://checkout.mollie.com/fixture');
  const id=open.data.intentId;assert.equal((await f.runtime.store.load(id)).quote.totalCents,200);
  assert.equal((await f.call(checkout,{body:input})).data.intentId,id);
  const retry=await f.call(checkout,{body:{...input,requestId:randomUUID()}});
  assert.equal(retry.status,409);assert.equal(retry.data.resumeIntentId,id);assert.equal(f.creates(),1);
  assert.equal((await f.pool.query('SELECT count(*)::int n FROM orders')).rows[0].n,0);
  for(const [status,expected] of [['pending','pending'],['open','pending'],['authorized','authorized'],['pending','authorized'],['open','authorized']]){
   f.changes({status});
   await f.wake(id);await f.runtime.reconcile(id);
   const current=await f.runtime.store.status(id,f.email);
   assert.equal(current.status,expected);
   assert.equal(current.paymentMode,'test');
   assert.equal(current.checkoutUrl,null);
   assert.equal(current.orderId,null);
  }
  f.changes({status:'paid'});
  const notify=()=>f.call('/api/v1/delivery-portal/payment-notification',{body:'id=tr_'+id.replaceAll('-',''),form:true,customer:false});
  assert.equal((await notify()).status,200);
  const payment=await f.call('/api/v1/delivery-portal/payment-status',{headers:{authorization:'Bearer '+id}});
  assert.equal(payment.data.status,'paid');assert.equal(payment.data.paymentMode,'test');assert.equal(payment.data.orderId,id);
  assert.equal((await notify()).status,200);await f.wake(id);await f.runtime.reconcile(id);
  const inbox=await f.call('/api/v1/pos/delivery-orders?restaurantId='+f.restaurant,{headers:{authorization:'Bearer owner-fixture'}});
  assert.equal(inbox.status,200);assert.equal(inbox.data.orders.length,1);
  assert.equal(inbox.data.orders[0].payment_status,'paid');assert.equal(inbox.data.orders[0].payment_mode,'test');
  assert.equal(inbox.data.orders[0].status,'test_paid');assert.equal(inbox.data.orders[0].total_cents,200);
  const orders=(await f.pool.query('SELECT source,status,total_cents FROM orders')).rows;
  assert.deepEqual(orders,[{source:'shop_pickup_test',status:'test_paid',total_cents:200}]);
  const fulfillment='/api/v1/pos/delivery-orders/'+inbox.data.orders[0].id+'/fulfillment';
  const mark=async status=>f.call(fulfillment,{body:{status},headers:{authorization:'Bearer owner-fixture'}});
  assert.equal((await mark('complete')).status,409);
  assert.equal((await mark('ready')).status,200);
  assert.equal((await mark('complete')).status,200);

  const fee=(await f.pool.query("SELECT unit_price_cents,tax_rate_snapshot FROM order_items WHERE product_name_snapshot='Liefergebühr'")).rows[0];
  assert.equal(fee.unit_price_cents,100);assert.equal(Number(fee.tax_rate_snapshot),19);
  for(const table of ['payments','receipts','pos_deposit_lines','delivery_commission_orders','delivery_commission_events','delivery_commission_entries','delivery_commission_collections']){
   assert.equal((await f.pool.query('SELECT count(*)::int n FROM '+table)).rows[0].n,0,table);
  }
  assert.equal(f.creates(),1);
 }finally{await f.cleanup();}
});

test('test-mode terminal failure, expiration and cancellation cannot produce a paid POS order; wrong mode is rejected',async()=>{
 const f=await fixture();try{
  assert.equal((await f.enable('test')).status,200);
  const checkout='/api/v1/delivery-portal/checkout';
  for(const status of ['failed','expired','canceled']){
   f.changes({status});
   const result=await f.call(checkout,{body:{...f.input,requestId:randomUUID()}});
   assert.equal(result.status,200,JSON.stringify(result.data));assert.equal(result.data.status,status);assert.equal(result.data.orderId,null);
  }
  f.changes({status:'paid',proof:{mode:'live'}});
  const mismatch=await f.call(checkout,{body:{...f.input,requestId:randomUUID()}});
  assert.equal(mismatch.data.status,'uncertain');assert.equal(mismatch.data.orderId,null);
  assert.equal((await f.pool.query('SELECT count(*)::int n FROM orders')).rows[0].n,0);
 }finally{await f.cleanup();}
});

test('a reserved test checkout cannot create a payment after release mode changes',async()=>{
 const f=await fixture();try{
  assert.equal((await f.enable('test')).status,200);
  const reserved=await f.runtime.store.reserve(f.email,f.input);
  await f.pool.query("UPDATE delivery_online_release SET mode='live' WHERE restaurant_id=$1",[f.restaurant]);
  await assert.rejects(f.runtime.store.loadApprovedOrder(reserved.row.id,'create'),/LIVE_ORDER_NOT_APPROVED/);
 }finally{await f.cleanup();}
});

test('provider diagnostic retains a single checkout intent and never returns raw provider data',async()=>{
 const f=await fixture();try{
  assert.equal((await f.enable('test')).status,200);f.changes({providerFailure:true});
  const path='/api/v1/delivery-portal/checkout';const first=await f.call(path,{body:f.input});
  assert.equal(first.status,503);assert.equal(first.data.errorCode,'BRG-PAY-03');assert.equal(first.data.error,'BRG-PAY-03 Mollie: HTTP 422 (LIVE_PROVIDER_UNCERTAIN).');
  assert(!JSON.stringify(first.data).includes('fixture-private-provider-detail'));
  const retry=await f.call(path,{body:f.input});assert.equal(retry.data.status,'uncertain');assert.equal(f.creates(),1);
 }finally{await f.cleanup();}
});

test('checkout rejects a changed payment mode before any Mollie request and keeps original category',async()=>{
 const f=await fixture();try{
  const path='/api/v1/delivery-portal/checkout';
  const unavailable=await f.call(path,{body:{...f.input,expectedPaymentMode:'test'}});
  assert.equal(unavailable.status,409);assert.equal(unavailable.data.errorCode,'BRG-PAY-01');
  assert.equal((await f.enable('test')).status,200);
  const mismatch=await f.call(path,{body:{...f.input,expectedPaymentMode:'live'}});
  assert.equal(mismatch.status,409);assert.equal(mismatch.data.errorCode,'BRG-PAY-03');
  assert.equal(f.creates(),0);
  await f.pool.query("UPDATE pos_delivery_catalog SET settings=jsonb_set(settings,'{category}','\"mode\"') WHERE restaurant_id=$1",[f.restaurant]);
  const created=await f.call(path,{body:{...f.input,expectedPaymentMode:'test'}});
  assert.equal(created.status,200);assert.equal(created.data.paymentMode,'test');assert.equal(f.creates(),1);
  assert.equal((await f.runtime.store.loadApprovedOrder(created.data.intentId,'read')).category,'mode');
 }finally{await f.cleanup();}
});


test('address service outage is explicit before reservation and may safely be retried',async()=>{
 const f=await fixture();try{
  assert.equal((await f.enable('test')).status,200);f.changes({addressFailure:true});
  const path='/api/v1/delivery-portal/checkout';
  const failed=await f.call(path,{body:{...f.input,expectedPaymentMode:'test'}});
  assert.equal(failed.status,503);assert.equal(failed.data.errorCode,'BRG-ADRESSE-02');assert.equal(f.creates(),0);
  assert.equal((await f.pool.query('SELECT count(*)::int n FROM delivery_checkout_intents')).rows[0].n,0);
  f.changes({addressFailure:false});
  const opened=await f.call(path,{body:{...f.input,expectedPaymentMode:'test'}});
  assert.equal(opened.status,200);assert.equal(opened.data.paymentMode,'test');assert.equal(opened.data.status,'open');assert.equal(f.creates(),1);
 }finally{await f.cleanup();}
});
