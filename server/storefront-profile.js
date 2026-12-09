import {issueReward,migrateStorefrontRewards,unusedStamps} from './storefront-rewards.js';
import {readJsonObject} from './http-body.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function migrateStorefrontProfile(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS storefront_customer_details (
    email text PRIMARY KEY, details jsonb NOT NULL
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS storefront_favorites (
    email text NOT NULL, restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    PRIMARY KEY (email,restaurant_id)
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS storefront_addresses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, label text NOT NULL, postcode text NOT NULL,
    latitude double precision NOT NULL, longitude double precision NOT NULL, UNIQUE(email,label,postcode)
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS storefront_customer_orders (
    order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, email text NOT NULL
  )`);
  await db.query('ALTER TABLE storefront_customer_orders ADD COLUMN IF NOT EXISTS stamp_eligible boolean NOT NULL DEFAULT true');
  await db.query('CREATE INDEX IF NOT EXISTS storefront_customer_orders_email ON storefront_customer_orders(email)');
  await db.query(`CREATE TABLE IF NOT EXISTS storefront_stamp_cards (
    email text NOT NULL, restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    target integer NOT NULL CHECK(target BETWEEN 1 AND 100), reward text NOT NULL,
    joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(email,restaurant_id)
  )`);
  await migrateStorefrontRewards(db);
}

export async function handleStorefrontProfile(req,res,action,db,email,json) {
  if (action === 'profile' && req.method === 'GET') {
    const [favorites,addresses,orders,cards,details] = await Promise.all([
      db.query(`SELECT r.id,r.name,s.settings->>'category' AS category
        FROM storefront_favorites f JOIN restaurants r ON r.id=f.restaurant_id
        LEFT JOIN pos_delivery_catalog s ON s.restaurant_id=r.id
        WHERE f.email=$1 ORDER BY r.name,r.id`,[email]),
      db.query('SELECT id,label,postcode,latitude,longitude FROM storefront_addresses WHERE email=$1 ORDER BY label,id',[email]),
      db.query(`SELECT o.id,coalesce(lpad(o.pickup_number::text,greatest(3,length(o.pickup_number::text)),'0'),'') AS number,
        r.name AS shop, o.total_cents AS "totalCents", o.created_at AS "placedAt",
        CASE WHEN o.source='web_pickup' OR o.qr_service_mode='pickup' THEN 'pickup' ELSE 'delivery' END AS mode,
        (o.source='shop_pickup_test') AS test, o.status
        FROM storefront_customer_orders link JOIN orders o ON o.id=link.order_id
        JOIN restaurants r ON r.id=o.restaurant_id WHERE link.email=$1
        ORDER BY o.created_at DESC,o.id LIMIT 50`,[email]),
      db.query(`SELECT r.id,r.name,coalesce(card.target,(catalog.settings->'loyalty'->>'target')::int) AS target,
        coalesce(card.reward,catalog.settings->'loyalty'->>'reward') AS reward,
        (card.email IS NOT NULL) AS joined,
        ${unusedStamps} AS stamps
        FROM restaurants r LEFT JOIN pos_delivery_catalog catalog ON catalog.restaurant_id=r.id
        LEFT JOIN storefront_stamp_cards card ON card.restaurant_id=r.id AND card.email=$1
        WHERE card.email IS NOT NULL OR (catalog.settings->>'enabled'='true' AND jsonb_typeof(catalog.settings->'loyalty')='object')
        ORDER BY card.joined_at DESC NULLS LAST,r.name LIMIT 100`,[email]),
      db.query('SELECT details FROM storefront_customer_details WHERE email=$1',[email])
    ]);
    return json(res,200,{email,details:details.rows[0]?.details ?? null,favorites:favorites.rows.map(row=>row.id),favoriteShops:favorites.rows,addresses:addresses.rows,orders:orders.rows,cards:cards.rows});
  }
  if (req.method !== 'POST' || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    return json(res,405,{error:'Ungültige Anfrage.'});
  }
  const input = await readJsonObject(req,{maxBytes:4000});
  if (action === 'profile') {
    const fields = ['firstName','lastName','street','postcode','city','phone'];
    const details = Object.fromEntries(fields.map(key => [key,typeof input[key] === 'string' ? input[key].trim() : '']));
    if (fields.some(key => !details[key] || details[key].length > 120 || /[\r\n]/.test(details[key])) ||
        !/^\d{5}$/.test(details.postcode) || !/^\+?[0-9 ()/.-]{6,30}$/.test(details.phone) ||
        details.phone.replace(/\D/g,'').length < 6) {
      return json(res,400,{error:'Bitte prüfe Name, vollständige Adresse und Telefonnummer.'});
    }
    await db.query(`INSERT INTO storefront_customer_details(email,details) VALUES($1,$2::jsonb)
      ON CONFLICT(email) DO UPDATE SET details=excluded.details`,[email,JSON.stringify(details)]);
    return json(res,200,{details});
  } else if (action === 'favorite') {
    if (!uuid.test(input.id ?? '') || typeof input.active !== 'boolean') return json(res,400,{error:'Ungültiger Favorit.'});
    if (input.active) await db.query(`INSERT INTO storefront_favorites(email,restaurant_id)
      SELECT $1,id FROM restaurants WHERE id=$2 ON CONFLICT DO NOTHING`,[email,input.id]);
    else await db.query('DELETE FROM storefront_favorites WHERE email=$1 AND restaurant_id=$2',[email,input.id]);
  } else if (action === 'address') {
    if (input.remove === true) {
      if (!uuid.test(input.id ?? '')) return json(res,400,{error:'Ungültige Adresse.'});
      await db.query('DELETE FROM storefront_addresses WHERE email=$1 AND id=$2',[email,input.id]);
    } else {
      const label = typeof input.label === 'string' ? input.label.trim() : '';
      if (!label || label.length>200 || !/^[0-9]{5}$/.test(input.postcode ?? '') ||
          !Number.isFinite(input.latitude) || Math.abs(input.latitude)>90 ||
          !Number.isFinite(input.longitude) || Math.abs(input.longitude)>180) {
        return json(res,400,{error:'Wähle eine vollständige Adresse aus.'});
      }
      const result = await db.query(`INSERT INTO storefront_addresses(email,label,postcode,latitude,longitude)
        SELECT $1,$2,$3,$4,$5 WHERE (SELECT count(*) FROM storefront_addresses WHERE email=$1)<20
        ON CONFLICT(email,label,postcode) DO UPDATE SET latitude=excluded.latitude,longitude=excluded.longitude
        RETURNING id,label,postcode,latitude,longitude`,[email,label,input.postcode,input.latitude,input.longitude]);
      if (!result.rows.length) return json(res,409,{error:'Dein Adressbuch enthält bereits 20 Adressen.'});
      return json(res,200,{address:result.rows[0]});
    }
  } else if (action === 'stamp-card') {
    if (!uuid.test(input.id ?? '')) return json(res,400,{error:'Ungültige Stempelkarte.'});
    const result = await db.query(`INSERT INTO storefront_stamp_cards(email,restaurant_id,target,reward)
      SELECT $1,restaurant_id,(settings->'loyalty'->>'target')::int,settings->'loyalty'->>'reward'
      FROM pos_delivery_catalog WHERE restaurant_id=$2 AND settings->>'enabled'='true'
        AND jsonb_typeof(settings->'loyalty')='object'
      ON CONFLICT DO NOTHING RETURNING restaurant_id`,[email,input.id]);
    if (!result.rows.length) return json(res,409,{error:'Die Karte ist bereits aktiv oder derzeit nicht verfügbar.'});
  } else if (action === 'reward') {
    if (!uuid.test(input.id ?? '')) return json(res,400,{error:'Ungültige Stempelkarte.'});
    const code = await issueReward(db,email,input.id);
    return code ? json(res,200,{code}) : json(res,409,{error:'Für diese Prämie fehlen Stempel.'});
  } else return json(res,405,{error:'Methode nicht erlaubt.'});
  return json(res,200,{ok:true});
}
