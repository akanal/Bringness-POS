import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {migrateDeliveryOrderPush,createDeliveryOrderPush} from '../delivery-order-push.js';
const connectionString=process.env.DELIVERY_PUSH_TEST_DATABASE_URL;
if(!connectionString)throw Error('Missing isolated PostgreSQL test connection');
const schema='delivery_push_'+randomUUID().replaceAll('-','');
const admin=new pg.Pool({connectionString,max:1});
let pool;
try{
 await admin.query('CREATE SCHEMA '+schema);
 pool=new pg.Pool({connectionString,options:'-c search_path='+schema,max:4});
 await pool.query(`
 CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid NOT NULL,role text,status text,must_change_password boolean);
 CREATE TABLE sessions(token_hash text PRIMARY KEY,user_id uuid REFERENCES users(id),expires_at timestamptz);
 CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid NOT NULL);
 CREATE TABLE orders(id uuid PRIMARY KEY,restaurant_id uuid REFERENCES restaurants(id),source text,status text,qr_ready_at timestamptz,pickup_collected_at timestamptz);
 CREATE TABLE delivery_checkout_intents(id uuid PRIMARY KEY,company_id uuid,restaurant_id uuid,pos_order_id uuid,state text,quote jsonb DEFAULT '{}'::jsonb);
 `);
 await migrateDeliveryOrderPush(pool);await migrateDeliveryOrderPush(pool);
 const a=randomUUID(),b=randomUUID(),r=randomUUID(),other=randomUUID(),owner=randomUUID(),outsider=randomUUID(),expired=randomUUID(),manager=randomUUID();
 const endpoint='https://fcm.googleapis.com/fcm/send/',sub=name=>({endpoint:endpoint+name,keys:{auth:'A'.repeat(22),p256dh:'A'.repeat(87)}});
 await pool.query("INSERT INTO users VALUES($1,$2,'owner','active',false),($3,$4,'owner','active',false),($5,$2,'manager','active',false),($6,$2,'manager','active',false)",[owner,a,outsider,b,expired,manager]);
 await pool.query("INSERT INTO sessions VALUES('a',$1,now()+interval '1 hour'),('b',$2,now()+interval '1 hour'),('expired',$3,now()-interval '1 hour'),('manager',$4,now()+interval '1 hour')",[owner,outsider,expired,manager]);
 await pool.query('INSERT INTO restaurants VALUES($1,$2),($3,$4)',[r,a,other,b]);
 for(const [name,rid,hash] of [['a',r,'a'],['b',other,'b'],['expired',r,'expired'],['wrong',r,'b'],['manager',r,'manager']])await pool.query('INSERT INTO delivery_push_subscriptions(endpoint,restaurant_id,token_hash,subscription) VALUES($1,$2,$3,$4)',[endpoint+name,rid,hash,JSON.stringify(sub(name))]);
 const order=randomUUID();
 await pool.query("INSERT INTO orders VALUES($1,$2,'shop_delivery_live','paid',NULL,NULL)",[order,r]);
 await pool.query("INSERT INTO delivery_checkout_intents VALUES($1,$2,$3,$1,'open')",[order,a,r]);
 assert.equal((await pool.query('SELECT * FROM delivery_order_push')).rowCount,0);
 const db=await pool.connect();try{await db.query('BEGIN');await db.query("UPDATE delivery_checkout_intents SET state='paid' WHERE id=$1",[order]);await db.query('ROLLBACK');}finally{db.release();}
 assert.equal((await pool.query('SELECT * FROM delivery_order_push')).rowCount,0);
 await pool.query("UPDATE delivery_checkout_intents SET state='paid' WHERE id=$1",[order]);
 await pool.query("UPDATE delivery_checkout_intents SET state='paid' WHERE id=$1",[order]);
 assert.deepEqual((await pool.query('SELECT endpoint FROM delivery_order_push')).rows,[{endpoint:endpoint+'a'}]);
 const messages=[],env={VAPID_PUBLIC_KEY:'synthetic',VAPID_PRIVATE_KEY:'synthetic'};
 const worker=()=>createDeliveryOrderPush(pool,{env,send:async(s,body)=>{messages.push([s.endpoint,JSON.parse(body).orderId]);}});
 await Promise.all([worker().tick(),worker().tick()]);
 assert.deepEqual(messages,[[endpoint+'a',order]]);
 assert.equal((await pool.query('SELECT state FROM delivery_order_push')).rows[0].state,'sent');
 const order2=randomUUID();
 await pool.query("INSERT INTO orders VALUES($1,$2,'shop_delivery_live','paid',NULL,NULL)",[order2,r]);
 await pool.query("INSERT INTO delivery_checkout_intents VALUES($1,$2,$3,$1,'paid')",[order2,a,r]);
 await pool.query("DELETE FROM sessions WHERE token_hash='a'");
 await worker().tick();
 assert.equal(messages.length,1);
 assert.equal((await pool.query('SELECT * FROM delivery_order_push')).rowCount,0);
 console.log('PostgreSQL: paid transition/rollback, tenant and session boundaries, concurrent worker claim, revocation passed.');
}finally{
 if(pool)await pool.end();
 await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();
}
