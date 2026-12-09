import {recordDeliveryRefundReceipt} from './delivery-refund-receipt.js';
import {reconcileDeliveryRefund,submitDeliveryRefund} from './delivery-refund-submit.js';
import {readJsonObject} from './http-body.js';
import {sessionHash,shopActor} from './shop-account.js';
import {migrateDeliveryRefundRequests,reserveDeliveryRefund} from './delivery-refund-request.js';
import {deliveryOpeningStatus} from './pos-delivery-catalog.js';
import {createDeliveryCheckout,migrateDeliveryCheckout} from './delivery-checkout.js';
import {createDeliveryMerchant,migrateDeliveryMerchant} from './delivery-merchant.js';
import {advanceDeliveryOrder} from './delivery-portal-test-orders.js';
import {createHash} from 'node:crypto';

const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const postcodePattern = /^\d{5}$/;
const routes = new Map([
  ['/api/v1/delivery-portal/checkout','start'],
  ['/api/v1/delivery-portal/payment-status','status'],
  ['/api/v1/delivery-portal/payment-webhook','webhook'],
  ['/api/v1/pos/delivery-portal/pickup-status','pickup'],
  ['/api/v1/pos/delivery-portal/merchant','merchant'],
  ['/api/v1/pos/delivery-portal/refund-request','refund-request'],
  ['/api/v1/pos/delivery-portal/refund-status','refund-status'],
  ['/api/v1/pos/delivery-portal/refund-submit','refund-submit'],
  ['/api/v1/delivery-portal/availability','availability']
]);
const merchantAccess = `SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id
  JOIN sessions s ON s.user_id=u.id WHERE r.id=$1 AND s.token_hash=$2
  AND s.expires_at>clock_timestamp() AND u.status='active' AND u.role IN ('owner','admin')
  AND NOT coalesce(u.must_change_password,false)`;

