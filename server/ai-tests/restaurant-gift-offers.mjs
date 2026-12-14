import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {createHash,randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createRestaurantGiftHttp} from '../restaurant-gift-http.js';
import {createCanvas} from '@napi-rs/canvas';
import {migrateGiftMedia} from '../restaurant-gift-media.js';
import {migrateGiftOffers} from '../restaurant-gift-offers.js';
const db=new PGlite(),pool={connect:async()=>({query:(...x)=>db.query(...x),release(){}})};
const c1=randomUUID(),c2=randomUUID(),u1=randomUUID(),u2=randomUUID(),u3=randomUUID(),r1=randomUUID(),r2=randomUUID(),r3=randomUUID();
const hash=x=>createHash('sha256').update(x).digest('hex');
try{
 await db.exec(`CREATE TABLE companies(id uuid PRIMARY KEY);CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid REFERENCES companies(id),role text,status text,must_change_password boolean);CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid REFERENCES companies(id),name text,logo_data text);CREATE TABLE sessions(token_hash text PRIMARY KEY,user_id uuid REFERENCES users(id),expires_at timestamptz);CREATE TABLE platform_admins(user_id uuid PRIMARY KEY,active boolean);CREATE TABLE support_conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid,user_id uuid,subject text,status text);CREATE TABLE support_messages(id bigserial PRIMARY KEY,conversation_id uuid,author_kind text,author_user_id uuid,content text);CREATE TABLE mail_test(dedupe text PRIMARY KEY,recipient text,message jsonb);`);
 await db.query('INSERT INTO companies VALUES($1),($2)',[c1,c2]);
 await db.query("INSERT INTO users VALUES($1,$4,'owner','active',false),($2,$5,'owner','active',false),($3,$5,'admin','active',false)",[u1,u2,u3,c1,c2]);
 await db.query("INSERT INTO restaurants(id,company_id,name) VALUES($1,$4,'Bella'),($2,$4,'Zweiter Standort'),($3,$5,'Fremd')",[r1,r2,r3,c1,c2]);
 for(const [token,u] of [['owner',u1],['other',u2],['admin',u3]])await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 day')",[hash(token),u]);
 await db.query('INSERT INTO platform_admins VALUES($1,true)',[u3]);
 await migrateGiftOffers(db);await migrateGiftOffers(db);await migrateGiftMedia(db);await migrateGiftMedia(db);
 const handler=createRestaurantGiftHttp(pool,{enabled:true,enqueueMail:(c,k,to,m)=>c.query('INSERT INTO mail_test VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[k,to,JSON.stringify(m)])});
 async function call(token,rid,body,fn=handler){
 const req=Readable.from(body?[JSON.stringify(body)]:[]);req.url='/api/v1/restaurant-gifts?restaurantId='+rid;req.method=body?'POST':'GET';req.headers={authorization:token?'Bearer '+token:'','content-type':'application/json'};
 let status,result;const res={writeHead(s,h){status=s;assert.equal(h['cache-control'],'no-store')},end(b){result=JSON.parse(b)}};
 assert.equal(await fn(req,res),true);return {status,...result};
 }
 async function adminList(token,q=''){
 const req=Readable.from([]);req.url='/api/v1/restaurant-gifts/admin?q='+encodeURIComponent(q);req.method='GET';req.headers={authorization:token?'Bearer '+token:''};let status,result;
 const res={writeHead(s,h){status=s;assert.equal(h['cache-control'],'no-store')},end(b){result=JSON.parse(b)}};
 assert.equal(await handler(req,res),true);return {status,...result};
 }
 assert.equal((await adminList('')).status,401);assert.equal((await adminList('owner')).status,403);assert.equal((await adminList('admin','Bella')).restaurants[0].id,r1);assert.equal((await adminList('admin','unbekannt')).restaurants.length,0);
 const draft={title:'Gutschein',faceValueCents:5000,quantity:10},requestId=randomUUID(),create={action:'create',requestId,draft};
 assert.equal((await call('',r1)).status,401);
 assert.equal((await call('owner',r1,null,createRestaurantGiftHttp(pool))).status,404);
 assert.equal((await call('other',r1)).status,404);
 const a=await call('admin',r1,create);assert.equal(a.status,200,JSON.stringify(a));assert.equal(a.offer.design,'standard');
 const again=await call('admin',r1,create);assert.equal(again.offer.id,a.offer.id);
 assert.equal((await call('admin',r1,{...create,draft:{...draft,quantity:20}})).status,409);
 assert.equal((await call('owner',r2)).offers.length,0);
 const approve={action:'approve',id:a.offer.id,revision:a.offer.revision};
 assert.equal((await call('admin',r1,approve)).status,403);
 assert.equal((await call('owner',r2,approve)).status,409);
 const b=await call('owner',r1,approve);assert.equal(b.offer.state,'approved');
 assert.equal((await call('owner',r1,approve)).status,409);
 const w=await call('owner',r1,{action:'withdraw',id:b.offer.id,revision:b.offer.revision});assert.equal(w.offer.state,'withdrawn');
 const canvas=createCanvas(24,12);canvas.getContext('2d').fillRect(0,0,24,12);const png='data:image/png;base64,'+canvas.toBuffer('image/png').toString('base64');
 await db.query('UPDATE restaurants SET logo_data=$2 WHERE id=$1',[r1,png]);assert.equal((await call('owner',r1)).restaurant.logo,png);
 const custom={...create,requestId:randomUUID(),image:png};const customResult=await call('owner',r1,custom);assert.equal(customResult.status,200,JSON.stringify(customResult));assert.equal(customResult.offer.design,'custom');assert.equal((await call('owner',r1,custom)).offer.id,customResult.offer.id);
 assert.equal((await call('owner',r2,{...create,requestId:randomUUID(),draft:{...draft,design:'custom',artworkId:customResult.offer.artwork_id}})).status,400);
 assert.equal((await call('owner',r1,{...create,requestId:randomUUID(),image:'data:image/png;base64,AAAA'})).status,400);
 const help={action:'support',requestId:randomUUID(),message:'Bitte Motiv mit Logo gestalten',attachment:png};const hr=await call('owner',r1,help);assert.equal(hr.status,200,JSON.stringify(hr));assert.equal((await call('owner',r1,help)).conversationId,hr.conversationId);
 assert.equal((await call('owner',r1,{...help,message:'Anderes Motiv'})).status,409);
 assert.equal((await call('admin',r1,help)).status,403);
 assert.equal((await call('admin',r1)).support[0].conversation_id,hr.conversationId);const list=await adminList('admin');assert.equal(list.restaurants[0].id,r1);assert.equal(list.restaurants[0].help_count,1);assert.equal(list.restaurants[0].draft_count,1);
 assert.match((await call('admin',r1)).support[0].message,/Bitte Motiv mit Logo gestalten/);
 assert.match((await call('admin',r1)).support[0].image,/^data:image\/png;base64,/);
 assert.equal((await call('owner',r2)).support.length,0);
 assert.equal((await db.query('SELECT count(*)::int n FROM mail_test')).rows[0].n,1);
 assert.equal((await db.query('SELECT recipient FROM mail_test')).rows[0].recipient,'info@bringness.de');
 assert.equal((await db.query('SELECT status FROM support_conversations WHERE id=$1',[hr.conversationId])).rows[0].status,'needs_admin');
 await db.query("UPDATE users SET status='inactive' WHERE id=$1",[u1]);assert.equal((await call('owner',r1)).status,401);
 console.log('PASS: HTTP authentication, disabled route, tenant/location isolation, admin draft, idempotent create, owner approval, revision and withdrawal');
}finally{await db.close()}
