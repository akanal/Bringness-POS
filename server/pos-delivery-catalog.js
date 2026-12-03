import {distanceKm,locateDeliveryPoint} from './delivery-distance.js';
import {createHash} from 'node:crypto';
import {registerImage} from './online-register-tools.js';
import {readJsonObject} from './http-body.js';

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const postcode = /^[0-9]{5}$/;
const categories = ['essen','lebensmittel','kiosk','blumen','mode'];
const modes = ['pickup','delivery'];
const defaults = {
  enabled:false, pickup:false, delivery:false, postcode:'', zones:[],
  category:'essen', minutes:30, feeCents:0, minimumCents:0, items:{}, groups:{}
};
const visible = `p.active AND p.ai_stock_available AND (p.category_id IS NULL OR c.active)`;
const products = `FROM products p LEFT JOIN categories c ON c.id=p.category_id AND c.restaurant_id=p.restaurant_id`;

export async function migratePosDeliveryCatalog(db) {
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

export function validateDeliveryCatalog(input) {
  const settings = {...defaults};
  for (const key of ['enabled','pickup','delivery']) {
    if (typeof input[key] !== 'boolean') return null;
    settings[key] = input[key];
  }
  if (typeof input.postcode !== 'string' || (input.postcode && !postcode.test(input.postcode))) return null;
  if (!Array.isArray(input.zones) || input.zones.length > 500 || input.zones.some(zone => typeof zone !== 'string' || !postcode.test(zone))) return null;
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
  if (settings.enabled && ((!settings.delivery && !settings.pickup) ||
      (settings.pickup && !input.postcode) || (settings.delivery && !input.zones.length))) return null;
  if (input.deliveryRadius !== undefined) {
    const radius = input.deliveryRadius;
    if (radius===null) settings.deliveryRadius = null;
    else {
      if (!radius || !Number.isFinite(radius.km) || radius.km<0.1 || radius.km>50 ||
          typeof radius.street!=='string' || typeof radius.city!=='string' ||
          !radius.street.trim() || radius.street.length>140 || !radius.city.trim() ||
          radius.city.length>100 || !postcode.test(input.postcode)) return null;
      settings.deliveryRadius = {km:radius.km,street:radius.street.trim(),city:radius.city.trim()};
    }
  }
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
  for (const key of ['cover','logo']) {
    if (input[key] !== undefined) settings[key] = registerImage(input[key]);
  }
  return {...settings, postcode:input.postcode, zones:[...new Set(input.zones)], category:input.category};
}

export async function handlePosDeliveryCatalog(req,res,url,db,{owner,json}) {
  const path = url.pathname;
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
  if (path === '/api/v1/pos/delivery-catalog') {
    const actor = await owner(req,res,db);
    if (!actor) return true;
    const restaurantId = url.searchParams.get('restaurantId');
    if (!id.test(restaurantId ?? '')) return json(res,400,{error:'Bitte einen Betrieb auswählen.'});
    if (req.method === 'GET') {
      const row = (await db.query(`SELECT s.settings, s.version,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'active',c.active) ORDER BY c.sort_order,c.name,c.id),'[]') FROM categories c WHERE c.restaurant_id=r.id) AS groups,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'categoryId',p.category_id,'cents',p.price_cents,'active',(${visible})) ORDER BY c.sort_order,p.name,p.id),'[]') ${products} WHERE p.restaurant_id=r.id) AS items
        FROM restaurants r LEFT JOIN pos_delivery_catalog s ON s.restaurant_id=r.id
        WHERE r.id=$1 AND r.company_id=$2`,[restaurantId,actor.company_id])).rows[0];
      if (!row) return json(res,404,{error:'Betrieb nicht gefunden.'});
      const {rows:offerCategories} = await db.query('SELECT shop_type AS "shopType",name FROM delivery_offer_categories ORDER BY name');
      return json(res,200,{...row,offerCategories,settings:row.settings ?? defaults,version:row.version ?? 0});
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
    if (settings.deliveryRadius) {
      const {street,city} = settings.deliveryRadius;
      try {
        const point = await locateDeliveryPoint({street,city,postcode:settings.postcode});
        if (!point) return json(res,400,{error:'Die Standortadresse konnte nicht eindeutig gefunden werden.'});
        settings.deliveryRadius.point = point;
      } catch {
        return json(res,503,{error:'Adressprüfung vorübergehend nicht verfügbar.'});
      }
    }
    if (settings.offerCategory) {
      const match = await db.query('SELECT 1 FROM delivery_offer_categories WHERE shop_type=$1 AND name=$2',
        [settings.category,settings.offerCategory]);
      if (!match.rows.length) return json(res,400,{error:'Bitte eine freigegebene Angebotsrubrik auswählen.'});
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
  const zip = url.searchParams.get('postcode');
  const mode = url.searchParams.get('mode');
  const category = url.searchParams.get('category') ?? 'essen';
  const restaurantId = url.searchParams.get('restaurantId');
  if (!postcode.test(zip ?? '') || !modes.includes(mode) || !categories.includes(category) || (restaurantId && !id.test(restaurantId))) {
    return json(res,400,{error:'Ungültige Shopsuche.'});
  }
  const {rows} = await db.query(`
    SELECT r.id,r.name, (s.settings->>'minutes')::int AS minutes,
      (s.settings->>'feeCents')::int AS "feeCents", (s.settings->>'minimumCents')::int AS "minimumCents",
      (s.settings->>'delivery'='true' AND (s.settings->'zones') ? $1 AND menu.delivery) AS delivery,
      (s.settings->>'pickup'='true' AND s.settings->>'postcode'=$1 AND menu.pickup) AS pickup,
      s.settings->'hours' AS hours, s.settings->'deliveryRadius'->'point' AS "searchPoint", s.settings->>'offer' AS offer, (SELECT a.name FROM delivery_offer_categories a WHERE a.shop_type=s.settings->>'category'
        AND a.name=s.settings->>'offerCategory') AS "offerCategory" ,
      CASE WHEN $4::uuid IS NOT NULL THEN jsonb_build_object('cover',s.settings->'cover','logo',s.settings->'logo') END AS "shopProfile", CASE WHEN $4::uuid IS NOT NULL THEN menu.items END AS menu
    FROM pos_delivery_catalog s JOIN restaurants r ON r.id=s.restaurant_id
    JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,
        'cents',p.price_cents,'taxRate',p.tax_rate,'category',c.name,'image',p.image_url,
        'depositCents',coalesce(d.amount_cents * d.units,0))
        ORDER BY c.sort_order,c.name,p.name,p.id)
        FILTER (WHERE $4::uuid IS NOT NULL AND rule.mode IN ($2,'both')) AS items,
        bool_or(rule.mode IN ('delivery','both')) AS delivery,
        bool_or(rule.mode IN ('pickup','both')) AS pickup
      ${products}
      LEFT JOIN pos_deposit_rules d ON d.product_id=p.id
      CROSS JOIN LATERAL (SELECT coalesce(s.settings->'items'->>p.id::text,s.settings->'groups'->>c.id::text) AS mode) rule
      WHERE p.restaurant_id=r.id AND ${visible}
      HAVING bool_or(rule.mode IN ($2,'both'))
    ) menu ON true
    WHERE s.settings->>'enabled'='true' AND s.settings->>'category'=$3
      AND ($4::uuid IS NULL OR r.id=$4)
      AND CASE WHEN $2='delivery' THEN s.settings->>'delivery'='true' AND (s.settings->'zones') ? $1
        ELSE s.settings->>'pickup'='true' AND s.settings->>'postcode'=$1 END
    ORDER BY r.name,r.id`,[zip,mode,category,restaurantId]);
  const radius = url.searchParams.get('radius');
  let selected = rows;
  if (radius!==null && !restaurantId) {
    const km = Number(radius);
    if (!Number.isFinite(km) || km<0.1 || km>50) return json(res,400,{error:'Ungültiger Suchradius.'});
    try {
      const point = await locateDeliveryPoint({postcode:zip});
      if (!point) return json(res,400,{error:'Die Postleitzahl konnte nicht eindeutig verortet werden.'});
      selected = rows.filter(row=>Array.isArray(row.searchPoint) && distanceKm(point,row.searchPoint)<=km);
    } catch {
      return json(res,503,{error:'Die Umkreissuche ist vorübergehend nicht verfügbar.'});
    }
  }
  const now = new Date();
  return json(res,200,{restaurants:selected.map(({hours,searchPoint,...row}) => ({...row,openingStatus:deliveryOpeningStatus(hours,now)}))});
}
