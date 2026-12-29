import {confirmedPayment} from './confirmed-delivery.js';
import webpush from 'web-push';
import {sessionHash} from './shop-account.js';
import {readJsonObject} from './http-body.js';
import {deliveryUuid} from './delivery-online-release.js';

export function validDeliverySubscription(sub){
 if(!sub||typeof sub.endpoint!=='string'||sub.endpoint.length>2048||!sub.keys)return false;
 try{
  const u=new URL(sub.endpoint);
  const host=u.hostname;
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||
   !(host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='web.push.apple.com'||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com')))return false;
  return /^[A-Za-z0-9_-]{87}$/.test(sub.keys.p256dh)&&/^[A-Za-z0-9_-]{22}$/.test(sub.keys.auth);
 }catch{return false;}
}
export async function migrateDeliveryOrderPush(pool){
 await pool.query(`
 CREATE TABLE IF NOT EXISTS delivery_push_subscriptions(
  endpoint text PRIMARY KEY, restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  token_hash text NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  subscription jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS delivery_order_push(
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  endpoint text NOT NULL REFERENCES delivery_push_subscriptions(endpoint) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'pending', attempts int NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(order_id,endpoint));
 CREATE OR REPLACE FUNCTION queue_delivery_order_push() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN
  IF NEW.state='paid' AND NEW.pos_order_id IS NOT NULL AND (TG_OP='INSERT' OR OLD.state IS DISTINCT FROM NEW.state) THEN
   INSERT INTO delivery_order_push(order_id,endpoint)
   SELECT NEW.pos_order_id,p.endpoint FROM delivery_push_subscriptions p
   JOIN sessions s ON s.token_hash=p.token_hash AND s.expires_at>now()
   JOIN users u ON u.id=s.user_id AND u.company_id=NEW.company_id AND u.status='active'
   AND u.role='owner' AND NOT coalesce(u.must_change_password,false)
   JOIN restaurants r ON r.id=p.restaurant_id AND r.company_id=u.company_id
   JOIN orders o ON o.id=NEW.pos_order_id AND o.restaurant_id=r.id AND ${confirmedPayment('o','NEW')}
   WHERE p.restaurant_id=NEW.restaurant_id ON CONFLICT DO NOTHING;
  END IF; RETURN NEW;
 END $$;
 DROP TRIGGER IF EXISTS delivery_order_push_trigger ON delivery_checkout_intents;
 CREATE TRIGGER delivery_order_push_trigger AFTER INSERT OR UPDATE OF state ON delivery_checkout_intents
 FOR EACH ROW EXECUTE FUNCTION queue_delivery_order_push();`);
}
const eligible=`FROM delivery_order_push p JOIN delivery_push_subscriptions d ON d.endpoint=p.endpoint
 JOIN sessions s ON s.token_hash=d.token_hash AND s.expires_at>now()
 JOIN users u ON u.id=s.user_id AND u.status='active' AND u.role='owner' AND NOT coalesce(u.must_change_password,false)
 JOIN restaurants r ON r.id=d.restaurant_id AND r.company_id=u.company_id
 JOIN orders o ON o.id=p.order_id AND o.restaurant_id=r.id AND o.qr_ready_at IS NULL AND o.pickup_collected_at IS NULL
 JOIN delivery_checkout_intents i ON i.pos_order_id=o.id AND i.restaurant_id=r.id AND i.company_id=r.company_id AND ${confirmedPayment()}`;
export function createDeliveryOrderPush(pool,{env=process.env,enabled=true,send=(sub,payload)=>webpush.sendNotification(sub,payload,{TTL:600,urgency:'high',timeout:10000,vapidDetails:{subject:env.VAPID_SUBJECT||'mailto:info@bringness.de',publicKey:env.VAPID_PUBLIC_KEY,privateKey:env.VAPID_PRIVATE_KEY}})}={}){
 let busy=false;
 async function tick(){
  if(!enabled||busy||!env.VAPID_PUBLIC_KEY||!env.VAPID_PRIVATE_KEY)return;
  busy=true;
  try{
   await pool.query("DELETE FROM delivery_order_push WHERE created_at<now()-interval '1 day'");
   await pool.query("DELETE FROM delivery_push_subscriptions d WHERE NOT EXISTS (SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id JOIN restaurants r ON r.id=d.restaurant_id AND r.company_id=u.company_id WHERE s.token_hash=d.token_hash AND s.expires_at>now() AND u.status='active' AND u.role='owner' AND NOT coalesce(u.must_change_password,false))");
   const rows=(await pool.query(`SELECT p.order_id,p.endpoint ${eligible} WHERE p.state='pending' AND p.next_at<=now() AND p.created_at>now()-interval '15 minutes' ORDER BY p.next_at LIMIT 20`)).rows;
   for(const row of rows){
    const claim=(await pool.query(`UPDATE delivery_order_push SET attempts=attempts+1,next_at=now()+interval '60 seconds'
     WHERE order_id=$1 AND endpoint=$2 AND state='pending' AND next_at<=now() AND attempts<5
     AND created_at>now()-interval '15 minutes' RETURNING attempts`,[row.order_id,row.endpoint])).rows[0];
    if(!claim)continue;
    const live=(await pool.query(`SELECT d.subscription,d.token_hash,i.quote->>'paymentMode' AS payment_mode ${eligible} WHERE p.order_id=$1 AND p.endpoint=$2 AND p.state='pending'`,[row.order_id,row.endpoint])).rows[0];
    if(!live||!validDeliverySubscription(live.subscription))continue;
    try{
     await send(live.subscription,JSON.stringify({orderId:row.order_id,title:live.payment_mode==='test'?'Neue Bringness-Testbestellung':'Neue Bringness-Bestellung',body:live.payment_mode==='test'?'Testbestellung bezahlt – keine Abbuchung.':'Eine bezahlte Liefer- oder Abholbestellung ist eingegangen.'}));
     await pool.query("UPDATE delivery_order_push SET state='sent' WHERE order_id=$1 AND endpoint=$2",[row.order_id,row.endpoint]);
    }catch(error){
     if([404,410].includes(error.statusCode))await pool.query('DELETE FROM delivery_push_subscriptions WHERE endpoint=$1 AND token_hash=$2',[row.endpoint,live.token_hash]);
     else if(claim.attempts>=5)await pool.query("UPDATE delivery_order_push SET state='failed' WHERE order_id=$1 AND endpoint=$2",[row.order_id,row.endpoint]);
    }
   }
  }finally{busy=false;}
 }
 async function handle(req,res){
  const url=new URL(req.url,'http://local');
  if(url.pathname!=='/api/v1/pos/delivery-push')return false;
  const reply=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));return true;};
  if(!['GET','POST','DELETE'].includes(req.method))return reply(405,{error:'Methode nicht erlaubt.'});
  const token=/^Bearer (\S{1,512})$/.exec(req.headers.authorization??'')?.[1];
  if(!token)return reply(401,{error:'Bitte anmelden.'});
  if(req.method!=='GET'&&!['https://bringness.de','https://bringness-pos.de'].includes(req.headers.origin))return reply(403,{error:'Ungültiger Ursprung.'});
  try{
   const hash=sessionHash(token);
   const actor=(await pool.query("SELECT u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active' AND u.role IN ('owner','admin','manager') AND NOT coalesce(u.must_change_password,false)",[hash])).rows[0];
   if(!actor)return reply(403,{error:'Kein Zugriff auf Lieferbestellungen.'});
   const badgeOnly=req.method==='GET'&&url.searchParams.has('restaurantId');
   if(!badgeOnly&&actor.role!=='owner')return reply(403,{error:'Die mobile Liefer-App ist nur für Betriebsinhaber verfügbar.'});
   if(req.method==='GET'){
    const restaurants=(await pool.query('SELECT id,name FROM restaurants WHERE company_id=$1 ORDER BY name,id',[actor.company_id])).rows;
    const rid=url.searchParams.get('restaurantId');
    if(rid&&!restaurants.some(r=>r.id===rid))return reply(404,{error:'Betrieb nicht gefunden.'});
    const pending=rid?(await pool.query(`SELECT o.id FROM orders o JOIN delivery_checkout_intents i ON i.pos_order_id=o.id AND i.restaurant_id=o.restaurant_id AND i.company_id=$2 AND ${confirmedPayment()}
      WHERE o.restaurant_id=$1 AND o.qr_ready_at IS NULL AND o.pickup_collected_at IS NULL ORDER BY o.created_at DESC LIMIT 200`,[rid,actor.company_id])).rows:[];
    return reply(200,{restaurants,pending:pending.map(r=>r.id),publicKey:!badgeOnly&&enabled?env.VAPID_PUBLIC_KEY||null:null});
   }
   const input=await readJsonObject(req,{maxBytes:4096});
   if(req.method==='DELETE'){
    if(typeof input.endpoint!=='string'||input.endpoint.length>2048)return reply(400,{error:'Ungültiges Abonnement.'});
    await pool.query('DELETE FROM delivery_push_subscriptions WHERE endpoint=$1 AND token_hash=$2',[input.endpoint,hash]);
    return reply(200,{ok:true});
   }
   if(!enabled||!env.VAPID_PUBLIC_KEY||!env.VAPID_PRIVATE_KEY)return reply(503,{error:'Push derzeit nicht verfügbar.'});
   if(!deliveryUuid(input.restaurantId)||!validDeliverySubscription(input.subscription))return reply(400,{error:'Ungültiges Push-Abonnement.'});
   const sub=input.subscription, db=await pool.connect();
   try{
    await db.query('BEGIN');
    const allowed=(await db.query(`SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id
     JOIN sessions s ON s.user_id=u.id WHERE r.id=$1 AND s.token_hash=$2 AND s.expires_at>now()
     AND u.status='active' AND u.role='owner' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF r,u,s`,[input.restaurantId,hash])).rows[0];
    if(!allowed){await db.query('ROLLBACK');return reply(404,{error:'Betrieb nicht gefunden.'});}
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[sub.endpoint]);
    const previous=(await db.query('SELECT restaurant_id,token_hash,subscription FROM delivery_push_subscriptions WHERE endpoint=$1 FOR UPDATE',[sub.endpoint])).rows[0];
    if(previous&&(previous.subscription.keys.auth!==sub.keys.auth||previous.subscription.keys.p256dh!==sub.keys.p256dh)){await db.query('ROLLBACK');return reply(409,{error:'Push-Abonnement muss auf diesem Gerät erneuert werden.'});}
    if(previous&&previous.token_hash===hash&&previous.restaurant_id===input.restaurantId){await db.query('COMMIT');return reply(200,{ok:true});}
    await db.query('DELETE FROM delivery_push_subscriptions WHERE endpoint=$1',[sub.endpoint]);
    await db.query('INSERT INTO delivery_push_subscriptions(endpoint,restaurant_id,token_hash,subscription) VALUES($1,$2,$3,$4)',[sub.endpoint,input.restaurantId,hash,JSON.stringify({endpoint:sub.endpoint,keys:{p256dh:sub.keys.p256dh,auth:sub.keys.auth}})]);
    await db.query('COMMIT');
   }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
   return reply(200,{ok:true});
  }catch(error){return reply(error.status||503,{error:error.status?error.message:'Lieferbenachrichtigung momentan nicht verfügbar.'});}
 }
 return {handle,tick};
}
