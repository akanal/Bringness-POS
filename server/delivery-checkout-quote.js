import {acceptsDeliveryOrders} from './pos-delivery-catalog.js';
import {depositQuote} from './pos-deposit.js';
import {distanceKm} from './ai-planning-core.js';
import {deliveryUuid,deliveryError} from './delivery-online-release.js';

const point=p=>Number.isFinite(p?.latitude)&&Math.abs(p.latitude)<=90&&Number.isFinite(p?.longitude)&&Math.abs(p.longitude)<=180;
export function deliveryCheckoutInput(input){
 if(!input||!deliveryUuid(input.requestId)||!deliveryUuid(input.restaurantId)||!['delivery','pickup'].includes(input.mode)||
  (input.expectedPaymentMode!==undefined&&!['test','live'].includes(input.expectedPaymentMode))||
  !/^\d{5}$/.test(input.postcode??'')||!Number.isSafeInteger(input.expectedTotalCents)||input.expectedTotalCents<1||input.expectedTotalCents>100000000||
  !Array.isArray(input.items)||!input.items.length||input.items.length>20||
  input.items.some(i=>!deliveryUuid(i?.id)||!Number.isInteger(i.qty)||i.qty<1||i.qty>99)||new Set(input.items.map(i=>i.id)).size!==input.items.length)
  throw deliveryError(400,'Warenkorb ist ungültig.');
 let address=null;
 if(input.mode==='delivery'){
  address={};
  for(const key of ['recipient','street','city']){
   const value=input.address?.[key];
   if(typeof value!=='string'||!value.trim()||value.length>160||/[\p{Cc}\p{Cf}]/u.test(value))throw deliveryError(400,'Bitte die Lieferadresse vollständig eingeben.');
   address[key]=value.trim();
  }
  if(!/\d/.test(address.street))throw deliveryError(400,'Bitte Straße und Hausnummer eingeben.');
 }
 return {requestId:input.requestId,restaurantId:input.restaurantId,mode:input.mode,postcode:input.postcode,
  expectedTotalCents:input.expectedTotalCents,...(input.expectedPaymentMode!==undefined?{expectedPaymentMode:input.expectedPaymentMode}:{}),address,deliveryPoint:point(input.deliveryPoint)?{latitude:input.deliveryPoint.latitude,longitude:input.deliveryPoint.longitude}:null,
  items:input.items.map(i=>({id:i.id,qty:i.qty})).sort((a,b)=>a.id.localeCompare(b.id))};
}

export async function quoteDeliveryCheckout(db,input){
 const shop=(await db.query(`SELECT r.company_id,s.settings,release.connection_id,release.merchant_id,release.profile_id,release.mode AS payment_mode
  FROM restaurants r JOIN pos_delivery_catalog s ON s.restaurant_id=r.id
  JOIN delivery_online_release release ON release.restaurant_id=r.id AND release.company_id=r.company_id AND release.active
  JOIN delivery_mollie_connections c ON c.seller_company_id=r.company_id AND c.connection_id=release.connection_id
    AND c.merchant_id=release.merchant_id AND c.profile_id=release.profile_id AND c.status='verified'
  WHERE r.id=$1 FOR SHARE OF r,s,release,c`,[input.restaurantId])).rows[0];
 if(!shop)throw Object.assign(deliveryError(409,'Mollie-Händlerverbindung ist nicht mehr verifiziert. Bitte den Betrieb kontaktieren.'),{code:'LIVE_PROFILE_NOT_VERIFIED'});
 const paymentMode=shop.payment_mode==='test'?'test':'live';
 if(input.expectedPaymentMode!==undefined&&input.expectedPaymentMode!==paymentMode)
  throw Object.assign(deliveryError(409,'Die Zahlungsfreigabe (Test/Live) wurde geändert. Bitte den Shop neu laden und erneut prüfen.'),{code:'LIVE_MERCHANT_MODE_MISMATCH'});
 const settings=shop.settings,delivery=input.mode==='delivery';
 if(!acceptsDeliveryOrders(settings,{restaurantId:input.restaurantId,paymentMode})||!settings[input.mode])
  throw deliveryError(409,'Onlinebestellung für diesen Shop derzeit nicht verfügbar.');
 if(delivery ? settings.deliveryArea ? !point(input.deliveryPoint)||!point(settings.deliveryArea)||distanceKm(settings.deliveryArea,input.deliveryPoint)>settings.deliveryArea.radiusKm : !settings.zones?.includes(input.postcode) : settings.postcode!==input.postcode)
  throw deliveryError(409,'Adresse liegt außerhalb des Liefergebiets.');
 const ids=input.items.map(i=>i.id);
 const products=(await db.query(`SELECT p.id,p.name,p.price_cents,p.tax_rate FROM products p
  LEFT JOIN categories c ON c.id=p.category_id AND c.restaurant_id=p.restaurant_id
  WHERE p.restaurant_id=$1 AND p.id=ANY($2::uuid[]) AND p.active AND p.ai_stock_available
    AND (p.category_id IS NULL OR c.active) AND coalesce($3::jsonb->'items'->>p.id::text,$3::jsonb->'groups'->>c.id::text) IN ($4,'both')
  ORDER BY p.id FOR SHARE OF p`,[input.restaurantId,ids,settings,input.mode])).rows;
 if(products.length!==ids.length)throw deliveryError(409,'Ein Artikel ist nicht mehr verfügbar.');
 const byId=new Map(products.map(p=>[p.id,p]));
 const items=input.items.map(i=>{const p=byId.get(i.id),taxRate=Number(p.tax_rate);
  if(!Number.isSafeInteger(p.price_cents)||p.price_cents<0||![0,7,19].includes(taxRate))throw deliveryError(409,'Artikelpreis oder Steuersatz muss geprüft werden.');
  const gross=p.price_cents*i.qty,net=Number((BigInt(gross)*100n+BigInt(100+taxRate)/2n)/BigInt(100+taxRate));
  return {productId:p.id,name:p.name,unitCents:p.price_cents,taxRate,qty:i.qty,grossCents:gross,netCents:net};});
 const rules=(await db.query('SELECT * FROM pos_deposit_rules WHERE product_id=ANY($1::uuid[]) FOR SHARE',[ids])).rows;
 const deposits=depositQuote(rules,items);
 const subtotal=items.reduce((sum,i)=>sum+i.grossCents,0),feeCents=delivery?settings.feeCents:0;
 if(delivery&&subtotal<settings.minimumCents)throw deliveryError(409,'Mindestbestellwert nicht erreicht.');
 const totalCents=subtotal+feeCents+deposits.reduce((sum,d)=>sum+d.totalCents,0);
 if(!Number.isSafeInteger(totalCents)||totalCents!==input.expectedTotalCents)throw deliveryError(409,'Warenkorbsumme wurde geändert. Bitte neu laden.');
 // Delivery tax cannot be guessed from mixed goods. The order can proceed
 // only with the merchant's explicit configured tax rate for this fee.
 const deliveryTaxRate=feeCents===0?0:settings.deliveryTaxRate;
 if(feeCents&&!([0,7,19].includes(deliveryTaxRate)))throw deliveryError(409,'Bitte den Steuersatz der Liefergebühr im Lieferdienst speichern.');
 return {companyId:shop.company_id,connectionId:shop.connection_id,merchantId:shop.merchant_id,profileId:shop.profile_id,paymentMode,category:settings.category,
  ...input,items,deposits,feeCents,deliveryTaxRate,totalCents,goodsNetCents:items.reduce((sum,i)=>sum+i.netCents,0)};
}
