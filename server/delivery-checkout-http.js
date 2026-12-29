import {confirmedPayment} from './confirmed-delivery.js';
import {paymentErrorInfo} from './payment-error-codes.js';
import {createMerchantLivePaymentAdapter} from './merchant-live-payment-adapter.js';
import {createDeliveryCheckoutStore} from './delivery-checkout-store.js';
import {storefrontCustomer} from './storefront-customer.js';
import {resolveDeliveryAddress} from './delivery-address-proof.js';
import {deliveryUuid,deliveryError} from './delivery-online-release.js';
import {readJsonObject,readRequestBytes} from './http-body.js';
import {paymentId} from './shop-provider-proof.js';
import {sessionHash} from './shop-account.js';
import {createShopRegistrationLimiter} from './shop-registration-limiter.js';

export function createDeliveryCheckoutRuntime(pool,{connections,publicOrigin='https://bringness.de',fetcher=globalThis.fetch,verifyAddress,adapter:providedAdapter}={}){
 const store=createDeliveryCheckoutStore(pool,{verifyAddress:verifyAddress??((address,postcode)=>resolveDeliveryAddress(address,postcode,{fetcher}))});
 const configured=connections?.configured===true;
 const adapter=providedAdapter??(configured?createMerchantLivePaymentAdapter({loadApprovedOrder:store.loadApprovedOrder,
  loadConnection:connections.loadConnection,withAccessToken:connections.withAccessToken,publicOrigin,fetcher,delivery:true}):null);
 const limiter=createShopRegistrationLimiter({limit:15,windowMs:60000,globalLimit:1200});
 let ticking=false;
 async function reconcile(id,{fresh=false}={}){
  let row=await store.load(id);if(!row)return;
  if(row.state==='paid'&&!adapter){await store.commission(row);return;}
  if(!adapter||['failed','expired','canceled'].includes(row.state)||(row.state==='review'&&!row.adjustment))return;
  if(row.state==='paid'&&!row.commission_recorded)await store.commission(row);
  const claimed=await pool.query(`UPDATE delivery_checkout_intents SET next_check_at=clock_timestamp()+interval '30 seconds'
   WHERE id=$1 AND (next_check_at<=clock_timestamp() OR $2) RETURNING notification_id`,[id,fresh]);
  if(!claimed.rows.length)return;
  try{
   const proof=fresh?await adapter.createPayment(id):row.provider_payment_id?await adapter.readPayment(id):await adapter.recoverPayment(id);
   if(proof)row=await store.applyProof(id,proof);
   else await store.uncertain(id);
   await store.commission(row);
   if(row.state==='review'&&row.adjustment)await pool.query(`UPDATE delivery_checkout_intents SET notification_id=NULL,
    next_check_at=clock_timestamp()+interval '1 hour' WHERE id=$1 AND state='review' AND notification_id IS NOT DISTINCT FROM $2::uuid`,[id,claimed.rows[0].notification_id]);
   if(row.state==='paid')await pool.query("UPDATE delivery_checkout_intents SET notification_id=NULL,next_check_at=clock_timestamp()+interval '15 minutes' WHERE id=$1 AND state='paid' AND notification_id IS NOT DISTINCT FROM $2::uuid",[id,claimed.rows[0].notification_id]);
  }catch(error){
   await store.uncertain(id);
   // Keep diagnostic codes from the concurrent hotfix, never raw provider/SQL messages.
   const diagnostic=['LIVE_PROVIDER_UNCERTAIN','LIVE_PROVIDER_NOT_READY','LIVE_ORDER_NOT_APPROVED','LIVE_CREATION_NOT_RESERVED','LIVE_MERCHANT_CHANGED','LIVE_CHECKOUT_INVALID','LIVE_PAYMENT_MISMATCH','LIVE_MULTIPLE_PAYMENTS','LIVE_PAID_TIME_MISSING'].includes(error?.message)?error.message:error?.code==='DELIVERY_PAYMENT_CONFLICT'?'DELIVERY_PAYMENT_CONFLICT':'CHECKOUT_UNCERTAIN';
   const providerStatus=Number.isInteger(error?.providerStatus)&&error.providerStatus>=400&&error.providerStatus<=599?error.providerStatus:null;
   if(fresh)console.error('BRG-PAY-03 checkout',diagnostic,providerStatus??'');
   if(fresh&&['LIVE_PROVIDER_NOT_READY','LIVE_ORDER_NOT_APPROVED','LIVE_CREATION_NOT_RESERVED'].includes(error.message))await pool.query("UPDATE delivery_checkout_intents SET state='failed' WHERE id=$1 AND provider_payment_id IS NULL AND state='uncertain'",[id]);
   if(/LIVE_(PAYMENT_MISMATCH|MULTIPLE_PAYMENTS|PAID_TIME_MISSING)/.test(error.message)||error.code==='DELIVERY_PAYMENT_CONFLICT'){
    const db=await pool.connect();try{await db.query('BEGIN');
     await db.query("UPDATE delivery_checkout_intents SET state='review' WHERE id=$1",[id]);
     await db.query("UPDATE orders SET status='payment_review' WHERE id=$1 AND ((source='shop_delivery_live' AND status='paid') OR (source='shop_pickup_test' AND status='test_paid'))",[id]);
     await db.query('COMMIT');
    }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
   }
   // The durable intent remains recoverable. No second creation POST.
   if(fresh&&error.message==='LIVE_PROVIDER_NOT_READY')throw Object.assign(deliveryError(409,'Mollie hat den Zahlungsempfang des Betriebs noch nicht bestätigt.'),{code:'LIVE_PROFILE_CANNOT_RECEIVE_PAYMENTS'});
   if(fresh&&providerStatus)throw Object.assign(deliveryError(503,'BRG-PAY-03 Mollie: HTTP '+providerStatus+' ('+diagnostic+').'),{code:'LIVE_PROVIDER_UNCERTAIN'});
  }
 }
 async function tick(){
  if(ticking||!adapter)return; ticking=true;
  try{
   const rows=(await pool.query(`SELECT id FROM delivery_checkout_intents WHERE next_check_at<=clock_timestamp()
    AND created_at<clock_timestamp()-interval '1 minute'
    AND (state IN ('creating','uncertain','open','pending','authorized') OR
      (state='review' AND adjustment IS NOT NULL AND (notification_id IS NOT NULL OR adjustment->>'verified'='false' OR (adjustment->>'disputed')::bigint>0)) OR
      (state='paid' AND (notification_id IS NOT NULL OR NOT commission_recorded OR created_at>clock_timestamp()-interval '14 days')))
    ORDER BY next_check_at,id LIMIT 10`)).rows;
   for(const row of rows)await reconcile(row.id);
  }finally{ticking=false;}
 }
 async function handle(req,res){
  const url=new URL(req.url,'http://local'),path=url.pathname;
  const base='/api/v1/delivery-portal/';
  const mobile=path.startsWith('/api/v1/pos/delivery-app/');
  const orderPath=mobile?path.replace('/api/v1/pos/delivery-app/orders','/api/v1/pos/delivery-orders'):path;
  const list=orderPath==='/api/v1/pos/delivery-orders';
  const fulfillment=/^\/api\/v1\/pos\/delivery-orders\/([a-f0-9-]{36})\/fulfillment$/.exec(orderPath);
  const details=/^\/api\/v1\/pos\/delivery-orders\/([a-f0-9-]{36})$/.exec(orderPath);
  if(![base+'checkout',base+'payment-status',base+'payment-notification'].includes(path)&&!fulfillment&&!details&&!list)return false;
  const send=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));return true;};
  try{
   if(fulfillment||details||list){
    if(req.method!==((details||list)?'GET':'POST'))return send(405,{error:'Methode nicht erlaubt.'});
    const token=/^Bearer (\S{1,512})$/.exec(req.headers.authorization??'')?.[1];
    if(!token)throw deliveryError(401,'Bitte anmelden.');
    if(!details&&!list&&![publicOrigin,'https://bringness-pos.de'].includes(req.headers.origin))throw deliveryError(403,'Ungültiger Ursprung.');
    const input=(details||list)?{status:'details'}:await readJsonObject(req,{maxBytes:2048});
    if(!details&&!list&&!['ready','complete'].includes(input.status))throw deliveryError(400,'Status ist ungültig.');
    const db=await pool.connect();try{await db.query('BEGIN');
     const actor=(await db.query(`SELECT u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active'
      AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u`,[sessionHash(token)])).rows[0];
     if(!actor||(mobile?actor.role!=='owner':!['owner','admin','manager'].includes(actor.role)))throw deliveryError(403,'Kein Zugriff auf Lieferbestellungen.');
     if(list){
      const rid=url.searchParams.get('restaurantId');
      if(!deliveryUuid(rid))throw deliveryError(400,'Betrieb auswählen.');
      const own=await db.query('SELECT id FROM restaurants WHERE id=$1 AND company_id=$2',[rid,actor.company_id]);
      if(!own.rows.length)throw deliveryError(404,'Betrieb nicht gefunden.');
      const driverInstalled=(await db.query("SELECT to_regclass('driver_assignments') AS installed")).rows[0]?.installed;
      const rows=await db.query(`SELECT o.id,o.status,o.pickup_number AS number,o.total_cents,o.created_at,o.qr_ready_at,o.pickup_collected_at,
       ${driverInstalled?'(SELECT a.state FROM driver_assignments a WHERE a.order_id=o.id)':'NULL'} AS driver_state,
       i.state payment_status,coalesce(i.quote->>'paymentMode','live') payment_mode,i.quote->'address' customer_address,i.quote->>'postcode' postcode,i.quote->>'mode' mode,
       (SELECT coalesce(json_agg(json_build_object('name',oi.product_name_snapshot,'quantity',oi.quantity)),'[]'::json) FROM order_items oi WHERE oi.order_id=o.id) items
       FROM orders o JOIN restaurants r ON r.id=o.restaurant_id AND r.company_id=$2
       JOIN delivery_checkout_intents i ON i.pos_order_id=o.id AND i.restaurant_id=o.restaurant_id AND i.company_id=r.company_id
       WHERE o.restaurant_id=$1 AND (o.source='shop_delivery_live' OR (o.source='shop_pickup_test' AND i.quote->>'paymentMode'='test')) ORDER BY o.created_at DESC,o.id DESC LIMIT 200`,[rid,actor.company_id]);
      await db.query('COMMIT');return send(200,{orders:rows.rows});
     }
     if(details){
      const intent=(await db.query(`SELECT i.quote,i.state,i.adjustment FROM delivery_checkout_intents i
       JOIN restaurants r ON r.id=i.restaurant_id AND r.company_id=i.company_id WHERE i.pos_order_id=$1 AND i.company_id=$2`,[details[1],actor.company_id])).rows[0];
      if(!intent)throw deliveryError(404,'Bestellung nicht gefunden.');
      await db.query('COMMIT');return send(200,{address:intent.quote.address,postcode:intent.quote.postcode,mode:intent.quote.mode,paymentMode:intent.quote.paymentMode??'live',paymentStatus:intent.state,...(intent.adjustment?{adjustment:intent.adjustment}:{})});
     }
     const row=(await db.query(`SELECT o.id,o.qr_ready_at,o.pickup_collected_at FROM orders o
      JOIN delivery_checkout_intents i ON i.pos_order_id=o.id AND i.restaurant_id=o.restaurant_id AND i.company_id=$2
      JOIN restaurants r ON r.id=o.restaurant_id AND r.company_id=i.company_id
      WHERE o.id=$1 AND ${confirmedPayment()} FOR UPDATE OF o`,[fulfillment[1],actor.company_id])).rows[0];
     if(!row)throw deliveryError(409,'Bestellung oder Zahlungsstatus muss geprüft werden.');
     if(input.status==='complete'&&!row.qr_ready_at)throw deliveryError(409,'Bestellung zuerst als bereit markieren.');
     if(input.status==='complete'&&!row.pickup_collected_at&&(await db.query("SELECT to_regclass('driver_assignments') AS installed")).rows[0].installed){
      if((await db.query("SELECT 1 FROM driver_assignments WHERE order_id=$1 AND state<>'delivered'",[row.id])).rows.length)
       throw deliveryError(409,'Zustellung muss der zugewiesene Fahrer bestätigen.');
     }
     if(input.status==='ready')await db.query('UPDATE orders SET qr_ready_at=coalesce(qr_ready_at,clock_timestamp()) WHERE id=$1',[row.id]);
     else await db.query('UPDATE orders SET pickup_collected_at=coalesce(pickup_collected_at,clock_timestamp()) WHERE id=$1',[row.id]);
     await db.query('COMMIT');return send(200,{status:input.status});
    }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
   }
   if(path===base+'payment-notification'){
    if(req.method!=='POST')return send(405,{error:'Methode nicht erlaubt.'});
    if(!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers['content-type']??''))return send(415,{error:'Ungültiges Anfrageformat.'});
    const input=new URLSearchParams((await readRequestBytes(req,{maxBytes:512})).toString());
    if(input.getAll('id').length!==1||!paymentId(input.get('id')))throw deliveryError(400,'Zahlungskennung ist ungültig.');
    // Notification is an untrusted wake-up only. The worker fetches and verifies
    // the payment against the frozen connected merchant, metadata and amount.
    await pool.query(`UPDATE delivery_checkout_intents SET notification_id=gen_random_uuid(),next_check_at=LEAST(next_check_at,clock_timestamp())
     WHERE provider_payment_id=$1 AND (state NOT IN ('failed','expired','canceled','review') OR adjustment IS NOT NULL)`,[input.get('id')]);
    return send(200,{received:true});
   }
   const customer=await storefrontCustomer(pool,req);
   if(!customer)throw deliveryError(401,'Bitte als Kunde anmelden.');
   if(!limiter.admit(customer.email).allowed)throw deliveryError(429,'Bitte kurz warten und erneut versuchen.');
   if(path===base+'payment-status'){
    if(req.method!=='GET')return send(405,{error:'Methode nicht erlaubt.'});
    const id=/^Bearer ([a-f0-9-]{36})$/.exec(req.headers.authorization??'')?.[1];
    if(!deliveryUuid(id))throw deliveryError(400,'Bestellkennung ist ungültig.');
    await store.status(id,customer.email);await reconcile(id);
    return send(200,await store.status(id,customer.email));
   }
   if(req.method!=='POST')return send(405,{error:'Methode nicht erlaubt.'});
   if(req.headers.origin!==publicOrigin)throw deliveryError(403,'Ungültiger Ursprung.');
   if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return send(415,{error:'Ungültiges Anfrageformat.'});
   if(!adapter)throw deliveryError(503,'Online-Zahlung für diesen Shop noch nicht verfügbar.');
   const result=await store.reserve(customer.email,await readJsonObject(req,{maxBytes:16000}));
   await reconcile(result.row.id,{fresh:result.fresh});
   return send(200,await store.status(result.row.id,customer.email));
  }catch(error){return send(error.status??(error.code==='UNAUTHORIZED'?401:error.code==='FORBIDDEN'?403:503),
    {...paymentErrorInfo(error.code),error:error.status?error.message:'Bestellstatus ist gerade nicht eindeutig. Bitte denselben Vorgang erneut abrufen.',...(deliveryUuid(error.resumeIntentId)?{resumeIntentId:error.resumeIntentId}:{})});}
 }
 return {handle,tick,store,reconcile,refund:adapter?.refund};
}
