import webpush from 'web-push';
import {createHash} from 'node:crypto';
import {validDeliverySubscription} from './delivery-order-push.js';
import {confirmedPayment} from './confirmed-delivery.js';
const digest=t=>createHash('sha256').update(t).digest('hex');
const fail=(message,status)=>{throw Object.assign(Error(message),{status});};
export async function migrateDriverOrderPush(db){
 await db.query(`CREATE TABLE IF NOT EXISTS driver_push_subscriptions(
 endpoint text PRIMARY KEY, token_hash text NOT NULL REFERENCES driver_sessions(token_hash) ON DELETE CASCADE,
 subscription jsonb NOT NULL);
 CREATE TABLE IF NOT EXISTS driver_order_push(
 endpoint text NOT NULL REFERENCES driver_push_subscriptions(endpoint) ON DELETE CASCADE,
 order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,event text NOT NULL CHECK(event IN ('new','ready')),
 created_at timestamptz NOT NULL DEFAULT now(), next_at timestamptz NOT NULL DEFAULT now(),
 attempts int NOT NULL DEFAULT 0, state text NOT NULL DEFAULT 'pending', PRIMARY KEY(endpoint,order_id,event));`);
}
const scope=`FROM driver_push_subscriptions p JOIN driver_sessions s ON s.token_hash=p.token_hash
 JOIN driver_accounts d ON d.id=s.driver_id AND d.active
 JOIN restaurants r ON r.id=d.restaurant_id JOIN orders o ON o.restaurant_id=r.id AND o.pickup_collected_at IS NULL
 JOIN delivery_checkout_intents i ON i.pos_order_id=o.id AND i.restaurant_id=r.id AND i.company_id=r.company_id
 AND i.quote->>'mode'='delivery' AND ${confirmedPayment()}
 LEFT JOIN driver_assignments a ON a.order_id=o.id`;
const eligible=`(a.order_id IS NULL OR (a.driver_id=d.id AND a.state<>'delivered'))`;
// A device subscription is independent of the login expiry. Logout, reset and revocation delete the session and cascade the subscription.
export function createDriverOrderPush(pool,{enabled=true,env=process.env,send=(sub,payload)=>webpush.sendNotification(sub,payload,{TTL:3600,urgency:'high',timeout:10000,vapidDetails:{subject:env.VAPID_SUBJECT||'mailto:info@bringness.de',publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY}})}={}){
 const configured=()=>enabled&&env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_KEY;
 async function config(db,token){
  if(!/^[a-f0-9]{64}$/.test(token||''))fail('Bitte anmelden',401);
  const h=digest(token);
  if(!(await db.query('SELECT 1 FROM driver_sessions s JOIN driver_accounts d ON d.id=s.driver_id WHERE s.token_hash=$1 AND s.expires_at>now() AND d.active FOR SHARE OF s,d',[h])).rows.length)fail('Bitte anmelden',401);
  return {publicKey:configured()?env.VAPID_PUBLIC_KEY:null};
 }
 async function subscribe(db,token,sub){
  await config(db,token);
  if(!configured())fail('Push derzeit nicht verfügbar.',503);
  if(!validDeliverySubscription(sub))fail('Ungültiges Push-Abonnement.',400);
  const h=digest(token);
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[sub.endpoint]);
  const old=(await db.query('SELECT p.token_hash,p.subscription,s.driver_id FROM driver_push_subscriptions p JOIN driver_sessions s ON s.token_hash=p.token_hash WHERE p.endpoint=$1 FOR UPDATE OF p',[sub.endpoint])).rows[0];
  if(old&&(old.subscription.keys.auth!==sub.keys.auth||old.subscription.keys.p256dh!==sub.keys.p256dh))fail('Push-Abonnement auf diesem Gerät erneuern.',409);
  if(old?.token_hash===h)return {ok:true};
  if(old){const owner=(await db.query('SELECT driver_id FROM driver_sessions WHERE token_hash=$1',[h])).rows[0];if(owner?.driver_id===old.driver_id){await db.query('UPDATE driver_push_subscriptions SET token_hash=$2 WHERE endpoint=$1',[sub.endpoint,h]);return {ok:true};}}
  await db.query('DELETE FROM driver_push_subscriptions WHERE endpoint=$1',[sub.endpoint]);
  await db.query('INSERT INTO driver_push_subscriptions(endpoint,token_hash,subscription) VALUES($1,$2,$3)',[sub.endpoint,h,JSON.stringify({endpoint:sub.endpoint,keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh}})]);
  return {ok:true};
 }
 let busy=false;
 async function tick(){
  if(!configured()||busy)return;busy=true;
  try{
   await pool.query("DELETE FROM driver_push_subscriptions p WHERE NOT EXISTS (SELECT 1 FROM driver_sessions s JOIN driver_accounts d ON d.id=s.driver_id WHERE s.token_hash=p.token_hash AND d.active)");
   await pool.query("DELETE FROM driver_order_push p USING orders o WHERE p.order_id=o.id AND o.pickup_collected_at IS NOT NULL AND p.created_at<now()-interval '1 day'");
   await pool.query(`INSERT INTO driver_order_push(endpoint,order_id,event)
    SELECT p.endpoint,o.id,'new' ${scope} WHERE ${eligible}
    UNION SELECT p.endpoint,o.id,'ready' ${scope} WHERE a.driver_id=d.id AND a.state IN ('assigned','accepted') AND o.qr_ready_at IS NOT NULL
    ON CONFLICT DO NOTHING`);
   const rows=(await pool.query("SELECT endpoint,order_id,event FROM driver_order_push WHERE state='pending' AND next_at<=now() AND attempts<5 ORDER BY next_at LIMIT 20")).rows;
   for(const row of rows){
    const args=[row.endpoint,row.order_id,row.event];
    const claim=(await pool.query("UPDATE driver_order_push SET attempts=attempts+1,next_at=now()+interval '60 seconds' WHERE endpoint=$1 AND order_id=$2 AND event=$3 AND state='pending' AND next_at<=now() AND attempts<5 RETURNING attempts",args)).rows[0];
    if(!claim)continue;
    const target=(await pool.query(`SELECT p.subscription,p.token_hash,o.source='shop_pickup_test' AS test ${scope} WHERE p.endpoint=$1 AND o.id=$2 AND ${eligible} AND ($3='new' OR (a.driver_id=d.id AND a.state IN ('assigned','accepted') AND o.qr_ready_at IS NOT NULL))`,args)).rows[0];
    if(!target||!validDeliverySubscription(target.subscription)){await pool.query("UPDATE driver_order_push SET state='failed' WHERE endpoint=$1 AND order_id=$2 AND event=$3",args);continue;}
    try{
     await send(target.subscription,JSON.stringify({orderId:row.order_id,event:row.event,test:target.test}));
     await pool.query("UPDATE driver_order_push SET state='sent' WHERE endpoint=$1 AND order_id=$2 AND event=$3",args);
    }catch(error){
     if([404,410].includes(error.statusCode))await pool.query('DELETE FROM driver_push_subscriptions WHERE endpoint=$1 AND token_hash=$2',[row.endpoint,target.token_hash]);
     else if(claim.attempts>=5)await pool.query("UPDATE driver_order_push SET state='failed' WHERE endpoint=$1 AND order_id=$2 AND event=$3",args);
    }
   }
  }finally{busy=false;}
 }
 return {config,subscribe,tick};
}
