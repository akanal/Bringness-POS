import {createHash,createHmac} from 'node:crypto';
import {readJsonObject} from './http-body.js';
import {giftCustomer} from './restaurant-gift-customers.js';
import {createRestaurantGiftSales} from './restaurant-gift-sales.js';
import {allocateGiftToTestOrder,listGiftTestOrders} from './restaurant-gift-pos-allocation.js';
import {berlinGiftDate} from './restaurant-gift-reminders.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const error=(status,message)=>Object.assign(Error(message),{status});
const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));return true};
// No real provider. This synthetic adapter is accessible exclusively through
// the existing isolated preview gate; stable identity is derived from its key.
export function createGiftPreviewHttp(pool,{enabled=false,isolated=false,key}={}){
 const active=enabled===true&&isolated===true&&Buffer.isBuffer(key)&&key.length>=32;
 const proofFor=(company,restaurant)=>{const h=createHmac('sha256',key).update('test-gift:'+company+':'+restaurant).digest('hex');return {active:true,mode:'test',merchantId:'preview-'+h.slice(0,24),connectionId:h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20,32)}};
 const providerId=id=>'tr_gifttest'+id.replaceAll('-','');
 const service=db=>createRestaurantGiftSales(db,{transaction:fn=>fn(db),preview:true,codeKey:key,resolveBinding:async(_db,c,r)=>proofFor(c,r),fetchPayment:async({saleId,providerId:pid})=>{
 const s=(await db.query('SELECT * FROM restaurant_gift_sales WHERE id=$1',[saleId])).rows[0];
 if(!s||pid!==providerId(saleId))throw Error('PAYMENT_MISMATCH');
 return {mode:'test',status:'paid',id:pid,saleId,merchantId:s.merchant_id,connectionId:s.connection_id,companyId:s.company_id,currency:'EUR',amountCents:s.face_value_cents,commissionCents:s.commission_cents,restaurantShareCents:s.restaurant_share_cents,refundedCents:0,chargebackCents:0,paidDate:berlinGiftDate()};
 }});
 return async(req,res)=>{
 const url=new URL(req.url,'http://local'),path=url.pathname;
 if(!['/api/v1/restaurant-gifts-preview/customer','/api/v1/restaurant-gifts-preview/redeem'].includes(path))return false;
 if(!active)return send(res,404,{error:'Nicht verfügbar.'});
 let db;
 try{
 if(!['GET','POST'].includes(req.method))throw error(405,'Methode nicht erlaubt.');
 let body;
 if(req.method==='POST'){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw error(415,'JSON erforderlich.');
 body=await readJsonObject(req,{maxBytes:4096});
 }
 db=await pool.connect();await db.query('BEGIN');const sales=service(db);
 let result;
 if(path.endsWith('/customer')){
 const buyer=await giftCustomer(db,req);if(!buyer)throw error(401,'Bitte als Kunde anmelden.');
 if(req.method==='GET'){
 const asset=url.searchParams.get('asset');
 if(asset!==null){
 const offerId=url.searchParams.get('offerId'),saleId=url.searchParams.get('saleId');
 if(!['logo','artwork'].includes(asset)||Boolean(offerId)===Boolean(saleId)||!uuid.test(offerId||saleId||''))throw error(400,'Ungültiges Motiv.');
 const row=(await db.query(`SELECT r.logo_data,m.image artwork FROM restaurant_gift_offers o
 JOIN restaurants r ON r.id=o.restaurant_id AND r.company_id=o.company_id
 LEFT JOIN restaurant_gift_media m ON m.id=o.artwork_id AND m.restaurant_id=r.id AND m.kind='artwork'
 WHERE ($1::uuid IS NOT NULL AND o.id=$1 AND o.state='approved') OR
 ($2::uuid IS NOT NULL AND EXISTS(SELECT 1 FROM restaurant_gift_sales s WHERE s.id=$2 AND s.buyer_id=$3 AND s.offer_id=o.id AND s.restaurant_id=r.id AND s.company_id=r.company_id))`,[offerId,saleId,buyer.id])).rows[0];
 const data=asset==='logo'?row?.logo_data:row?.artwork;
 const match=typeof data==='string'&&data.length<=200000&&/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
 if(!match)throw error(404,'Motiv nicht verfügbar.');
 const bytes=Buffer.from(match[2],'base64');if(!bytes.length||bytes.toString('base64')!==match[2])throw error(404,'Motiv nicht verfügbar.');
 await db.query('COMMIT');
 res.writeHead(200,{'content-type':'image/'+match[1],'cache-control':'no-store','x-content-type-options':'nosniff','content-length':bytes.length});res.end(bytes);return true;
 }
 const offers=(await db.query(`SELECT o.id,o.revision,o.title,o.message,o.face_value_cents,r.name restaurant_name,(r.logo_data IS NOT NULL AND r.logo_data<>'') has_logo,(o.artwork_id IS NOT NULL) has_artwork,
 GREATEST(0,o.quantity-(SELECT count(*) FROM restaurant_gift_sales s WHERE s.offer_id=o.id AND s.state IN ('reserved','issued')))::int available
 FROM restaurant_gift_offers o JOIN restaurants r ON r.id=o.restaurant_id AND r.company_id=o.company_id
 WHERE o.state='approved' ORDER BY o.created_at DESC LIMIT 100`)).rows;
 const orders=(await db.query(`SELECT s.id,s.state,s.face_value_cents,s.created_at,o.title,r.name restaurant_name,(r.logo_data IS NOT NULL AND r.logo_data<>'') has_logo,(o.artwork_id IS NOT NULL) has_artwork,
 v.remaining_cents,v.expiry::text expiry,
 CASE WHEN s.state<>'issued' THEN s.state WHEN v.id IS NULL OR NOT v.usable THEN 'blocked'
 WHEN v.remaining_cents=0 THEN 'redeemed' WHEN v.expiry<$2::date THEN 'expired'
 WHEN v.remaining_cents<s.face_value_cents THEN 'partial' ELSE 'active' END AS voucher_status
 FROM restaurant_gift_sales s JOIN restaurant_gift_offers o ON o.id=s.offer_id
 JOIN restaurants r ON r.id=s.restaurant_id AND r.company_id=s.company_id
 LEFT JOIN restaurant_gift_vouchers v ON v.sale_id=s.id
 WHERE s.buyer_id=$1 ORDER BY s.created_at DESC,s.id LIMIT 100`,[buyer.id,berlinGiftDate()])).rows;
 result={offers,orders};
 }else if(body.action==='reserve'){
 result=await sales.reserve({buyerId:buyer.id,requestId:body.requestId,offerId:body.offerId,expectedRevision:body.expectedRevision});
 }else if(['test-pay','voucher'].includes(body.action)){
 if(!uuid.test(body.saleId||''))throw error(400,'Ungültiger Vorgang.');
 const s=(await db.query('SELECT id,state FROM restaurant_gift_sales WHERE id=$1 AND buyer_id=$2',[body.saleId,buyer.id])).rows[0];if(!s)throw error(404,'Gutschein nicht gefunden.');
 if(body.action==='test-pay')await sales.reconcile({saleId:s.id,providerId:providerId(s.id)});
 const detail=(await db.query(`SELECT s.id sale_id,s.face_value_cents,o.title,r.name restaurant_name,(r.logo_data IS NOT NULL AND r.logo_data<>'') has_logo,(o.artwork_id IS NOT NULL) has_artwork,v.id voucher_id,v.remaining_cents,v.expiry::text expiry,v.usable,
 CASE WHEN NOT v.usable THEN 'blocked' WHEN v.remaining_cents=0 THEN 'redeemed' WHEN v.expiry<$3::date THEN 'expired'
 WHEN v.remaining_cents<s.face_value_cents THEN 'partial' ELSE 'active' END AS voucher_status
 FROM restaurant_gift_sales s JOIN restaurant_gift_offers o ON o.id=s.offer_id JOIN restaurants r ON r.id=s.restaurant_id AND r.company_id=s.company_id
 JOIN restaurant_gift_vouchers v ON v.sale_id=s.id WHERE s.id=$1 AND s.buyer_id=$2 AND s.state='issued' FOR SHARE OF v`,[s.id,buyer.id,berlinGiftDate()])).rows[0];
 if(!detail)throw Error('VOUCHER_UNAVAILABLE');
 const history=(await db.query('SELECT amount_cents,remaining_after,created_at FROM restaurant_gift_redemptions WHERE voucher_id=$1 ORDER BY created_at DESC,request_id LIMIT 100',[detail.voucher_id])).rows;
 const {voucher_id,...summary}=detail;
 result={...summary,remainingCents:detail.remaining_cents,history};
 if(['active','partial'].includes(detail.voucher_status))result={...result,...await sales.buyerVoucher({buyerId:buyer.id,saleId:s.id})};
 }else throw error(400,'Aktion nicht verfügbar.');
 }else{
 if(req.method==='GET')body={restaurantId:url.searchParams.get('restaurantId')};
 const token=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization||'')?.[1];if(!token)throw error(401,'Bitte anmelden.');
 if(!uuid.test(body.restaurantId||''))throw error(400,'Betrieb auswählen.');
 const u=(await db.query(`SELECT u.id,u.company_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active' AND u.role='owner' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u`,[createHash('sha256').update(token).digest('hex')])).rows[0];
 if(!u)throw error(403,'Nur der Betriebsinhaber kann in der Vorschau einlösen.');
 const r=(await db.query('SELECT id,company_id FROM restaurants WHERE id=$1 AND company_id=$2 FOR SHARE',[body.restaurantId,u.company_id])).rows[0];if(!r)throw error(404,'Betrieb nicht gefunden.');
 const redemption={actor:{active:true,mayRedeem:true,userId:u.id,companyId:r.company_id,restaurantId:r.id},code:body.code,requestId:body.requestId,amountCents:body.amountCents,today:berlinGiftDate()};
 result=req.method==='GET'?{orders:await listGiftTestOrders(db,{isolated:true,actor:redemption.actor})}:body.orderId===undefined?await sales.redeem(redemption):await allocateGiftToTestOrder(db,sales,{...redemption,orderId:body.orderId,isolated:true});
 }
 await db.query('COMMIT');return send(res,200,{...result,paymentMode:'test'});
 }catch(e){if(db)await db.query('ROLLBACK').catch(()=>{});const known={INVALID_ID:400,INVALID_REVISION:400,REQUEST_CONFLICT:409,SOLD_OUT:409,OFFER_UNAVAILABLE:409,VOUCHER_UNAVAILABLE:404,NOT_REDEEMABLE:409,INSUFFICIENT_BALANCE:409,PAYMENT_REVIEW:409,MERCHANT_CHANGED:409,INVALID_CENTS:400,ORDER_UNAVAILABLE:404,ORDER_PAYMENT_REVIEW:409,ORDER_BALANCE:409};const status=e.status||known[e.message]||500;return send(res,status,{error:e.status?e.message:status===500?'Testgutschein derzeit nicht verfügbar.':'Vorgang nicht möglich. Bitte Eingaben und Status prüfen.'})}finally{db?.release()}
 };
}
