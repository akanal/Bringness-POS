import {deliveryImprint,validateImprintSupplement} from './delivery-imprint.js';
import {migrateDeliveryOnlineRelease} from './delivery-online-release.js';
import {redeemReward} from './storefront-rewards.js';
import {distanceKm} from './ai-planning-core.js';
import {createHash} from 'node:crypto';
import {registerImage} from './online-register-tools.js';
import {orderNumber} from './order-number.js';
import {depositQuote} from './pos-deposit.js';
import {readJsonObject} from './http-body.js';
import {handleStorefrontCustomer,migrateStorefrontCustomers,storefrontCustomer} from './storefront-customer.js';

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const postcode = /^[0-9]{5}$/;
const categories = ['essen','lebensmittel','kiosk','blumen','mode'];
const validPoint = point => Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude) &&
  Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;

const modes = ['pickup','delivery'];
const orderingTestShopId = '8acc9c2b-3bfe-4d8d-94c2-c2cc6c8f1da8';
const defaults = {
  enabled:false, pickup:false, delivery:false, postcode:'', zones:[],
  category:'essen', minutes:30, feeCents:0, minimumCents:0, items:{}, groups:{}
};
const visible = `p.active AND p.ai_stock_available AND (p.category_id IS NULL OR c.active)`;
const products = `FROM products p LEFT JOIN categories c ON c.id=p.category_id AND c.restaurant_id=p.restaurant_id`;
// The selected restaurant's own company, not its customer, login, platform or marketplace.
const imprintSource = `jsonb_build_object('businessName',b.company_name,'street',b.street,'postalCode',b.postal_code,
  'city',b.city,'country',to_jsonb(b)->>'country','vatId',b.vat_id,
  'documentDetails',jsonb_build_object('email',to_jsonb(b)->'document_details'->>'email','phone',to_jsonb(b)->'document_details'->>'phone'))`;


export async function migratePosDeliveryCatalog(db) {
  await migrateStorefrontCustomers(db);
  await migrateDeliveryOnlineRelease(db);
  await db.query(`CREATE TABLE IF NOT EXISTS pos_delivery_catalog (
    restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
    settings jsonb NOT NULL,
    version integer NOT NULL DEFAULT 1
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS delivery_offer_categories (
    shop_type text NOT NULL,
    name text NOT NULL,
    PRIMARY KEY (shop_type,name)
  )`);
}

