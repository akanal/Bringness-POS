import {customerDriverTracking} from './driver-tour.js';
import {requiresStockWorkflow} from './direct-sale-availability.js';
import {migrateAdjustments,recordAdjustments} from './mollie-adjustments.js';
import {randomUUID,createHash} from 'node:crypto';
import {deliveryCheckoutInput,quoteDeliveryCheckout} from './delivery-checkout-quote.js';
import {deliveryError,deliveryUuid} from './delivery-online-release.js';
import {freezeConfiguredDeliveryCommission,recordDeliveryCommissionEvent} from './delivery-commission-ledger.js';
import {orderNumber} from './order-number.js';
import {paymentId,safeCheckoutUrl} from './shop-provider-proof.js';

export async function migrateDeliveryCheckout(db){
 await migrateAdjustments(db);
 await db.query(`CREATE TABLE IF NOT EXISTS delivery_checkout_customers(key text PRIMARY KEY)`);
 await db.query(`CREATE TABLE IF NOT EXISTS delivery_checkout_intents(
 id uuid PRIMARY KEY,restaurant_id uuid NOT NULL,company_id uuid NOT NULL,customer_email text NOT NULL,
 request_id uuid NOT NULL,fingerprint text NOT NULL,quote jsonb NOT NULL,
 state text NOT NULL CHECK(state IN ('creating','uncertain','open','pending','authorized','paid','failed','expired','canceled','review')),
 provider_payment_id text UNIQUE,checkout_url text,paid_at timestamptz,pos_order_id uuid UNIQUE,
 commission_recorded boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),next_check_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(customer_email,request_id))`);
 await db.query('ALTER TABLE delivery_checkout_intents ADD COLUMN IF NOT EXISTS notification_id uuid');
 await db.query('ALTER TABLE delivery_checkout_intents ADD COLUMN IF NOT EXISTS adjustment jsonb');
 // A late dispute on an old sale must not conflict with a newer checkout.
 await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS delivery_checkout_one_active ON delivery_checkout_intents(customer_email,restaurant_id)
  WHERE state IN ('creating','uncertain','open','pending','authorized')`);
 await db.query('DROP INDEX IF EXISTS delivery_checkout_one_pending');
 await db.query(`CREATE INDEX IF NOT EXISTS delivery_checkout_recovery ON delivery_checkout_intents(next_check_at,created_at)
  WHERE state IN ('creating','uncertain','open','pending','authorized') OR (state='paid' AND NOT commission_recorded)`);
}

// Quotes predating the mode field were exclusively live; never reinterpret an existing intent using today's settings.
const paymentMode=q=>q.paymentMode==='test'?'test':'live';
const fingerprint=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
export function createDeliveryCheckoutStore(pool,{verifyAddress}={}){
 async function tx(fn){const db=await pool.connect();try{await db.query('BEGIN');await db.query("SET LOCAL statement_timeout='10s'");const value=await fn(db);await db.query('COMMIT');return value;}catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}}
 async function load(id){if(!deliveryUuid(id))throw deliveryError(400,'Bestellkennung ist ungültig.');return (await pool.query('SELECT * FROM delivery_checkout_intents WHERE id=$1',[id])).rows[0];}
 function view(row){return {intentId:row.id,status:row.state,checkoutUrl:row.state==='open'&&safeCheckoutUrl(row.checkout_url)?row.checkout_url:null,orderId:row.pos_order_id,mode:row.quote.mode,paymentMode:paymentMode(row.quote)};}
 async function reserve(email,raw){
  const input=deliveryCheckoutInput(raw),hash=fingerprint(input);
  return tx(async db=>{
   const key=createHash('sha256').update(email).digest('hex');
   await db.query('INSERT INTO delivery_checkout_customers(key) VALUES($1) ON CONFLICT DO NOTHING',[key]);
   await db.query('SELECT key FROM delivery_checkout_customers WHERE key=$1 FOR UPDATE',[key]);
   const old=(await db.query('SELECT * FROM delivery_checkout_intents WHERE customer_email=$1 AND request_id=$2',[email,input.requestId])).rows[0];
   if(old){if(old.fingerprint!==hash)throw deliveryError(409,'Bestellkennung gehört bereits zu einem anderen Warenkorb.');return {fresh:false,row:old};}
   const pending=(await db.query("SELECT id FROM delivery_checkout_intents WHERE customer_email=$1 AND restaurant_id=$2 AND (state IN ('creating','uncertain','open','pending','authorized') OR (state='review' AND adjustment IS NULL)) ORDER BY (state='review'),created_at DESC LIMIT 1",[email,input.restaurantId])).rows[0];
   if(pending)throw Object.assign(deliveryError(409,'Für diesen Shop besteht bereits eine offene Zahlung. Bitte diese Bestellung zuerst abgleichen.'),{resumeIntentId:pending.id});
   const count=(await db.query("SELECT count(*)::int AS n FROM delivery_checkout_intents WHERE customer_email=$1 AND created_at>clock_timestamp()-interval '15 minutes'",[email])).rows[0].n;
   if(count>=10)throw deliveryError(429,'Zu viele Bestellversuche. Bitte später erneut versuchen.');
   if(!(await db.query('SELECT 1 FROM delivery_online_release WHERE restaurant_id=$1 AND active',[input.restaurantId])).rows.length)throw Object.assign(deliveryError(409,'Online-Zahlung für diesen Betrieb noch nicht eingerichtet.'),{code:'ONLINE_CHECKOUT_NOT_RELEASED'});
   let checked=input;
   if(input.mode==='delivery'){
    if(typeof verifyAddress!=='function')throw deliveryError(503,'Adressprüfung nicht verfügbar.');
    checked={...input,deliveryPoint:await verifyAddress(input.address,input.postcode)};
   }
   if(await requiresStockWorkflow(db,input.restaurantId))throw deliveryError(409,'Lagerablauf erfordert eine Bestätigung vor Zahlung.');
   const quote=await quoteDeliveryCheckout(db,checked),id=randomUUID();
   if(quote.mode==='delivery'&&paymentMode(quote)==='live')await freezeConfiguredDeliveryCommission(db,{order:{channel:'bringness-delivery',mode:'live',fulfilment:'delivery',
    orderId:id,restaurantId:input.restaurantId,goodsNetCents:quote.goodsNetCents},method:'online',paymentReference:'intent:'+id});
   const row=(await db.query(`INSERT INTO delivery_checkout_intents(id,restaurant_id,company_id,customer_email,request_id,fingerprint,quote,state,next_check_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,'creating',clock_timestamp()+interval '1 minute') RETURNING *`,[id,input.restaurantId,quote.companyId,email,input.requestId,hash,quote])).rows[0];
   return {fresh:true,row};
  });
 }
 async function loadApprovedOrder(id,operation){
  const row=await load(id);if(!row)throw deliveryError(404,'Bestellung nicht gefunden.');
  const q=row.quote;
  // Existing orders remain readable when new orders are disabled. Creation
  // rechecks the saved release and binding just before the provider call.
  if(operation==='create'){
   if(await requiresStockWorkflow(pool,row.restaurant_id))throw Error('LIVE_ORDER_NOT_APPROVED');
   const release=(await pool.query('SELECT * FROM delivery_online_release WHERE restaurant_id=$1 AND company_id=$2 AND active',[row.restaurant_id,row.company_id])).rows[0];
   if(!release||release.connection_id!==q.connectionId||release.merchant_id!==q.merchantId||release.profile_id!==q.profileId||paymentMode(q)!==(release.mode??'live'))throw Error('LIVE_ORDER_NOT_APPROVED');
  }
  return {id:row.id,intentId:row.id,companyId:row.company_id,restaurantId:row.restaurant_id,
   connectionId:q.connectionId,merchantId:q.merchantId,profileId:q.profileId,mode:paymentMode(q),liveApproved:true,
   state:row.state,providerPaymentId:row.provider_payment_id,amountCents:q.totalCents,currency:'EUR',postcode:q.postcode,fulfilment:q.mode,category:q.category};
 }
 async function uncertain(id){await pool.query("UPDATE delivery_checkout_intents SET state='uncertain',next_check_at=clock_timestamp()+interval '30 seconds' WHERE id=$1 AND state='creating' AND provider_payment_id IS NULL",[id]);}
 async function applyProof(id,proof){
  return tx(async db=>{
   const row=(await db.query('SELECT * FROM delivery_checkout_intents WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!row)throw deliveryError(404,'Bestellung nicht gefunden.');
   const q=row.quote;
   const testPayment=paymentMode(q)==='test';
   if(!paymentId(proof?.paymentId)||proof.mode!==paymentMode(q)||proof.merchantId!==q.merchantId||proof.currency!=='EUR'||proof.amountCents!==q.totalCents||
    !['open','pending','authorized','paid','failed','expired','canceled'].includes(proof.status)||
    (row.provider_payment_id&&proof.paymentId!==row.provider_payment_id)||
    (proof.checkoutUrl!==null&&!safeCheckoutUrl(proof.checkoutUrl)))throw deliveryError(409,'Zahlungsnachweis stimmt nicht mit der Bestellung überein.');
   if(!testPayment&&proof.adjustments&&row.pos_order_id&&['paid','review'].includes(row.state)){
    if(proof.status!=='paid'||proof.paidVerified!==true)throw Error('LIVE_PAYMENT_MISMATCH');
    const receipt=(await db.query('SELECT id FROM receipts WHERE order_id=$1',[row.pos_order_id])).rows[0];
    if(!receipt)throw Error('LIVE_PAYMENT_MISMATCH');
    await db.query("UPDATE orders SET status='payment_review' WHERE id=$1 AND source='shop_delivery_live' AND status='paid'",[row.pos_order_id]);
    await recordAdjustments(db,receipt.id,proof.paymentId,proof.adjustments,q.mode==='delivery'?{restaurantId:row.restaurant_id,orderId:id}:null);
    return (await db.query("UPDATE delivery_checkout_intents SET state='review',adjustment=$2 WHERE id=$1 RETURNING *",[id,proof.adjustments])).rows[0];
   }
   // Provider responses can arrive out of order. Do not reopen a processing or authorized checkout.
   if(proof.status==='open'&&['pending','authorized'].includes(row.state))return row;
   if(proof.status==='pending'&&row.state==='authorized')return row;
   if(row.state==='paid')return row;
   if(['failed','expired','canceled','review'].includes(row.state)){
    if(row.state!=='review'&&proof.status==='paid')throw Object.assign(deliveryError(409,'Widersprüchliche Zahlungsbestätigung. Bitte abgleichen.'),{code:'DELIVERY_PAYMENT_CONFLICT'});
    return row;
   }
   if(proof.status==='paid'){
    if(!proof.paidVerified||typeof proof.paidAt!=='string'||!Number.isFinite(Date.parse(proof.paidAt)))throw deliveryError(409,'Zahlungsbestätigung ist unvollständig.');
    if(row.pos_order_id)throw deliveryError(409,'Bestellung muss abgeglichen werden.');
    // A verified Mollie sandbox payment is visible in the existing POS test-order flow,
    // but is not a real paid sale, receipt, deposit liability, commission or driver instruction.
    if(!testPayment)await db.query("SELECT set_config('bringness.deposit_checkout','yes',true)");
    await db.query(`INSERT INTO orders(id,restaurant_id,source,status,total_cents,guest_request_id,qr_service_mode,guest_email,closed_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[id,row.restaurant_id,testPayment?'shop_pickup_test':'shop_delivery_live',testPayment?'test_paid':'paid',q.totalCents,row.request_id,q.mode==='pickup'?'pickup':'restaurant',row.customer_email,testPayment?null:proof.paidAt]);
    if(!testPayment&&row.collection_driver_id&&q.mode==='delivery'&&process.env.BRINGNESS_DRIVER_ACCESS_ENABLED==='true'){
     await db.query(`INSERT INTO driver_assignments(order_id,driver_id)
      SELECT $1,id FROM driver_accounts WHERE id=$2 AND restaurant_id=$3 AND active`,[id,row.collection_driver_id,row.restaurant_id]);
    }
    for(const i of q.items)await db.query(`INSERT INTO order_items(order_id,product_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity)
     VALUES($1,$2,$3,$4,$5,$6)`,[id,i.productId,i.name,i.unitCents,i.taxRate,i.qty]);
    for(const d of q.deposits){
     if(!testPayment)await db.query('INSERT INTO pos_deposit_lines(order_id,product_id,label,unit_cents,tax_rate,quantity) VALUES($1,$2,$3,$4,$5,$6)',[id,d.productId,d.label,d.unitCents,d.taxRate,d.qty]);
     await db.query('INSERT INTO order_items(order_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity) VALUES($1,$2,$3,$4,$5)',[id,'Pfand: '+d.label,d.unitCents,d.taxRate,d.qty]);
    }
    if(q.feeCents)await db.query('INSERT INTO order_items(order_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity) VALUES($1,$2,$3,$4,1)',[id,'Liefergebühr',q.feeCents,q.deliveryTaxRate]);
    if(!testPayment){
    await db.query("INSERT INTO payments(order_id,method,amount_cents) VALUES($1,'mollie',$2)",[id,q.totalCents]);
    const number='BN-'+new Date(proof.paidAt).getUTCFullYear()+'-'+String((await db.query("SELECT nextval('receipt_number_seq') AS n")).rows[0].n).padStart(6,'0');
    await db.query(`INSERT INTO receipts(order_id,receipt_number,merchant_snapshot) SELECT $1,$2,
     jsonb_build_object('businessName',coalesce(nullif(b.company_name,''),c.name),'restaurantName',r.name,
       'street',coalesce(b.street,''),'postalCode',coalesce(b.postal_code,''),'city',coalesce(b.city,''),'vatId',coalesce(b.vat_id,''))
     FROM restaurants r JOIN companies c ON c.id=r.company_id LEFT JOIN company_billing_profiles b ON b.company_id=c.id
     WHERE r.id=$3 AND c.id=$4`,[id,number,row.restaurant_id,row.company_id]);
    if(!(await db.query('SELECT 1 FROM receipts WHERE order_id=$1',[id])).rows.length)throw deliveryError(409,'Betrieb wurde geändert. Zahlung bitte abgleichen.');
    }
    await db.query('INSERT INTO storefront_customer_orders(order_id,email) VALUES($1,$2)',[id,row.customer_email]);
   }
   return (await db.query(`UPDATE delivery_checkout_intents SET provider_payment_id=$2,state=$3,checkout_url=$4,
    paid_at=$5,pos_order_id=$6,next_check_at=clock_timestamp()+interval '30 seconds' WHERE id=$1 RETURNING *`,
    [id,proof.paymentId,proof.status,proof.status==='open'?proof.checkoutUrl:null,proof.status==='paid'?proof.paidAt:null,proof.status==='paid'?id:null])).rows[0];
  });
 }
 async function commission(row){
  if(row.state!=='paid'||row.commission_recorded)return;
  if(row.quote.mode==='delivery'&&paymentMode(row.quote)==='live')await recordDeliveryCommissionEvent(pool,{restaurantId:row.restaurant_id,orderId:row.id,
   event:{id:'paid:'+row.provider_payment_id,kind:'paid',paymentReference:'intent:'+row.id,paidAt:row.paid_at.toISOString()}});
  await pool.query("UPDATE delivery_checkout_intents SET commission_recorded=true WHERE id=$1 AND state='paid'",[row.id]);
 }
 async function status(id,email){
  const row=await load(id);if(!row||row.customer_email!==email)throw deliveryError(404,'Bestellung nicht gefunden.');
  const out=view(row);
  if(row.pos_order_id){const order=(await pool.query("SELECT id,pickup_number,qr_ready_at,pickup_collected_at,to_jsonb(o)->>'driver_dispatched_at' AS dispatched FROM orders o WHERE id=$1 AND restaurant_id=$2",[row.pos_order_id,row.restaurant_id])).rows[0];
   out.orderNumber=orderNumber(order??{id:row.pos_order_id});out.fulfillmentStatus=order?.pickup_collected_at?(row.quote.mode==='delivery'?'delivered':'collected'):order?.dispatched?'dispatched':order?.qr_ready_at?'ready':'received';}
  if(row.state==='paid'&&row.quote.mode==='delivery'&&out.fulfillmentStatus==='dispatched')out.driverTracking=await customerDriverTracking(pool,row.restaurant_id,row.pos_order_id);
  return out;
 }
 return {load,view,reserve,loadApprovedOrder,uncertain,applyProof,commission,status};
}
