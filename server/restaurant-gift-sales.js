import QRCode from 'qrcode';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {restaurantGiftQuote,standardGiftExpiry,giftRedemption} from './restaurant-gift-policy.js';
const id=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid=x=>{if(typeof x!=='string'||!id.test(x))throw Error('INVALID_ID');return x.toLowerCase()};
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=x=>{throw Error(x)};
export async function migrateRestaurantGiftSales(db){
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_sales(
 id uuid PRIMARY KEY,offer_id uuid NOT NULL REFERENCES restaurant_gift_offers(id),
 restaurant_id uuid NOT NULL REFERENCES restaurants(id),company_id uuid NOT NULL REFERENCES companies(id),
 buyer_id uuid NOT NULL,request_id uuid NOT NULL,offer_revision integer NOT NULL,face_value_cents integer NOT NULL CHECK(face_value_cents>0),
 commission_cents integer NOT NULL CHECK(commission_cents>=0),restaurant_share_cents integer NOT NULL CHECK(restaurant_share_cents>=0),
 merchant_id text NOT NULL,connection_id uuid NOT NULL,provider_id text UNIQUE,
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','issued','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(buyer_id,request_id),CHECK(commission_cents+restaurant_share_cents=face_value_cents))`);
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_vouchers(
 id uuid PRIMARY KEY,sale_id uuid NOT NULL UNIQUE REFERENCES restaurant_gift_sales(id),
 code_hash text NOT NULL UNIQUE,remaining_cents integer NOT NULL CHECK(remaining_cents>=0),
 expiry date NOT NULL,usable boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now())`);
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_redemptions(
 voucher_id uuid NOT NULL REFERENCES restaurant_gift_vouchers(id),request_id uuid NOT NULL,actor_id uuid NOT NULL REFERENCES users(id),
 amount_cents integer NOT NULL CHECK(amount_cents>0),remaining_after integer NOT NULL CHECK(remaining_after>=0),
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(voucher_id,request_id))`);
}
// Restricted internal service for synthetic preview only. No provider submission,
// no HTTP routes and no financial/POS booking. Caller must authenticate identities.
export function createRestaurantGiftSales(pool,{preview=false,codeKey,resolveBinding,fetchPayment,transaction}={}){
 if(!preview||!Buffer.isBuffer(codeKey)||codeKey.length<32||typeof resolveBinding!=='function'||typeof fetchPayment!=='function')fail('GIFT_SALES_DISABLED');
 const codeFor=voucherId=>'BGTEST1-'+voucherId+'.'+createHmac('sha256',codeKey).update('restaurant-gift-preview:'+voucherId).digest('base64url');
 const validBinding=b=>b?.mode==='test'&&b?.active===true&&typeof b.merchantId==='string'&&b.merchantId.length>0&&b.merchantId.length<=128&&id.test(b.connectionId||'');
 async function tx(fn){if(transaction)return transaction(fn);const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}}
 function saleView(s){return {saleId:s.id,state:s.state,faceValueCents:s.face_value_cents,commissionCents:s.commission_cents,restaurantShareCents:s.restaurant_share_cents,paymentMode:'test'}}
 async function voucherView(v){const code=codeFor(v.id);if(hash(code)!==v.code_hash)fail('VOUCHER_KEY_CHANGED');return {id:v.id,code,qr:await QRCode.toDataURL(code,{width:240,margin:3,errorCorrectionLevel:'M'}),remainingCents:v.remaining_cents,usable:v.usable,expiry:typeof v.expiry==='string'?v.expiry.slice(0,10):v.expiry.toISOString().slice(0,10),paymentMode:'test'}}
 return {
 async reserve({buyerId,requestId,offerId,expectedRevision}){
 buyerId=uuid(buyerId);requestId=uuid(requestId);offerId=uuid(offerId);
 if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)fail('INVALID_REVISION');
 return tx(async db=>{
 // Serialization per buyer request prevents duplicate reservation across different offers.
 await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[buyerId+':'+requestId]);
 const existing=(await db.query('SELECT * FROM restaurant_gift_sales WHERE buyer_id=$1 AND request_id=$2',[buyerId,requestId])).rows[0];
 if(existing){if(existing.offer_id!==offerId||existing.offer_revision!==expectedRevision)fail('REQUEST_CONFLICT');return saleView(existing)}
 const offer=(await db.query('SELECT * FROM restaurant_gift_offers WHERE id=$1 FOR UPDATE',[offerId])).rows[0];
 if(!offer||offer.state!=='approved'||offer.revision!==expectedRevision)fail('OFFER_UNAVAILABLE');
 const b=await resolveBinding(db,offer.company_id,offer.restaurant_id);
 if(!validBinding(b))fail('MERCHANT_UNAVAILABLE');
 const count=(await db.query("SELECT count(*)::int n FROM restaurant_gift_sales WHERE offer_id=$1 AND state IN ('reserved','issued')",[offerId])).rows[0].n;
 if(count>=offer.quantity)fail('SOLD_OUT');
 const q=restaurantGiftQuote(offer.face_value_cents);
 const sale=(await db.query(`INSERT INTO restaurant_gift_sales(id,offer_id,restaurant_id,company_id,buyer_id,request_id,offer_revision,face_value_cents,commission_cents,restaurant_share_cents,merchant_id,connection_id)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,[randomUUID(),offerId,offer.restaurant_id,offer.company_id,buyerId,requestId,expectedRevision,q.faceValueCents,q.commissionCents,q.restaurantShareCents,b.merchantId,b.connectionId])).rows[0];
 return saleView(sale);
 });
 },
 async reconcile({saleId,providerId}){
 saleId=uuid(saleId);if(typeof providerId!=='string'||!/^tr_[A-Za-z0-9]{1,100}$/.test(providerId))fail('INVALID_PROVIDER_ID');
 // The adapter must read provider facts using the sale's stored binding;
 // no data supplied by the buyer or webhook is accepted as a payment proof.
 const snapshot=(await pool.query('SELECT * FROM restaurant_gift_sales WHERE id=$1',[saleId])).rows[0];if(!snapshot)fail('SALE_UNAVAILABLE');
 const facts=await fetchPayment({saleId,providerId,merchantId:snapshot.merchant_id,connectionId:snapshot.connection_id,companyId:snapshot.company_id});
 return tx(async db=>{
 const s=(await db.query('SELECT * FROM restaurant_gift_sales WHERE id=$1 FOR UPDATE',[saleId])).rows[0];
 const b=await resolveBinding(db,s.company_id,s.restaurant_id);
 if(!validBinding(b)||b.merchantId!==s.merchant_id||b.connectionId!==s.connection_id)fail('MERCHANT_CHANGED');
 if(!facts||facts.mode!=='test'||facts.id!==providerId||facts.saleId!==saleId||facts.merchantId!==s.merchant_id||facts.connectionId!==s.connection_id||facts.companyId!==s.company_id||facts.currency!=='EUR'||facts.amountCents!==s.face_value_cents||facts.commissionCents!==s.commission_cents||facts.restaurantShareCents!==s.restaurant_share_cents||!Number.isSafeInteger(facts.refundedCents)||facts.refundedCents<0||facts.refundedCents>s.face_value_cents||!Number.isSafeInteger(facts.chargebackCents)||facts.chargebackCents<0)fail('PAYMENT_MISMATCH');
 if(s.provider_id&&s.provider_id!==providerId)fail('PAYMENT_MISMATCH');
 if(s.state==='issued'){if(facts.status!=='paid'||facts.refundedCents||facts.chargebackCents){await db.query('UPDATE restaurant_gift_vouchers SET usable=false WHERE sale_id=$1',[saleId]);return {...saleView(s),reviewRequired:true}}const v=(await db.query('SELECT usable FROM restaurant_gift_vouchers WHERE sale_id=$1',[saleId])).rows[0];return {...saleView(s),...(v?.usable===false?{reviewRequired:true}:{})}}
 if(facts.refundedCents||facts.chargebackCents)fail('PAYMENT_REVIEW');
 if(s.state==='cancelled')fail('PAYMENT_REVIEW');
 if(!['open','pending','authorized','paid','failed','expired','canceled'].includes(facts.status))fail('PAYMENT_MISMATCH');
 if(facts.status==='paid'){
 const expiry=standardGiftExpiry(facts.paidDate),v= randomUUID();
 await db.query('INSERT INTO restaurant_gift_vouchers(id,sale_id,code_hash,remaining_cents,expiry) VALUES($1,$2,$3,$4,$5)',[v,s.id,hash(codeFor(v)),s.face_value_cents,expiry]);
 return saleView((await db.query("UPDATE restaurant_gift_sales SET state='issued',provider_id=$2 WHERE id=$1 RETURNING *",[s.id,providerId])).rows[0]);
 }
 const state=['failed','expired','canceled'].includes(facts.status)?'cancelled':'reserved';
 return saleView((await db.query('UPDATE restaurant_gift_sales SET state=$2,provider_id=$3 WHERE id=$1 RETURNING *',[s.id,state,providerId])).rows[0]);
 });
 },
 async buyerVoucher({buyerId,saleId}){
 const r=(await pool.query("SELECT v.* FROM restaurant_gift_vouchers v JOIN restaurant_gift_sales s ON s.id=v.sale_id WHERE s.id=$1 AND s.buyer_id=$2 AND s.state='issued'",[uuid(saleId),uuid(buyerId)])).rows[0];if(!r)fail('VOUCHER_UNAVAILABLE');return voucherView(r);
 },
 async redeem({actor,code,requestId,amountCents,today}){
 const actorId=uuid(actor?.userId),restaurant=uuid(actor?.restaurantId),company=uuid(actor?.companyId);requestId=uuid(requestId);
 if(actor?.active!==true||actor?.mayRedeem!==true||typeof code!=='string'||code.length>128)fail('NOT_REDEEMABLE');
 // Caller must derive today from trusted server Berlin calendar, not browser input.
 if(typeof today!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(today)||!Number.isFinite(Date.parse(today))||new Date(today).toISOString().slice(0,10)!==today)fail('INVALID_DATE');
 return tx(async db=>{
 const v=(await db.query(`SELECT v.*,s.face_value_cents,s.state,s.restaurant_id,s.company_id FROM restaurant_gift_vouchers v JOIN restaurant_gift_sales s ON s.id=v.sale_id WHERE v.code_hash=$1 AND s.restaurant_id=$2 AND s.company_id=$3 FOR UPDATE OF v`,[hash(code),restaurant,company])).rows[0];
 if(!v)fail('VOUCHER_UNAVAILABLE');
 const old=(await db.query('SELECT * FROM restaurant_gift_redemptions WHERE voucher_id=$1 AND request_id=$2',[v.id,requestId])).rows[0];
 if(old){if(old.actor_id!==actorId||old.amount_cents!==amountCents)fail('REQUEST_CONFLICT');return {redeemedCents:old.amount_cents,remainingCents:old.remaining_after,paymentMode:'test'}}
 const expiry=typeof v.expiry==='string'?v.expiry.slice(0,10):v.expiry.toISOString().slice(0,10);
 const next=giftRedemption({issuerId:v.company_id,actorCompanyId:company,faceValueCents:v.face_value_cents,remainingCents:v.remaining_cents,amountCents,paymentVerified:v.state==='issued',usable:v.usable&&today<=expiry});
 await db.query('UPDATE restaurant_gift_vouchers SET remaining_cents=$2 WHERE id=$1',[v.id,next.remainingCents]);
 await db.query('INSERT INTO restaurant_gift_redemptions(voucher_id,request_id,actor_id,amount_cents,remaining_after) VALUES($1,$2,$3,$4,$5)',[v.id,requestId,actorId,amountCents,next.remainingCents]);return {...next,paymentMode:'test'};
 });
 }
 };
}