const berlinClock = new Intl.DateTimeFormat('en-GB',{
  timeZone:'Europe/Berlin',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const hoursPattern = /^([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-3]):[0-5][0-9]$/;

export function deliveryOpeningStatus(hours, now = new Date()) {
  if (!Array.isArray(hours) || hours.length !== 7) return null;
  const parts = Object.fromEntries(berlinClock.formatToParts(now).map(({type,value}) => [type,value]));
  const day = weekdays.indexOf(parts.weekday);
  const time = parts.hour + ':' + parts.minute;
  const [start,end] = (hours[day] || '').split('-');
  const [previousStart,previousEnd] = (hours[(day + 6) % 7] || '').split('-');
  return {isOpen:Boolean(start && time >= start && (end < start || time < end) ||
    previousStart && previousEnd < previousStart && time < previousEnd)};
}

// The designated demonstration shop may accept sandbox-only Mollie checkouts
// outside business hours. The caller must supply the server's active release
// mode, never a request parameter. All real orders keep the existing hours rule.
export function allowsAfterHoursTestCheckout(restaurantId, paymentMode) {
  return restaurantId === orderingTestShopId && paymentMode === 'test';
}
// The physical store's schedule is informational for fashion orders.
export function acceptsDeliveryOrders(settings, {restaurantId, paymentMode} = {}) {
  return settings?.enabled && (settings.category === 'mode' ||
    (settings.category === 'essen' && (deliveryOpeningStatus(settings.hours)?.isOpen !== false ||
      allowsAfterHoursTestCheckout(restaurantId, paymentMode))));
}

export function validateDeliveryCatalog(input) {
  const settings = {...defaults};
  for (const key of ['enabled','pickup','delivery']) {
    if (typeof input[key] !== 'boolean') return null;
    settings[key] = input[key];
  }
  if (typeof input.postcode !== 'string' || (input.postcode && !postcode.test(input.postcode))) return null;
  if (!Array.isArray(input.zones) || input.zones.length > 500 || input.zones.some(zone => typeof zone !== 'string' || !postcode.test(zone))) return null;
  if (input.deliveryTaxRate !== undefined) {
    if (input.deliveryTaxRate !== null && ![0,7,19].includes(input.deliveryTaxRate)) return null;
    settings.deliveryTaxRate = input.deliveryTaxRate;
  }
  if (input.deliveryArea !== undefined) {
    const area = input.deliveryArea;
    if (area !== null && (!validPoint(area) || !Number.isFinite(area.radiusKm) || area.radiusKm < 0.1 ||
        area.radiusKm > 50 || typeof area.address !== 'string' || !area.address.trim() || area.address.length > 200)) return null;
    settings.deliveryArea = area === null ? null : {
      latitude:area.latitude, longitude:area.longitude, radiusKm:area.radiusKm, address:area.address.trim()
    };
  }
  if(input.imprintSupplement!==undefined){const supplement=validateImprintSupplement(input.imprintSupplement);if(!supplement)return null;settings.imprintSupplement=supplement;}
  if(input.businessAddress!==undefined){if(typeof input.businessAddress!=='string'||input.businessAddress.length>160||/[\p{Cc}\p{Cf}]/u.test(input.businessAddress))return null;settings.businessAddress=input.businessAddress.trim();}
  if (!categories.includes(input.category)) return null;
  for (const [key,min,max] of [['minutes',1,1440],['feeCents',0,100000],['minimumCents',0,1000000]]) {
    if (!Number.isInteger(input[key]) || input[key] < min || input[key] > max) return null;
    settings[key] = input[key];
  }
  for (const key of ['items','groups']) {
    const rules = input[key];
    if (!rules || typeof rules !== 'object' || Array.isArray(rules) || Object.keys(rules).length > 3000) return null;
    if (Object.entries(rules).some(([key,value]) => !id.test(key) || !['off','both',...modes].includes(value))) return null;
    settings[key] = rules;
  }
  if (input.modeVariants !== undefined) {
    const entries = input.modeVariants;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) || Object.keys(entries).length > 3000) return null;
    const clean = {};
    for (const [key,value] of Object.entries(entries)) {
      if (!id.test(key) || !value || typeof value.family !== 'string' || typeof value.label !== 'string') return null;
      const family = value.family.trim(), label = value.label.trim();
      if (!family || family.length > 80 || !label || label.length > 80 || /[\p{Cc}\p{Cf}]/u.test(family+label)) return null;
      clean[key.toLowerCase()] = {family,label};
    }
    settings.modeVariants = clean;
  }
  if (settings.enabled && ((!settings.delivery && !settings.pickup) ||
      (settings.pickup && !input.postcode) || (settings.delivery && !input.zones.length && !settings.deliveryArea))) return null;
  if (input.hours !== undefined) {
    if (input.hours !== null && (!Array.isArray(input.hours) || input.hours.length !== 7 ||
        input.hours.some(range => typeof range !== 'string' ||
          (range !== '' && (!hoursPattern.test(range) || range.slice(0,5) === range.slice(6)))))) return null;
    settings.hours = input.hours;
  }
  if (input.offerCategory !== undefined) {
    if (typeof input.offerCategory !== 'string' || input.offerCategory.length > 48 || /[\p{Cc}\p{Cf}]/u.test(input.offerCategory)) return null;
    settings.offerCategory = input.offerCategory.trim();
  }
  if (input.offer !== undefined) {
    if (typeof input.offer !== 'string' || input.offer.length > 180 || /[\p{Cc}\p{Cf}]/u.test(input.offer)) return null;
    settings.offer = input.offer.trim();
  }
  if (input.loyalty !== undefined) {
    const rule = input.loyalty;
    if (rule !== null && (!Number.isInteger(rule?.target) || rule.target < 1 || rule.target > 100 ||
        typeof rule.reward !== 'string' || !rule.reward.trim() || rule.reward.trim().length > 160)) return null;
    settings.loyalty = rule === null ? null : {target:rule.target,reward:rule.reward.trim()};
  }
  for (const key of ['cover','logo']) {
    if (input[key] !== undefined) settings[key] = registerImage(input[key]);
  }
  return {...settings, postcode:input.postcode, zones:[...new Set(input.zones)], category:input.category};
}

