import QRCode from 'qrcode';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {distanceKm} from './ai-planning-core.js';
import {createShopRegistrationLimiter} from './shop-registration-limiter.js';
import {isolatedPreview} from './preview-policy.js';
import {readJsonObject} from './http-body.js';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const postcodePattern = /^\d{5}$/;
const reservationLimiter = createShopRegistrationLimiter({limit:8,windowMs:600000,globalLimit:60});
let centers;

function nearbyPostcodes(postcode) {
  centers ??= JSON.parse(gunzipSync(readFileSync(new URL('./data/de-postcode-centers.json.gz',import.meta.url))));
  const distances = new Map([[postcode,0]]);
  if (!centers[postcode]) return distances;
  const [latitude,longitude] = centers[postcode];
  for (const [candidate,[lat,lon]] of Object.entries(centers)) {
    if (Math.abs(lat-latitude) > .05 || Math.abs(lon-longitude) > .085) continue;
    const kilometers = distanceKm({latitude,longitude},{latitude:lat,longitude:lon});
    if (kilometers <= 5) distances.set(candidate,kilometers);
  }
  return distances;
}

export async function migrateSaveTaste(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS save_taste_offers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      restaurant_id uuid NOT NULL REFERENCES restaurants(id),
      title text NOT NULL,
      details text NOT NULL,
      address text NOT NULL,
      postcode text NOT NULL,
      price_cents integer NOT NULL CHECK (price_cents > 0),
      remaining integer NOT NULL CHECK (remaining >= 0),
      pickup_start timestamptz NOT NULL,
      pickup_end timestamptz NOT NULL CHECK (pickup_end > pickup_start),
      paused boolean NOT NULL DEFAULT false
    );
    ALTER TABLE save_taste_offers ADD COLUMN IF NOT EXISTS retail_value_cents integer;
    ALTER TABLE save_taste_offers ADD COLUMN IF NOT EXISTS platform_fee_cents integer;
    CREATE INDEX IF NOT EXISTS save_taste_by_postcode ON save_taste_offers(postcode,pickup_end) WHERE NOT paused AND remaining > 0;
    CREATE TABLE IF NOT EXISTS save_taste_reservations (
      id uuid PRIMARY KEY,
      offer_id uuid NOT NULL REFERENCES save_taste_offers(id),
      code text NOT NULL UNIQUE,
      collected_at timestamptz
    );
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS simulated_authorized_at timestamptz;
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS simulated_captured_at timestamptz;
    CREATE INDEX IF NOT EXISTS save_taste_reservations_by_offer ON save_taste_reservations(offer_id);
  `);
}

const offerColumns = 'o.id,o.restaurant_id,r.name,o.title,o.details,o.address,o.postcode,o.price_cents,o.retail_value_cents,o.remaining,o.pickup_start,o.pickup_end';
const activeOffer = 'NOT o.paused AND o.remaining > 0 AND o.pickup_end > clock_timestamp()';

function offerInput(input) {
  const title = typeof input.title === 'string' && input.title.trim();
  const details = typeof input.details === 'string' && input.details.trim();
  const address = typeof input.address === 'string' && input.address.trim();
  const start = Date.parse(input.start);
  const end = Date.parse(input.end);
  if (!title || title.length > 100 || !details || details.length > 1000 || !address || address.length > 220 ||
      !postcodePattern.test(input.postcode ?? '') || !Number.isInteger(input.priceCents) || input.priceCents <= 10 ||
      input.priceCents > 100000 || !Number.isInteger(input.retailValueCents) ||
      input.retailValueCents <= input.priceCents || input.retailValueCents > 100000 || !Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 200 ||
      !Number.isFinite(start) || !Number.isFinite(end) || end <= start || start <= Date.now()) return null;
  return [title,details,address,input.postcode,input.priceCents,input.quantity,new Date(start),new Date(end),input.retailValueCents];
}

async function reservation(db, offerId, requestId) {
  return (await db.query(`SELECT ${offerColumns},b.code FROM save_taste_reservations b
    JOIN save_taste_offers o ON o.id=b.offer_id JOIN restaurants r ON r.id=o.restaurant_id
    WHERE b.id=$1 AND o.id=$2 AND b.simulated_authorized_at IS NOT NULL`,[requestId,offerId])).rows[0];
}

async function pickupConfirmation(entry) {
  const pickupQr = await QRCode.toDataURL(entry.code,{width:240,errorCorrectionLevel:'M'});
  return {...entry,pickupQr};
}

export async function handleSaveTaste(req,res,url,db,{owner,json}) {
  if (url.pathname === '/api/v1/save-taste') {
    if (req.method === 'GET') {
      const postcode = url.searchParams.get('postcode');
      if (!postcodePattern.test(postcode ?? '')) return json(res,400,{error:'invalid_postcode'});
      const distances = nearbyPostcodes(postcode);
      const {rows} = await db.query(`SELECT ${offerColumns} FROM save_taste_offers o JOIN restaurants r ON r.id=o.restaurant_id
        WHERE o.postcode=ANY($1::text[]) AND ${activeOffer} ORDER BY o.pickup_start,o.id`,[[...distances.keys()]]);
      const offers = rows.map(offer=>({...offer,distanceKm:Math.round(distances.get(offer.postcode)*10)/10}))
        .sort((a,b)=>a.distanceKm-b.distanceKm || a.pickup_start-b.pickup_start);
      return json(res,200,{offers});
    }
    if (req.method !== 'POST') return json(res,405,{error:'method'});
    if (!isolatedPreview()) return json(res,503,{error:'Online-Reservierung noch nicht verfügbar.'});
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(res,415,{error:'content_type'});
    const {offerId,requestId} = await readJsonObject(req,{maxBytes:2048});
    if (typeof offerId !== 'string' || typeof requestId !== 'string' || !uuid.test(offerId) || !uuid.test(requestId)) {
      return json(res,400,{error:'invalid_reservation'});
    }
    const existing = await reservation(db,offerId,requestId);
    if (existing) return json(res,200,{reservation:await pickupConfirmation(existing)});
    if (!reservationLimiter.admit(req.socket?.remoteAddress ?? 'unknown').allowed) {
      return json(res,429,{error:'reservation_limit'});
    }
    try {
      await db.query(`WITH available AS (
        UPDATE save_taste_offers o SET remaining=remaining-1
        WHERE id=$1 AND ${activeOffer} RETURNING o.id
      )
      INSERT INTO save_taste_reservations(id,offer_id,code,simulated_authorized_at)
      SELECT $2,id,$3,now() FROM available`,[offerId,requestId,randomBytes(6).toString('hex').toUpperCase()]);
    } catch (error) {
      // A repeated request rolls back its inventory change with the failed insert.
      if (error.code !== '23505') throw error;
    }
    const result = await reservation(db,offerId,requestId);
    return result ? json(res,200,{reservation:await pickupConfirmation(result)}) : json(res,409,{error:'unavailable'});
  }

  if (url.pathname !== '/api/v1/pos/save-taste') return false;
  const actor = await owner(req,res,db);
  if (!actor) return true;
  const restaurantId = url.searchParams.get('restaurantId');
  if (!uuid.test(restaurantId ?? '')) return json(res,400,{error:'Bitte einen Betrieb wählen.'});
  const restaurant = (await db.query('SELECT id FROM restaurants WHERE id=$1 AND company_id=$2',[restaurantId,actor.company_id])).rows[0];
  if (!restaurant) return json(res,404,{error:'Betrieb nicht gefunden.'});
  if (req.method === 'GET') {
    const {rows} = await db.query(`SELECT o.*,coalesce(
      jsonb_agg(jsonb_build_object('code',b.code,'collected',b.collected_at IS NOT NULL))
      FILTER (WHERE b.id IS NOT NULL),'[]') AS reservations
      FROM save_taste_offers o LEFT JOIN save_taste_reservations b ON b.offer_id=o.id
      WHERE o.restaurant_id=$1 AND o.pickup_end >= now()-interval '7 days'
      GROUP BY o.id ORDER BY o.pickup_end DESC`,[restaurantId]);
    return json(res,200,{offers:rows});
  }
  if (req.method !== 'POST') return json(res,405,{error:'Methode nicht erlaubt.'});
  const input = await readJsonObject(req,{maxBytes:8192});
  if (input.action === 'pause' && uuid.test(input.offerId ?? '')) {
    const result = await db.query('UPDATE save_taste_offers SET paused=true WHERE id=$1 AND restaurant_id=$2 RETURNING id',[input.offerId,restaurantId]);
    return result.rows.length ? json(res,200,{ok:true}) : json(res,404,{error:'Angebot nicht gefunden.'});
  }
  if (input.action === 'collect' && /^[A-F0-9]{12}$/.test(input.code ?? '')) {
    if (!isolatedPreview()) return json(res,503,{error:'Online-Abholbestätigung noch nicht verfügbar.'});
    const result = await db.query(`
      UPDATE save_taste_reservations b
      SET collected_at=coalesce(b.collected_at,now()),
          simulated_captured_at=coalesce(b.simulated_captured_at,now())
      FROM save_taste_offers o
      WHERE o.id=b.offer_id AND o.restaurant_id=$1 AND b.code=$2
        AND b.simulated_authorized_at IS NOT NULL
        AND (b.simulated_captured_at IS NOT NULL OR
          (clock_timestamp() >= o.pickup_start AND clock_timestamp() < o.pickup_end))
      RETURNING b.id`,[restaurantId,input.code]);
    return result.rows.length ? json(res,200,{ok:true,simulated:true}) :
      json(res,409,{error:'Abholcode ungültig oder außerhalb des Abholfensters.'});
  }
  const offer = input.action === 'publish' && offerInput(input);
  if (!offer) return json(res,400,{error:'Bitte Warenwert, Abholpreis und zukünftiges Abholfenster prüfen. Der Warenwert muss über dem Abholpreis liegen.'});
  await db.query(`INSERT INTO save_taste_offers(restaurant_id,title,details,address,postcode,price_cents,remaining,pickup_start,pickup_end,retail_value_cents,platform_fee_cents)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,10)`,[restaurantId,...offer]);
  return json(res,201,{ok:true});
}
