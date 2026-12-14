import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {createRestaurantGiftHttp} from '../restaurant-gift-http.js';
import {migrateGiftMedia} from '../restaurant-gift-media.js';
import {readGiftStats} from '../restaurant-gift-stats.js';
import {migrateGiftOffers} from '../restaurant-gift-offers.js';
import {migrateRestaurantGiftSales} from '../restaurant-gift-sales.js';
import {migrateGiftCustomers,resolveGiftContact} from '../restaurant-gift-customers.js';
import {createGiftPreviewHttp} from '../restaurant-gift-preview-http.js';
import {migrateGiftPosAllocations} from '../restaurant-gift-pos-allocation.js';
const db=new PGlite(),pool={query:(...a)=>db.query(...a),connect:async()=>({query:(...a)=>db.query(...a),release(){}})};
const c=randomUUID(),r=randomUUID(),u=randomUUID(),o=randomUUID(),other=randomUUID(),r2=randomUUID(),u2=randomUUID();const buyer=randomBytes(32).toString('hex'),alien=randomBytes(32).toString('hex'),hash=x=>createHash('sha256').update(x).digest('hex');
try{
 await db.exec(`CREATE TABLE companies(id uuid PRIMARY KEY);CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text,logo_data text);CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);CREATE TABLE sessions(token_hash text PRIMARY KEY,user_id uuid,expires_at timestamptz);CREATE TABLE storefront_customer_sessions(token_hash text PRIMARY KEY,email text,expires_at timestamptz);CREATE TABLE platform_admins(user_id uuid PRIMARY KEY,active boolean);CREATE TABLE support_conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid,user_id uuid,subject text,status text);CREATE TABLE support_messages(id bigserial PRIMARY KEY,conversation_id uuid,author_kind text,author_user_id uuid,content text)`);
 await db.query('INSERT INTO companies VALUES($1),($2)',[c,other]);await db.query("INSERT INTO restaurants(id,company_id,name) VALUES($1,$2,'Bringness Testbetrieb'),($3,$4,'Fremd')",[r,c,r2,other]);await db.query("INSERT INTO users VALUES($1,$2,'owner','active',false),($3,$4,'owner','active',false)",[u,c,u2,other]);
 await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 day'),($3,$4,now()+interval '1 day')",[hash('owner'),u,hash('other'),u2]);
 await db.query("INSERT INTO storefront_customer_sessions VALUES($1,'buyer@example.invalid',now()+interval '1 day'),($2,'alien@example.invalid',now()+interval '1 day')",[hash(buyer),hash(alien)]);
 await db.exec('CREATE TABLE orders(id uuid PRIMARY KEY,restaurant_id uuid,total_cents int,status text);CREATE TABLE payments(order_id uuid);CREATE TABLE receipts(order_id uuid)');
 await migrateGiftOffers(db);await migrateRestaurantGiftSales(db);await migrateGiftCustomers(db);await migrateGiftPosAllocations(db);await migrateGiftMedia(db);
 const pos=createRestaurantGiftHttp(pool,{enabled:true,readStats:readGiftStats,enqueueMail:()=>{throw Error('NO_REAL_MAIL')}}); 
 async function posCall(body){
 const req=Readable.from(body?[JSON.stringify(body)]:[]);req.url='/api/v1/restaurant-gifts?restaurantId='+r;req.method=body?'POST':'GET';req.headers={authorization:'Bearer owner','content-type':'application/json'};
 let status,result;const res={writeHead(s,h){status=s;assert.equal(h['cache-control'],'no-store')},end(b){result=JSON.parse(b)}};
 assert.equal(await pos(req,res),true);return {status,...result};
 }
 const canvas=createCanvas(20,12);canvas.getContext('2d').fillRect(0,0,20,12);const logo='data:image/png;base64,'+canvas.toBuffer('image/png').toString('base64');await db.query('UPDATE restaurants SET logo_data=$2 WHERE id=$1',[r,logo]);
 const draft={action:'create',requestId:randomUUID(),draft:{title:'TEST – Bringness Testbetrieb',faceValueCents:5000,quantity:2,design:'standard'}};
 const created=await posCall(draft);assert.equal(created.status,200,JSON.stringify(created));assert.equal(created.restaurant.name,'Bringness Testbetrieb');assert.equal(created.offer.state,'draft');assert.equal(created.offer.design,'standard');
 const approved=await posCall({action:'approve',id:created.offer.id,revision:created.offer.revision});assert.equal(approved.status,200,JSON.stringify(approved));assert.equal(approved.offer.state,'approved');
 const handler=createGiftPreviewHttp(pool,{enabled:true,isolated:true,key:randomBytes(32)});
 async function call(kind,identity,body,fn=handler){
 const req=Readable.from(body?[JSON.stringify(body)]:[]);req.url='/api/v1/restaurant-gifts-preview/'+kind+(kind==='redeem'&&!body?'?restaurantId='+r:'');req.method=body?'POST':'GET';req.headers={'content-type':'application/json',...(kind==='customer'?{cookie:identity?'__Host-bringness-customer='+identity:''}:{authorization:'Bearer '+identity})};
 let status,value;const res={writeHead(s,h){status=s;assert.equal(h['cache-control'],'no-store')},end(b){value=JSON.parse(b)}};
 assert.equal(await fn(req,res),true);return {status,...value}
 }
 assert.equal((await call('customer',buyer,null,createGiftPreviewHttp(pool,{enabled:true,isolated:false,key:randomBytes(32)}))).status,404);
 assert.equal((await call('customer','')).status,401);
 const list=await call('customer',buyer);assert.equal(list.status,200,JSON.stringify(list));assert.equal(list.offers[0].available,2);
 assert.equal(list.offers[0].has_logo,true);assert.equal(list.offers[0].has_artwork,false);
 async function asset(identity,params){
 const req=Readable.from([]);req.url='/api/v1/restaurant-gifts-preview/customer?'+new URLSearchParams(params);req.method='GET';req.headers={cookie:identity?'__Host-bringness-customer='+identity:''};
 let status,headers,value;const res={writeHead(s,h){status=s;headers=h},end(b){value=b}};assert.equal(await handler(req,res),true);return {status,headers,value};
 }
 const image=await asset(buyer,{asset:'logo',offerId:approved.offer.id});assert.equal(image.status,200);assert.equal(image.headers['content-type'],'image/png');assert.equal(image.headers['cache-control'],'no-store');assert.equal(image.value.toString('base64'),logo.split(',')[1]);
 assert.equal((await asset('',{asset:'logo',offerId:approved.offer.id})).status,401);
 const custom=await posCall({...draft,requestId:randomUUID(),image:logo});assert.equal(custom.status,200);assert.equal((await asset(buyer,{asset:'artwork',offerId:custom.offer.id})).status,404);
 const customApproved=await posCall({action:'approve',id:custom.offer.id,revision:custom.offer.revision});assert.equal((await asset(buyer,{asset:'artwork',offerId:customApproved.offer.id})).status,200);
 const withdrawn=await posCall({action:'withdraw',id:customApproved.offer.id,revision:customApproved.offer.revision});assert.equal(withdrawn.status,200);assert.equal((await asset(buyer,{asset:'artwork',offerId:customApproved.offer.id})).status,404);
 const reserve={action:'reserve',requestId:randomUUID(),offerId:approved.offer.id,expectedRevision:approved.offer.revision};
 const a=await call('customer',buyer,reserve);assert.equal(a.status,200,JSON.stringify(a));assert.equal(a.state,'reserved');assert.equal(a.commissionCents,250);assert.equal(a.restaurantShareCents,4750);assert.equal((await call('customer',buyer,reserve)).saleId,a.saleId);
 assert.equal((await call('customer',alien,{action:'test-pay',saleId:a.saleId})).status,404);
 const paid=await call('customer',buyer,{action:'test-pay',saleId:a.saleId});assert.equal(paid.status,200,JSON.stringify(paid));assert.match(paid.code,/^BGTEST1-/);assert.match(paid.qr,/^data:image\/png;base64,/);
 assert.equal((await call('customer',buyer,{action:'test-pay',saleId:a.saleId})).code,paid.code);
 const redeem={restaurantId:r,code:paid.code,requestId:randomUUID(),amountCents:2000};
 assert.equal((await call('redeem','other',redeem)).status,404);
 const used=await call('redeem','owner',redeem);assert.equal(used.status,200,JSON.stringify(used));assert.equal(used.remainingCents,3000);
 assert.equal((await call('redeem','owner',redeem)).remainingCents,3000);
 const order=randomUUID(),foreign=randomUUID();await db.query("INSERT INTO orders VALUES($1,$2,1500,'open'),($3,$4,9000,'open')",[order,r,foreign,r2]);
 const listed=await call('redeem','owner');assert.equal(listed.status,200,JSON.stringify(listed));assert.deepEqual(listed.orders,[{id:order,total_cents:1500,allocated_cents:0,available_cents:1500}]);assert.equal((await call('redeem','other')).status,404);
 const linked={...redeem,orderId:order,requestId:randomUUID(),amountCents:1000};
 assert.equal((await call('redeem','owner',{...linked,orderId:foreign})).status,404);
 assert.equal((await call('redeem','owner',{...linked,requestId:redeem.requestId,amountCents:2000})).status,409);
 const allocation=await call('redeem','owner',linked);assert.equal(allocation.status,200,JSON.stringify(allocation));assert.equal(allocation.remainingCents,2000);assert.equal(allocation.accountingMode,'test-allocation');
 assert.equal((await call('redeem','owner',linked)).remainingCents,2000);
 assert.equal((await call('redeem','owner',{...linked,requestId:randomUUID(),amountCents:600})).status,409);
 assert.equal((await call('redeem','owner')).orders[0].available_cents,500);
 await db.query('INSERT INTO payments VALUES($1)',[order]);assert.equal((await call('redeem','owner',{...linked,requestId:randomUUID(),amountCents:500})).status,409);
 assert.deepEqual((await call('redeem','owner')).orders,[]);
 assert.equal((await db.query('SELECT count(*)::int n FROM restaurant_gift_pos_allocations')).rows[0].n,1);
 assert.equal((await db.query('SELECT status FROM orders WHERE id=$1',[order])).rows[0].status,'open');
 const overview=await call('customer',buyer);
 const owned=overview.orders.find(x=>x.id===a.saleId);assert.equal(owned.restaurant_name,'Bringness Testbetrieb');assert.equal(owned.voucher_status,'partial');assert.equal(owned.remaining_cents,2000);assert.equal(owned.code,undefined);
 assert.equal((await call('customer',alien)).orders.length,0);
 const detail=await call('customer',buyer,{action:'voucher',saleId:a.saleId});assert.equal(detail.status,200);assert.equal(detail.history.length,2);assert.equal(detail.history.reduce((s,x)=>s+x.amount_cents,0),3000);assert.equal(detail.code,paid.code);assert.equal(detail.voucher_id,undefined);
 assert.equal((await call('customer',alien,{action:'voucher',saleId:a.saleId})).status,404);
 await db.query("UPDATE restaurant_gift_vouchers SET usable=false WHERE sale_id=$1",[a.saleId]);
 const blocked=await call('customer',buyer,{action:'voucher',saleId:a.saleId});assert.equal(blocked.voucher_status,'blocked');assert.equal(blocked.code,undefined);assert.equal(blocked.qr,undefined);
 await db.query("UPDATE restaurant_gift_vouchers SET usable=true,expiry='2020-01-01' WHERE sale_id=$1",[a.saleId]);
 const expired=await call('customer',buyer,{action:'voucher',saleId:a.saleId});assert.equal(expired.voucher_status,'expired');assert.equal(expired.qr,undefined);
 await db.query("UPDATE restaurant_gift_vouchers SET expiry='2099-01-01' WHERE sale_id=$1",[a.saleId]);
 assert.equal((await call('redeem','owner',{...redeem,requestId:randomUUID(),amountCents:2000})).status,200);
 const exhausted=await call('customer',buyer,{action:'voucher',saleId:a.saleId});assert.equal(exhausted.voucher_status,'redeemed');assert.equal(exhausted.remainingCents,0);assert.equal(exhausted.history.length,3);assert.equal(exhausted.qr,undefined);
 assert.equal((await call('customer',buyer)).orders[0].voucher_status,'redeemed');
 const stats=(await posCall()).stats;assert.equal(stats.sold,1);assert.equal(stats.redeemed,1);assert.equal(stats.commission,250);assert.equal(stats.balance,0);
 assert.equal((await asset(buyer,{asset:'logo',saleId:a.saleId})).status,200);assert.equal((await asset(alien,{asset:'logo',saleId:a.saleId})).status,404);
 const contact=(await db.query("SELECT id FROM restaurant_gift_customers WHERE email='buyer@example.invalid'")).rows[0];assert.equal((await resolveGiftContact(db,contact.id)).email,'buyer@example.invalid');
 await db.query('DELETE FROM storefront_customer_sessions WHERE token_hash=$1',[hash(buyer)]);assert.equal((await call('customer',buyer)).status,401);
 console.log('PASS: isolated gate, verified customer mapping, catalog, reservation/replay, synthetic payment, protected QR, tenant redemption and logout');
}finally{await db.close()}