export async function handlePosDeliveryCatalog(req,res,url,db,{owner,json}) {
  const path = url.pathname;
  if (await handleStorefrontCustomer(req,res,path,db,json)) return true;
  if (path === '/api/v1/delivery-portal/test-order') {
    if (req.method !== 'POST') return json(res,405,{error:'Methode nicht erlaubt.'});
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
      return json(res,415,{error:'Ungültiges Anfrageformat.'});
    }
    const customer = await storefrontCustomer(db,req);
    if (!customer) return json(res,401,{error:'Bitte als Kunde anmelden, um zu bestellen.'});
    const input = await readJsonObject(req,{maxBytes:16000});
    const restaurantId = orderingTestShopId;
    const items = input.items;
    if (input.restaurantId !== restaurantId || !modes.includes(input.mode) || typeof input.postcode !== 'string' || !postcode.test(input.postcode) ||
        typeof input.requestId !== 'string' || !id.test(input.requestId) || !Array.isArray(items) || !items.length || items.length > 20 ||
        items.some(item => typeof item?.id !== 'string' || !id.test(item.id) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99) ||
        new Set(items.map(item => item.id.toLowerCase())).size !== items.length) {
      return json(res,400,{error:'Ungültige Testbestellung.'});
    }
    const client = await db.connect();
    let committed = false;
    try {
      await client.query('BEGIN');
      const shop = (await client.query(`
        SELECT settings FROM pos_delivery_catalog
        WHERE restaurant_id=$1 FOR UPDATE`,[restaurantId])).rows[0];
      if (!shop) return json(res,404,{error:'Testbetrieb nicht verfügbar.'});
      const previous = (await client.query(`
        SELECT o.id,o.pickup_number,link.email FROM orders o
        LEFT JOIN storefront_customer_orders link ON link.order_id=o.id
        WHERE o.restaurant_id=$1 AND o.source='shop_pickup_test' AND o.guest_request_id=$2`,[restaurantId,input.requestId])).rows[0];
      if (previous) return previous.email === (customer?.email ?? null)
        ? json(res,200,{orderId:previous.id,number:orderNumber(previous)})
        : json(res,409,{error:'Diese Bestellkennung wurde bereits verwendet.'});
      const recent = (await client.query(`
        SELECT count(*)::int AS count FROM orders
        WHERE restaurant_id=$1 AND source='shop_pickup_test' AND created_at>now()-interval '1 minute'`,[restaurantId])).rows[0];
      if (recent.count >= 3) return json(res,429,{error:'Zu viele Testbestellungen. Bitte warte eine Minute und versuche es erneut.'});
      const settings = shop.settings;
      const delivery = input.mode === 'delivery';
      const eligible = delivery
        ? settings.delivery && (settings.deliveryArea
          ? validPoint(input.deliveryPoint) && validPoint(settings.deliveryArea) &&
            distanceKm(settings.deliveryArea,input.deliveryPoint) <= settings.deliveryArea.radiusKm
          : settings.zones?.includes(input.postcode))
        : settings.pickup && settings.postcode === input.postcode;
      if (!acceptsDeliveryOrders(settings) || !eligible) {
        return json(res,409,{error:'Testbestellung für diese Bestellart oder Adresse nicht verfügbar.'});
      }
      const ids = items.map(item => item.id.toLowerCase());
      const rows = (await client.query(`
        SELECT p.id,p.name,p.price_cents,p.tax_rate ${products}
        WHERE p.restaurant_id=$1 AND p.id=ANY($2::uuid[]) AND ${visible}
          AND coalesce($3::jsonb->'items'->>p.id::text,$3::jsonb->'groups'->>c.id::text) IN ($4,'both')
        FOR SHARE OF p`,[restaurantId,ids,JSON.stringify(settings),input.mode])).rows;
      if (rows.length !== items.length) return json(res,409,{error:'Ein Artikel ist nicht mehr verfügbar.'});
      const byId = new Map(rows.map(row => [row.id,row]));
      const cart = items.map((item,index) => ({...byId.get(ids[index]),productId:ids[index],qty:item.qty}));
      const rules = (await client.query('SELECT * FROM pos_deposit_rules WHERE product_id=ANY($1::uuid[]) FOR SHARE',[ids])).rows;
      const deposits = depositQuote(rules,cart);
      const subtotal = cart.reduce((sum,item) => sum + item.price_cents * item.qty,0);
      if (delivery && subtotal < settings.minimumCents) return json(res,409,{error:'Mindestbestellwert nicht erreicht.'});
      const total = subtotal + deposits.reduce((sum,line) => sum + line.totalCents,0) +
        (delivery ? settings.feeCents : 0);
      if (total <= 0 || total > 100000000 || total !== input.expectedTotalCents) {
        return json(res,409,{error:'Die Warenkorbsumme hat sich geändert. Bitte lade die Seite neu.'});
      }
      const order = (await client.query(`
        INSERT INTO orders(restaurant_id,source,status,total_cents,guest_request_id,qr_service_mode)
        VALUES($1,'shop_pickup_test','open',$2,$3,$4) RETURNING id,pickup_number`,
      [restaurantId,total,input.requestId,delivery ? 'restaurant' : 'pickup'])).rows[0];
      await client.query("SELECT set_config('bringness.deposit_checkout','yes',true)");
      for (const item of cart) {
        await client.query(`INSERT INTO order_items(order_id,product_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity)
          VALUES($1,$2,$3,$4,$5,$6)`,[order.id,item.id,item.name,item.price_cents,item.tax_rate,item.qty]);
      }
      for (const line of deposits) {
        await client.query(`INSERT INTO pos_deposit_lines(order_id,product_id,label,unit_cents,tax_rate,quantity)
          VALUES($1,$2,$3,$4,$5,$6)`,[order.id,line.productId,line.label,line.unitCents,line.taxRate,line.qty]);
        await client.query(`INSERT INTO order_items(order_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity)
          VALUES($1,$2,$3,$4,$5)`,[order.id,'Pfand: '+line.label,line.unitCents,line.taxRate,line.qty]);
      }
      if (customer) {
        await client.query('INSERT INTO storefront_customer_orders(order_id,email) VALUES($1,$2)',[order.id,customer.email]);
      }
      await client.query('COMMIT');
      committed = true;
      return json(res,201,{orderId:order.id,number:orderNumber(order)});
    } finally {
      try { if (!committed) await client.query('ROLLBACK'); } finally { client.release(); }
    }
  }
  if (path === '/api/v1/platform/control/delivery-offer-categories') {
    const token = /^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) return json(res,401,{error:'Bitte anmelden.'});
    if (req.method !== 'GET' && req.method !== 'POST') return json(res,405,{error:'Methode nicht erlaubt.'});
    const input = req.method === 'POST' ? await readJsonObject(req,{maxBytes:2048}) : null;
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (input && (!categories.includes(input.shopType) || !name || name.length>48 || /[\p{Cc}\p{Cf}]/u.test(name))) {
      return json(res,400,{error:'Bitte Shopart und Rubrikname prüfen.'});
    }
    const hash = createHash('sha256').update(token).digest('hex');
    const authorization = `SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id
      JOIN platform_admins a ON a.user_id=u.id AND a.active
      WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active'
        AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u,a`;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const access = await client.query(authorization,[hash]);
      if (!access.rows.length) {
        await client.query('ROLLBACK');
        return json(res,403,{error:'Nur Bringness-Plattformadministratoren.'});
      }
      if (input) await client.query(`INSERT INTO delivery_offer_categories(shop_type,name)
        VALUES ($1,$2) ON CONFLICT DO NOTHING`,[input.shopType,name]);
      const {rows} = await client.query('SELECT shop_type AS "shopType",name FROM delivery_offer_categories ORDER BY shop_type,name');
      await client.query('COMMIT');
      return json(res,200,{categories:rows,shopTypes:categories});
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  if (path === '/api/v1/pos/delivery-reward') {
    const actor = await owner(req,res,db);
    return actor ? redeemReward(req,res,db,actor,json) : true;
  }
  if (path === '/api/v1/pos/delivery-catalog') {
    const actor = await owner(req,res,db);
    if (!actor) return true;
    const restaurantId = url.searchParams.get('restaurantId');
    if (!id.test(restaurantId ?? '')) return json(res,400,{error:'Bitte einen Betrieb auswählen.'});
    if (req.method === 'GET') {
      const row = (await db.query(`SELECT s.settings, s.version, ${imprintSource} AS "imprintSource",
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'active',c.active) ORDER BY c.sort_order,c.name,c.id),'[]') FROM categories c WHERE c.restaurant_id=r.id) AS groups,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'categoryId',p.category_id,'cents',p.price_cents,'active',(${visible})) ORDER BY c.sort_order,p.name,p.id),'[]') ${products} WHERE p.restaurant_id=r.id) AS items
        FROM restaurants r LEFT JOIN pos_delivery_catalog s ON s.restaurant_id=r.id
        LEFT JOIN company_billing_profiles b ON b.company_id=r.company_id
        WHERE r.id=$1 AND r.company_id=$2`,[restaurantId,actor.company_id])).rows[0];
      if (!row) return json(res,404,{error:'Betrieb nicht gefunden.'});
      const {rows:offerCategories} = await db.query('SELECT shop_type AS "shopType",name FROM delivery_offer_categories ORDER BY name');
      const {imprintSource:source,...safeRow}=row;
      return json(res,200,{...safeRow,imprint:deliveryImprint(source,row.settings?.imprintSupplement),offerCategories,settings:row.settings ?? defaults,version:row.version ?? 0});
    }
    if (req.method !== 'PUT') return json(res,405,{error:'Methode nicht erlaubt.'});
    const input = await readJsonObject(req,{maxBytes:800000});
    let settings;
    try {
      settings = validateDeliveryCatalog(input);
    } catch (error) {
      if (error.status !== 400) throw error;
      return json(res,400,{error:error.message});
    }
    if (!settings || !Number.isInteger(input.version) || input.version < 0) return json(res,400,{error:'Bitte Bestellarten, Postleitzahlen und Sortiment prüfen.'});
    if (settings.offerCategory) {
      const match = await db.query('SELECT 1 FROM delivery_offer_categories WHERE shop_type=$1 AND name=$2',
        [settings.category,settings.offerCategory]);
      if (!match.rows.length) return json(res,400,{error:'Bitte eine freigegebene Angebotsrubrik auswählen.'});
    }
    // New publication must have at least the core legal identity/contact fields.
    // Existing shops remain editable so missing data can be remedied; do not silently
    // change their settings or claim they meet all legal requirements.
    if(settings.enabled){
      const current=(await db.query(`SELECT s.settings, ${imprintSource} AS "imprintSource"
        FROM restaurants r LEFT JOIN pos_delivery_catalog s ON s.restaurant_id=r.id
        LEFT JOIN company_billing_profiles b ON b.company_id=r.company_id
        WHERE r.id=$1 AND r.company_id=$2`,[restaurantId,actor.company_id])).rows[0];
      if(!current)return json(res,404,{error:'Betrieb nicht gefunden.'});
      if(!current.settings?.enabled){
        const imprint=deliveryImprint(current.imprintSource,settings.imprintSupplement??current.settings?.imprintSupplement);
        if(!imprint.coreComplete)return json(res,422,{error:'Vor der Veröffentlichung bitte die fehlenden Anbieterangaben im Händlerimpressum und in den POS-Firmen-/Verkäuferangaben ergänzen.',imprintMissing:imprint.missing});
      }
    }
    const result = await db.query(`
      WITH allowed AS (
        SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id
        JOIN sessions s ON s.user_id=u.id
        WHERE r.id=$1 AND u.id=$2 AND s.token_hash=$3 AND s.expires_at>now()
          AND u.status='active' AND NOT coalesce(u.must_change_password,false) AND u.role IN ('owner','admin')
      ), updated AS (
        UPDATE pos_delivery_catalog catalog SET settings=catalog.settings || $4::jsonb,version=version+1 FROM allowed
        WHERE catalog.restaurant_id=allowed.id AND catalog.version=$5 RETURNING catalog.version
      ), inserted AS (
        INSERT INTO pos_delivery_catalog(restaurant_id,settings)
        SELECT id,$4::jsonb FROM allowed WHERE $5=0 ON CONFLICT DO NOTHING RETURNING version
      )
      SELECT version FROM updated UNION ALL SELECT version FROM inserted`,
      [restaurantId,actor.id,actor.sessionHash,JSON.stringify(settings),input.version]);
    return result.rows.length ? json(res,200,{version:result.rows[0].version}) :
      json(res,409,{error:'Einstellungen oder Zugriff haben sich geändert. Bitte neu laden.'});
  }
  if (path !== '/api/v1/delivery-catalog') return false;
  if (req.method !== 'GET') return json(res,405,{error:'Methode nicht erlaubt.'});
  const browse = url.searchParams.get('browse') === '1';
  const zip = url.searchParams.get('postcode') || '';
  const mode = url.searchParams.get('mode');
  const category = url.searchParams.get('category') ?? 'essen';
  const restaurantId = url.searchParams.get('restaurantId');
  if ((!browse && !postcode.test(zip ?? '')) || (zip && !postcode.test(zip)) || !modes.includes(mode) || !categories.includes(category) || (restaurantId && !id.test(restaurantId))) {
    return json(res,400,{error:'Ungültige Shopsuche.'});
  }
  const point = {
    latitude:Number(url.searchParams.get('latitude') ?? NaN),
    longitude:Number(url.searchParams.get('longitude') ?? NaN)
  };
  const addressPreview = mode === 'delivery' && url.searchParams.get('addressPreview') === '1' &&
    (Boolean(restaurantId) || !validPoint(point));
  const {rows} = await db.query(`
    SELECT r.id,r.name, EXISTS(SELECT 1 FROM delivery_online_release release WHERE release.restaurant_id=r.id AND release.company_id=r.company_id AND release.active) AS "onlineCheckout", (SELECT release.mode FROM delivery_online_release release WHERE release.restaurant_id=r.id AND release.company_id=r.company_id AND release.active) AS "onlinePaymentMode", s.settings->'deliveryArea' AS "deliveryArea",
      (s.settings->>'delivery'='true' AND menu.delivery) AS "deliveryEnabled", (s.settings->>'minutes')::int AS minutes,
      (s.settings->>'feeCents')::int AS "feeCents", (s.settings->>'minimumCents')::int AS "minimumCents",
      (s.settings->>'delivery'='true' AND (s.settings->'zones') ? $1 AND menu.delivery) AS delivery,
      (s.settings->>'pickup'='true' AND ($7 OR s.settings->>'postcode'=$1) AND menu.pickup) AS pickup,
      s.settings->>'postcode' AS "shopPostcode",
      s.settings->'hours' AS hours, s.settings->>'offer' AS offer, (SELECT a.name FROM delivery_offer_categories a WHERE a.shop_type=s.settings->>'category'
        AND a.name=s.settings->>'offerCategory') AS "offerCategory" ,
      CASE WHEN $4::uuid IS NOT NULL THEN ${imprintSource} END AS "imprintSource",
      CASE WHEN $4::uuid IS NOT NULL THEN s.settings->'imprintSupplement' END AS "imprintSupplement",
      CASE WHEN $4::uuid IS NOT NULL THEN jsonb_build_object('cover',s.settings->'cover','logo',s.settings->'logo') END AS "shopProfile", CASE WHEN $4::uuid IS NOT NULL THEN menu.items END AS menu
    FROM pos_delivery_catalog s JOIN restaurants r ON r.id=s.restaurant_id
    LEFT JOIN company_billing_profiles b ON b.company_id=r.company_id AND $4::uuid IS NOT NULL
    JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,
        'cents',p.price_cents,'taxRate',p.tax_rate,'category',c.name,'image',p.image_url,
        'allergens',ARRAY(SELECT jsonb_build_object('code',a.code,'name',a.name_de)
          FROM product_allergens pa JOIN allergen_catalog a USING(code) WHERE pa.product_id=p.id ORDER BY a.code),
        'additives',ARRAY(SELECT jsonb_build_object('code',a.code,'name',a.name_de)
          FROM product_additives pa JOIN additive_catalog a USING(code) WHERE pa.product_id=p.id ORDER BY a.code),
        'depositCents',coalesce(d.amount_cents * d.units,0), 'modeVariant',CASE WHEN $3='mode' THEN s.settings->'modeVariants'->p.id::text END)
        ORDER BY c.sort_order,c.name,p.name,p.id)
        FILTER (WHERE $4::uuid IS NOT NULL AND (rule.mode IN ($2,'both') OR ($7 AND rule.mode IN ('delivery','pickup','both')))) AS items,
        bool_or(rule.mode IN ('delivery','both')) AS delivery,
        bool_or(rule.mode IN ('pickup','both')) AS pickup
      ${products}
      LEFT JOIN pos_deposit_rules d ON d.product_id=p.id
      CROSS JOIN LATERAL (SELECT coalesce(s.settings->'items'->>p.id::text,s.settings->'groups'->>c.id::text) AS mode) rule
      WHERE p.restaurant_id=r.id AND ${visible}
      HAVING bool_or(rule.mode IN ($2,'both') OR ($7 AND rule.mode IN ('delivery','pickup','both')))
    ) menu ON true
    WHERE s.settings->>'enabled'='true' AND s.settings->>'category'=$3
      AND ($4::uuid IS NULL OR r.id=$4)
      AND ($7 OR CASE WHEN $2='delivery' THEN s.settings->>'delivery'='true' AND ((s.settings->'zones') ? $1 OR (jsonb_typeof(s.settings->'deliveryArea')='object' AND
        ($5 OR ($6 AND ($4 IS NOT NULL OR substring(s.settings->'deliveryArea'->>'address' FROM ',[[:space:]]*([0-9]{5})[[:space:]]')=$1)))))
        ELSE s.settings->>'pickup'='true' AND s.settings->>'postcode'=$1 END)
    ORDER BY r.name,r.id`,[zip,mode,category,restaurantId,validPoint(point),addressPreview,browse]);
  let mainAddress;
  if (mode === 'delivery' && restaurantId && !validPoint(point) && rows.some(row=>row.deliveryArea) &&
      url.searchParams.get('useMainAddress') === '1') {
    const customer = await storefrontCustomer(db,req);
    if (customer) {
      const {rows:[profile]} = await db.query('SELECT details FROM storefront_customer_details WHERE email=$1',[customer.email]);
      const details = profile?.details;
      if (details?.postcode === zip && details.street && details.city) {
        mainAddress = details.street+', '+details.postcode+' '+details.city;
      }
    }
  }
  const normalizedAddress = address => String(address ?? '').toLocaleLowerCase('de')
    .replace(/straße|strasse|str\./g,'str').replace(/[^\p{L}\p{N}]/gu,'');
  const now = new Date();
  return json(res,200,{restaurants:rows.map(({hours,deliveryArea,deliveryEnabled,imprintSource,imprintSupplement,...row}) => {
    const mainAddressPoint = mainAddress && validPoint(deliveryArea) &&
      normalizedAddress(mainAddress) === normalizedAddress(deliveryArea.address)
      ? {latitude:deliveryArea.latitude,longitude:deliveryArea.longitude} : undefined;
    const deliveryPoint = mainAddressPoint ?? point;
    if (deliveryArea) {
      row.delivery = Boolean(deliveryEnabled && validPoint(deliveryPoint) && validPoint(deliveryArea) &&
        distanceKm(deliveryArea,deliveryPoint) <= deliveryArea.radiusKm);
    }
    if (row.delivery && mainAddressPoint) row.mainAddressPoint = mainAddressPoint;
    return {...row, ...(restaurantId ? {imprint:deliveryImprint(imprintSource,imprintSupplement)} : {}), ...(deliveryEnabled && !row.delivery && (browse || (addressPreview && deliveryArea)) ? {
      requiresDeliveryAddress:true, deliveryAddressOutsideArea:validPoint(point)
    } : {}),
      afterHoursTestCheckout:allowsAfterHoursTestCheckout(row.id,row.onlinePaymentMode) && row.onlineCheckout === true,
      openingStatus:deliveryOpeningStatus(hours,now), ...(restaurantId && Array.isArray(hours) && hours.length === 7 && hours.every(range => typeof range === 'string' && (range === '' || hoursPattern.test(range))) ? {openingHoursToday:hours[weekdays.indexOf(berlinClock.formatToParts(now).find(part=>part.type === 'weekday')?.value)]} : {})};
  }).filter(row => browse || mode !== 'delivery' || row.delivery || row.requiresDeliveryAddress)});
}