export function createDeliveryPaymentRuntime(db,{enabled=false,origin,restaurantId,deliveryFeeTaxRate}={}) {
  const valid = enabled && idPattern.test(restaurantId ?? '') && /^https:\/\/[a-z\d.-]+\/?$/i.test(origin ?? '');
  const checkout = valid && createDeliveryCheckout(db,{
    idPattern,postcodePattern,origin,liveRestaurantId:restaurantId,deliveryFeeTaxRate,mode:'live'
  });
  const merchant = createDeliveryMerchant(db,{access:merchantAccess});
  let ready = false;
  return {
    async migrate() {
      if (!checkout) return;
      await migrateDeliveryMerchant(db);
      await migrateDeliveryCheckout(db);
      await migrateDeliveryRefundRequests(db);
      await db.query('ALTER TABLE pos_delivery_refund_requests ADD COLUMN IF NOT EXISTS credit_receipt_id uuid UNIQUE REFERENCES receipts(id)');
      ready = true;
    },
    async handle(req,res) {
      const url = new URL(req.url,'http://localhost');
      const action = routes.get(url.pathname);
      if (!action) return false;
      const send = (status,data) => {
        res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
        res.end(JSON.stringify(data));
        return true;
      };
      if (!ready && action==='availability') return send(200,{onlinePickup:false,onlineDelivery:false});
      if (!ready) return send(503,{error:'Onlinezahlung ist derzeit nicht verfügbar.'});
      const selectedId = url.searchParams.get('restaurantId');
      const eligible = selectedId?.toLowerCase()===restaurantId.toLowerCase();
      if (action==='availability') {
        if (req.method!=='GET') return send(405,{error:'Methode nicht erlaubt.'});
        if (!eligible) return send(200,{onlinePickup:false,onlineDelivery:false});
        const postcode = url.searchParams.get('postcode');
        if (!postcodePattern.test(postcode ?? '')) return send(400,{error:'Ungültige Postleitzahl.'});
        const {rows:[merchantStatus]} = await db.query(`SELECT catalog.settings AS settings FROM pos_delivery_merchants m
          JOIN pos_delivery_catalog catalog ON catalog.restaurant_id=m.restaurant_id
          JOIN center_mollie_credentials c USING (restaurant_id,organization_id,profile_id)
          WHERE m.restaurant_id=$1 AND m.verified_at>now()-interval '24 hours'
            AND c.verified_at IS NOT NULL
            AND catalog.settings->>'enabled'='true'`,[restaurantId]);
        const settings = merchantStatus?.settings;
        const open = Boolean(settings) && deliveryOpeningStatus(settings.hours)?.isOpen!==false;
        const deliveryEnabled = Number.isFinite(deliveryFeeTaxRate) && deliveryFeeTaxRate>=0 && deliveryFeeTaxRate<=100;
        return send(200,{
          onlinePickup:open && settings.pickup===true && settings.postcode===postcode,
          onlineDelivery:open && deliveryEnabled && settings.delivery===true && (Boolean(settings.deliveryArea) || settings.zones?.includes(postcode)===true)
        });
      }
      if (action==='refund-request' || action==='refund-status' || action==='refund-submit') {
        if (req.method!=='POST') return send(405,{error:'Methode nicht erlaubt.'});
        if (!eligible) return send(404,{error:'Standort nicht verfügbar.'});
        if (req.headers.origin!==new URL(origin).origin) return send(403,{error:'Ungültiger Ursprung.'});
        const token = /^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return send(401,{error:'Bitte anmelden.'});
        try {
          const body = await readJsonObject(req,{maxBytes:2048});
          if (typeof body.orderId!=='string' || !idPattern.test(body.orderId) ||
              (action!=='refund-status' && (typeof body.requestId!=='string' || !idPattern.test(body.requestId)))) {
            return send(400,{error:'Ungültige Erstattungskennung.'});
          }
          const scope = {
            orderId:body.orderId.toLowerCase(),requestId:action==='refund-status' ? undefined : body.requestId.toLowerCase(),
            restaurantId,sessionHash:sessionHash(token)
          };
          if (action==='refund-status') {
            const {company_id:companyId} = await shopActor(db,scope.sessionHash);
            const {rows:[current]} = await db.query(`SELECT q.id AS request_id,q.amount_cents FROM pos_delivery_refund_requests q
              JOIN orders o ON o.id=q.order_id JOIN restaurants r ON r.id=o.restaurant_id
              WHERE o.id=$1 AND r.id=$2 AND r.company_id=$3`,[scope.orderId,restaurantId,companyId]);
            if (!current) return send(200,{state:'no_request'});
            scope.requestId = current.request_id;
            const result = await reconcileDeliveryRefund(db,scope);
            if (result.state==='refunded') {
              const creditReceipt = await recordDeliveryRefundReceipt(db,{...scope,companyId});
              return send(200,{...result,requestId:scope.requestId,amountCents:current.amount_cents,creditReceipt});
            }
            return send(result.state==='not_found' ? 404 : 200,{...result,requestId:scope.requestId,amountCents:current.amount_cents});
          }
          if (action==='refund-submit') {
            const result = await submitDeliveryRefund(db,scope);
            return send(result.state==='not_found' ? 404 : 200,result);
          }
          const {status,...result} = await reserveDeliveryRefund(db,{...scope,amountCents:body.amountCents},{fullOnly:true});
          return send(status,result);
        } catch (error) {
          if (error.status) return send(error.status,{error:error.message});
          if (error.message==='UNAUTHORIZED') return send(401,{error:'Bitte anmelden.'});
          if (error.message==='FORBIDDEN') return send(403,{error:'Nur Inhaber und Administratoren.'});
          return send(503,{error:'Erstattungsauftrag konnte noch nicht bestätigt werden.'});
        }
      }
      if (action==='merchant') {
        if (!eligible) return send(404,{error:'Standort nicht verfügbar.'});
        const token = /^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return send(401,{error:'Bitte anmelden.'});
        return merchant(req,send,restaurantId,createHash('sha256').update(token).digest('hex'));
      }
      if (action==='pickup') return advanceDeliveryOrder(db,req,send,idPattern,{live:true});
      return checkout(req,send,action);
    }
  };
}
