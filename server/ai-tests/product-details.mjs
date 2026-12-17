import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {Readable} from 'node:stream';
import {PGlite} from '@electric-sql/pglite';
import {createProductDetails} from '../product-details.js';
const lite=new PGlite();await lite.waitReady;
const query=async(sql,args)=>{if(args===undefined&&sql.includes(';')){await lite.exec(sql);return {rows:[],rowCount:0};}const r=await lite.query(sql,args);return {...r,rowCount:r.affectedRows??r.rows.length};};
const pool={query,connect:async()=>({query,release(){}})},uuid=()=>crypto.randomUUID(),hash=v=>crypto.createHash('sha256').update(v).digest('hex');
try{
 await query(`CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid);
 CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean DEFAULT false);
 CREATE TABLE sessions(token_hash text PRIMARY KEY,user_id uuid,expires_at timestamptz);
 CREATE TABLE categories(id uuid PRIMARY KEY,restaurant_id uuid,active boolean DEFAULT true);
 CREATE TABLE products(id uuid PRIMARY KEY,restaurant_id uuid,category_id uuid,name text,price_cents int,tax_rate numeric,image_url text,active boolean DEFAULT true);
 CREATE TABLE order_items(product_id uuid,product_name_snapshot text,unit_price_cents int,tax_rate_snapshot numeric);
 CREATE TABLE audit_log(company_id uuid,actor_user_id uuid,event_type text,entity_type text,entity_id text,payload jsonb);`);
 const company=uuid(),foreignCompany=uuid(),rid=uuid(),other=uuid(),foreign=uuid(),product=uuid(),foreignProduct=uuid(),category=uuid(),foreignCategory=uuid(),inactiveCategory=uuid(),owner=uuid(),waiter=uuid();
 await query('INSERT INTO restaurants VALUES($1,$2),($3,$2),($4,$5)',[rid,company,other,foreign,foreignCompany]);
 for(const [id,role,token] of [[owner,'owner','owner'],[waiter,'waiter','waiter']]){await query("INSERT INTO users(id,company_id,role,status) VALUES($1,$2,$3,'active')",[id,company,role]);await query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[hash(token),id]);}
 await query('INSERT INTO categories VALUES($1,$2,true),($3,$4,true),($5,$2,false)',[category,rid,foreignCategory,foreign,inactiveCategory]);
 await query("INSERT INTO products(id,restaurant_id,category_id,name,price_cents,tax_rate,image_url) VALUES($1,$2,$3,'Original',1299,19,'🍽️'),($4,$5,$6,'Foreign',999,7,NULL)",[product,rid,category,foreignProduct,foreign,foreignCategory]);
 await query("INSERT INTO order_items VALUES($1,'Original',1299,19)",[product]);
 const handler=createProductDetails(pool);
 async function call({id=product,restaurant=rid,token='owner',method='GET',body}={},handle=handler){
  let status,data;const req=Object.assign(Readable.from(body?[JSON.stringify(body)]:[]),{url:'/api/v1/products/'+id+'/details'+(method==='GET'?'?restaurantId='+restaurant:''),method,headers:token?{authorization:'Bearer '+token}:{}});
  assert(await handle(req,{writeHead(s,h){status=s;assert.equal(h['cache-control'],'no-store');},end(s){data=JSON.parse(s);}}));return {status,...data};
 }
 assert.equal((await call({token:''})).status,401);assert.equal((await call({token:'waiter'})).status,403);assert.equal((await call({id:foreignProduct})).status,404);assert.equal((await call({restaurant:other})).status,404);
 const initial=await call();assert.equal(initial.status,200);assert.equal(initial.priceCents,1299);
 const b={restaurantId:rid,expectedVersion:initial.version,name:'Corrected',priceCents:995,categoryId:category,tax:7};
 const result=await call({method:'PUT',body:b});assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.priceCents,995);assert.equal((await call()).name,'Corrected');assert.notEqual(result.version,initial.version);
 assert.equal((await call({method:'PUT',body:b})).status,200,'identical lost-ack retry succeeds');
 assert.equal(Number((await query('SELECT count(*) n FROM audit_log')).rows[0].n),1,'retry creates no extra audit');
 assert.equal((await call({method:'PUT',body:{...b,priceCents:850}})).status,409,'stale writer cannot overwrite');
 for(const update of [{priceCents:-1},{priceCents:1.5},{priceCents:10000001},{name:''},{tax:5},{priceCents:'995'},{image_url:'bad'}])assert.equal((await call({method:'PUT',body:{...b,expectedVersion:result.version,...update}})).status,400);
 for(const categoryId of [foreignCategory,inactiveCategory])assert.equal((await call({method:'PUT',body:{...b,expectedVersion:result.version,categoryId}})).status,400);
 assert.deepEqual((await query('SELECT product_name_snapshot,unit_price_cents,tax_rate_snapshot FROM order_items')).rows[0],{product_name_snapshot:'Original',unit_price_cents:1299,tax_rate_snapshot:'19'});
 assert.equal((await query('SELECT image_url FROM products WHERE id=$1',[product])).rows[0].image_url,'🍽️','price editing preserves photo');
 for(const [change,restore] of [["UPDATE users SET must_change_password=true WHERE id=$1","UPDATE users SET must_change_password=false WHERE id=$1"],["UPDATE users SET status='blocked' WHERE id=$1","UPDATE users SET status='active' WHERE id=$1"],["UPDATE sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1","UPDATE sessions SET expires_at=now()+interval '1 hour' WHERE user_id=$1"]]){await query(change,[owner]);assert.equal((await call({method:'PUT',body:b})).status,403);await query(restore,[owner]);}
 const beforeFailure=await call();const broken=createProductDetails({connect:async()=>({query:async(sql,args)=>{if(sql.startsWith('INSERT INTO audit_log'))throw Error('Synthetic audit failure');return query(sql,args);},release(){}})});assert.equal((await call({method:'PUT',body:{...b,expectedVersion:beforeFailure.version,priceCents:850}},broken)).status,503);assert.equal((await call()).priceCents,beforeFailure.priceCents,'failed audit rolls back price update');
 const latest=await call();assert.equal((await call({method:'PUT',body:{...b,expectedVersion:latest.version,priceCents:0,tax:0}})).status,200,'zero price and tax are retained');
 await query('UPDATE products SET active=false WHERE id=$1',[product]);assert.equal((await call()).status,404);
 console.log('Product details SQL passed: owner access, tenant/category isolation, persisted name/price/tax, version conflicts, identical replay, strict input, revoked sessions and retained historical prices/photos.');
}finally{await lite.close();}
