import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {migrateGiftOffers} from '../restaurant-gift-offers.js';
import {migrateRestaurantGiftSales} from '../restaurant-gift-sales.js';
import {migrateGiftCustomers,resolveGiftContact} from '../restaurant-gift-customers.js';
import {createGiftPreviewHttp} from '../restaurant-gift-preview-http.js';
import {migrateGiftPosAllocations} from '../restaurant-gift-pos-allocation.js';
const db=new PGlite(),pool={query:(...a)=>db.query(...a),connect:async()=>({query:(...a)=>db.query(...a),release(){}})};
const c=randomUUID(),r=randomUUID(),u=randomUUID(),o=randomUUID(),other=randomUUID(),r2=randomUUID(),u2=randomUUID();const buyer=randomBytes(32).toString('hex'),alien=randomBytes(32).toString('hex'),hash=x=>createHash('sha256').update(x).digest('hex');
try{
 await db.exec(`CREATE TABLE companies(id uuid PRIMARY KEY);CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text);CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);CREATE TABLE sessions(token_hash text PRIMARY KEY,user_id uuid,expires_at timestamptz);CREATE TABLE storefront_customer_sessions(token_hash text PRIMARY KEY,email text,expires_at timestamptz)`);
 await db.query('INSERT INTO companies VALUES($1),($2)',[c,other]);await db.query("INSERT INTO restaurants VALUES($1,$2,'Bella'),($3,$4,'Fremd')",[r,c,r2,other]);await db.query("INSERT INTO users VALUES($1,$2,'owner','active',false),($3,$4,'owner','active',false)",[u,c,u2,other]);
 await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 day'),($3,$4,now()+interval '1 day')",[hash('owner'),u,hash('other'),u2]);
 await db.query("INSERT INTO storefront_customer_sessions VALUES($1,'buyer@example.invalid',now()+interval '1 day'),($2,'alien@example.invalid',now()+interval '1 day')",[hash(buyer),hash(alien)]);
 await db.exec('CREATE TABLE orders(id uuid PRIMARY KEY,restaurant_id uuid,total_cents int,status text);CREATE TABLE payments(order_id uuid);CREATE TABLE receipts(order_id uuid)');
 await migrateGiftOffers(db);await migrateRestaurantGiftSales(db);await migrateGiftCustomers(db);await migrateGiftPosAllocations(db);
 await db.query(`INSERT INTO restaurant_gift_offers(id,company_id,restaurant_id,request_id,created_by,title,face_value_cents,quantity,design,state,approved_by,approved_at) VALUES($1,$2,$3,$4,$5,'Gutschein',5000,2,'standard','approved',$5,now())`,[o,c,r,randomUUID(),u]);
 const handler=createGiftPreviewHttp(pool,{enabled:true,isolated:true,key:randomBytes(32)});
 async function call(kind,identity,body,fn=handler){
 const req=Readable.from(body?[JSON.stringify(body)]:[]);req.url='/api/v1/restaurant-gifts-preview/'+kind+(kind==='redeem'&&!body?'?restaurantId='+r:'');req.method=body?'POST':'GET';req.headers={'content-type':'application/json',...(kind==='customer'?{cookie:identity?'__Host-bringness-customer='+identity:''}:{authorization:'Bearer '+identity})};
 let status,value;const res={writeHead(s,h){status=s;assert.equal(h['cache-control'],'no-store')},end(b){value=JSON.parse(b)}};
 assert.equal(await fn(req,res),true);return {status,...value}
 }
 assert.equal((await call('customer',buyer,null,createGiftPreviewHttp(pool,{enabled:true,isolated:false,key:randomBytes(32)}))).status,404);
 assert.equal((await call('customer','')).status,401);
 const list=await call('customer',buyer);assert.equal(list.status,200,JSON.stringify(list));assert.equal(list.offers[0].available,2);
 const reserve={action:'reserve',requestId:randomUUID(),offerId:o,expectedRevision:1};
 const a=await call('customer',buyer,reserve);assert.equal(a.status,200,JSON.stringify(a));assert.equal(a.state,'reserved');assert.equal((await call('customer',buyer,reserve)).saleId,a.saleId);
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
 const contact=(await db.query("SELECT id FROM restaurant_gift_customers WHERE email='buyer@example.invalid'")).rows[0];assert.equal((await resolveGiftContact(db,contact.id)).email,'buyer@example.invalid');
 await db.query('DELETE FROM storefront_customer_sessions WHERE token_hash=$1',[hash(buyer)]);assert.equal((await call('customer',buyer)).status,401);
 console.log('PASS: isolated gate, verified customer mapping, catalog, reservation/replay, synthetic payment, protected QR, tenant redemption and logout');
}finally{await db.close()}

