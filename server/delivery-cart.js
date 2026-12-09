import {deliveryOpeningStatus} from './pos-delivery-catalog.js';

export function parseDeliveryCart(input,idPattern,postcodePattern) {
  const {restaurantId,postcode,mode,items,expectedTotalCents} = input;
  if (typeof restaurantId!=='string' || !idPattern.test(restaurantId) ||
      typeof postcode!=='string' || !postcodePattern.test(postcode) || !['pickup','delivery'].includes(mode) ||
      !Number.isSafeInteger(expectedTotalCents) || !Array.isArray(items) || !items.length || items.length>20 ||
      items.some(item=>typeof item?.id!=='string'||!idPattern.test(item.id)||!Number.isInteger(item.qty)||item.qty<1||item.qty>99)) {
    return {error:'Bitte Bestellart, Postleitzahl und Warenkorb prüfen.'};
  }
  const cart = items.map(({id,qty})=>({id:id.toLowerCase(),qty})).sort((a,b)=>a.id.localeCompare(b.id));
  if (new Set(cart.map(item=>item.id)).size !== cart.length) return {error:'Doppelte Artikel im Warenkorb.'};
  return {restaurantId,postcode,mode,cart,expectedTotalCents};
}

export async function priceDeliveryCart(client,{restaurantId,postcode,mode,cart,expectedTotalCents}) {
  const {rows:[location]} = await client.query(
    'SELECT settings FROM pos_delivery_catalog WHERE restaurant_id=$1 FOR SHARE',[restaurantId]
  );
  const settings = location?.settings;
  const available = mode==='pickup'
    ? settings?.pickup && settings.postcode===postcode
    : settings?.delivery && (settings.deliveryArea || settings.zones?.includes(postcode));
  if (!settings?.enabled || !available || deliveryOpeningStatus(settings.hours)?.isOpen===false) {
    return {error:'Diese Bestellart ist am Standort derzeit nicht verfügbar.'};
  }
  const {rows:products} = await client.query(`SELECT p.id,p.name,p.price_cents,p.tax_rate,
      coalesce(d.amount_cents * d.units,0) AS deposit_cents,
      d.amount_cents AS deposit_unit_cents,d.units AS deposit_units,d.label AS deposit_label,d.tax_rate AS deposit_tax_rate
    FROM products p
    LEFT JOIN categories c ON c.id=p.category_id AND c.restaurant_id=p.restaurant_id
    LEFT JOIN pos_deposit_rules d ON d.product_id=p.id
    WHERE p.restaurant_id=$1 AND p.id=ANY($2::uuid[]) AND p.active AND p.ai_stock_available
      AND (p.category_id IS NULL OR c.active)
      AND coalesce($3::jsonb->'items'->>p.id::text,$3::jsonb->'groups'->>c.id::text) IN ($4,'both')
    FOR SHARE OF p`,[restaurantId,cart.map(item=>item.id),JSON.stringify(settings),mode]);
  const byId = new Map(products.map(product=>[product.id,product]));
  if (cart.some(item=>!byId.has(item.id))) {
    return {error:'Ein Artikel ist nicht mehr verfügbar. Bitte lade die Speisekarte neu.'};
  }
  let subtotal = 0;
  let deposit = 0;
  for (const item of cart) {
    const product = byId.get(item.id);
    subtotal += product.price_cents*item.qty;
    deposit += product.deposit_cents*item.qty;
  }
  const fee = mode==='delivery' ? settings.feeCents : 0;
  const totalCents = subtotal+deposit+fee;
  if (totalCents<=0 || totalCents>100000000 || totalCents!==expectedTotalCents ||
      (mode==='delivery' && subtotal<settings.minimumCents)) {
    return {error:'Preis oder Mindestbestellwert hat sich geändert. Bitte prüfe den Warenkorb.'};
  }
  return {byId,subtotal,fee,totalCents,deliveryRadius:settings.deliveryArea ? {point:[settings.deliveryArea.longitude,settings.deliveryArea.latitude],km:settings.deliveryArea.radiusKm} : settings.deliveryRadius};
}
