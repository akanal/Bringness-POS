import {migrateDeliveryMerchantLegal} from './delivery-merchant-legal.js';
import {storefrontCustomer} from './storefront-customer.js';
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
  await migrateDeliveryMerchantLegal(db);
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
    ALTER TABLE save_taste_offers ADD COLUMN IF NOT EXISTS sales_end timestamptz;
    ALTER TABLE save_taste_offers ADD COLUMN IF NOT EXISTS daily_quantity integer CHECK (daily_quantity BETWEEN 1 AND 200);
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
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS test_connection_id uuid;
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'test' CHECK (payment_mode IN ('test','live'));
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS capture_requested_at timestamptz;
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS test_payment_id text;
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS test_checkout_url text;
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS test_hold_expires_at timestamptz;
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS test_authorized_until timestamptz;
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS test_released_at timestamptz;
    ALTER TABLE save_taste_reservations ADD COLUMN IF NOT EXISTS test_captured_at timestamptz;
    CREATE INDEX IF NOT EXISTS save_taste_reservations_by_offer ON save_taste_reservations(offer_id);
  `);
}

const offerColumns = 'o.id,o.restaurant_id,r.name,o.title,o.details,o.address,o.postcode,o.price_cents,o.retail_value_cents,o.remaining,o.pickup_start,o.pickup_end,o.sales_end';
const activeOffer = `NOT o.paused AND o.remaining > 0 AND coalesce(o.sales_end,o.pickup_end) > clock_timestamp() AND EXISTS(SELECT 1 FROM delivery_merchant_legal legal JOIN restaurants approved_restaurant ON approved_restaurant.id=legal.restaurant_id AND approved_restaurant.company_id=legal.company_id WHERE legal.restaurant_id=o.restaurant_id AND legal.state='approved')`;

const berlinDay = new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short'});

function offerInput(input) {
  const title = typeof input.title === 'string' && input.title.trim();
  const details = typeof input.details === 'string' && input.details.trim();
  const address = typeof input.address === 'string' && input.address.trim();
  const salesEnd = Date.parse(input.salesEnd);
  const start = Date.parse(input.start);
  const end = Date.parse(input.end);
  if (!title || title.length > 100 || !details || details.length > 1000 || !address || address.length > 220 ||
      !postcodePattern.test(input.postcode ?? '') || !Number.isInteger(input.priceCents) || input.priceCents <= 10 ||
      input.priceCents > 100000 || !Number.isInteger(input.retailValueCents) ||
      input.retailValueCents <= input.priceCents || input.retailValueCents > 100000 || !Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 200 ||
      !Number.isFinite(start) || !Number.isFinite(end) || end <= start || start <= Date.now() ||
      !Number.isFinite(salesEnd) || salesEnd <= Date.now() || salesEnd > end) return null;
  if (berlinDay.format(salesEnd) !== berlinDay.format(start) || berlinDay.format(end) !== berlinDay.format(start)) return null;
  return [title,details,address,input.postcode,input.priceCents,input.quantity,new Date(start),new Date(end),input.retailValueCents,new Date(salesEnd),Math.max(1,Math.round(input.priceCents*10/390))];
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

function paymentOrder(row) {
  return {id:row.reservation_id,offerId:row.id,restaurantId:row.restaurant_id,postcode:row.postcode,
    mode:row.payment_mode,sellerCompanyId:row.company_id,connectionId:row.test_connection_id,priceCents:row.price_cents,feeCents:row.platform_fee_cents};
}

async function releaseUnconfirmedTestHolds(db) {
  await db.query(`WITH expired AS (
    UPDATE save_taste_reservations SET test_released_at=now()
    WHERE test_hold_expires_at<=clock_timestamp() AND test_authorized_until IS NULL AND test_released_at IS NULL
    RETURNING offer_id
  ), counts AS (SELECT offer_id,count(*)::int AS quantity FROM expired GROUP BY offer_id)
  UPDATE save_taste_offers o SET remaining=o.remaining+counts.quantity FROM counts WHERE o.id=counts.offer_id`);
}

async function handleTestReservation(db,res,json,payments,offerId,requestId,statusOnly,expectedMode) {
  await releaseUnconfirmedTestHolds(db);
  const load = async () => (await db.query(`SELECT ${offerColumns},o.platform_fee_cents,r.company_id,b.id AS reservation_id,b.code,
      b.payment_mode,b.test_connection_id,b.test_payment_id,b.test_checkout_url,b.test_authorized_until,b.test_released_at
    FROM save_taste_reservations b JOIN save_taste_offers o ON o.id=b.offer_id
    JOIN restaurants r ON r.id=o.restaurant_id WHERE b.id=$1 AND o.id=$2 AND b.test_connection_id IS NOT NULL`,
    [requestId,offerId])).rows[0];
  let row = await load();
  if (!row && !statusOnly) {
    const offer = (await db.query(`SELECT o.restaurant_id,r.company_id FROM save_taste_offers o
      JOIN restaurants r ON r.id=o.restaurant_id WHERE o.id=$1 AND o.platform_fee_cents BETWEEN 1 AND o.price_cents-1 AND ${activeOffer}`,[offerId])).rows[0];
    if (!offer) return json(res,409,{error:'unavailable'});
    const mode = payments.modeForRestaurant?.(offer.restaurant_id) ?? 'test';
    if ((expectedMode ?? 'test') !== mode) return json(res,409,{error:'payment_mode_changed'});
    const merchant = await payments.loadConnection(offer.company_id);
    if (merchant?.status !== 'verified' || merchant?.mode !== 'test') {
      return json(res,503,{error:'Für diesen Betrieb fehlt die Mollie-Verbindung.'});
    }
    try {
      await db.query(`WITH available AS (
        UPDATE save_taste_offers o SET remaining=remaining-1
        WHERE id=$1 AND ${activeOffer} RETURNING o.id
      )
      INSERT INTO save_taste_reservations(id,offer_id,code,test_connection_id,payment_mode,test_hold_expires_at)
      SELECT $2,id,$3,$4,$5,least(clock_timestamp()+interval '15 minutes',o.pickup_end)
      FROM available JOIN save_taste_offers o USING(id)`,[offerId,requestId,randomBytes(6).toString('hex').toUpperCase(),merchant.connectionId,mode]);
    } catch (error) {
      if (error.code !== '23505') throw error;
    }
    row = await load();
  }
  if (!row || row.test_released_at) return json(res,409,{error:'unavailable'});
  if (!statusOnly && (expectedMode ?? 'test') !== row.payment_mode) return json(res,409,{error:'payment_mode_changed'});
  const order = paymentOrder(row);
  if (!row.test_payment_id) {
    if (statusOnly) return json(res,202,{pending:true});
    const payment = await payments.authorize(order);
    const saved = await db.query(`UPDATE save_taste_reservations SET
      test_payment_id=coalesce(test_payment_id,$2),test_checkout_url=coalesce(test_checkout_url,$3)
      WHERE id=$1 AND test_released_at IS NULL AND (test_payment_id IS NULL OR test_payment_id=$2)
      RETURNING test_checkout_url`,[requestId,payment.paymentId,payment.checkoutUrl]);
    if (!saved.rows.length) return json(res,409,{error:'unavailable'});
    return json(res,200,{checkoutUrl:saved.rows[0].test_checkout_url});
  }
  if (!statusOnly && !row.test_authorized_until) return json(res,200,{checkoutUrl:row.test_checkout_url});
  const proof = await payments.status(order,row.test_payment_id);
  if (['failed','expired','canceled'].includes(proof.status)) {
    await db.query('UPDATE save_taste_reservations SET test_hold_expires_at=now() WHERE id=$1 AND test_authorized_until IS NULL',[requestId]);
    await releaseUnconfirmedTestHolds(db);
    return json(res,409,{error:'unavailable'});
  }
  if (proof.authorizedUntil && Date.parse(proof.authorizedUntil) >= Date.parse(row.pickup_end)) {
    const saved = await db.query(`UPDATE save_taste_reservations SET test_authorized_until=$2
      WHERE id=$1 AND test_released_at IS NULL RETURNING id`,[requestId,proof.authorizedUntil]);
    if (!saved.rows.length) return json(res,409,{error:'unavailable'});
  } else if (!(proof.status === 'paid' && row.test_authorized_until)) {
    return json(res,202,{pending:true});
  }
  const {company_id,reservation_id,test_connection_id,test_payment_id,test_checkout_url,
    test_authorized_until,test_released_at,platform_fee_cents,payment_mode,...publicRow} = row;
  return json(res,200,{reservation:await pickupConfirmation({...publicRow,paymentMode:payment_mode,testPayment:payment_mode === 'test'})});
}

export async function handleSaveTaste(req,res,url,db,{owner,json,payments}) {
  if (url.pathname === '/api/v1/save-taste') {
    if (req.method === 'GET') {
      const postcode = url.searchParams.get('postcode');
      const browse = url.searchParams.get('browse') === '1';
      if ((!browse && !postcodePattern.test(postcode ?? '')) || (postcode && !postcodePattern.test(postcode))) return json(res,400,{error:'invalid_postcode'});
      if (payments) await releaseUnconfirmedTestHolds(db);
      const distances = postcodePattern.test(postcode ?? '') ? nearbyPostcodes(postcode) : new Map();
      const {rows} = await db.query(`SELECT ${offerColumns} FROM save_taste_offers o JOIN restaurants r ON r.id=o.restaurant_id
        WHERE ($2 OR o.postcode=ANY($1::text[])) AND ${activeOffer} ORDER BY o.pickup_start,o.id`,[[...distances.keys()],browse]);
      const offers = rows.map(offer=>({...offer,paymentMode:payments ? payments.modeForRestaurant?.(offer.restaurant_id) ?? 'test' : undefined,distanceKm:distances.has(offer.postcode)?Math.round(distances.get(offer.postcode)*10)/10:null}))
        .sort((a,b)=>a.distanceKm-b.distanceKm || a.pickup_start-b.pickup_start);
      return json(res,200,{offers});
    }
    if (req.method !== 'POST') return json(res,405,{error:'method'});
    if (!await storefrontCustomer(db,req)) return json(res,401,{error:'Bitte als Kunde anmelden, um zu bestellen.'});
    if (!isolatedPreview() && !payments) return json(res,503,{error:'Online-Reservierung noch nicht verfügbar.'});
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(res,415,{error:'content_type'});
    const {offerId,requestId,action,paymentMode} = await readJsonObject(req,{maxBytes:2048});
    if (typeof offerId !== 'string' || typeof requestId !== 'string' || !uuid.test(offerId) || !uuid.test(requestId)) {
      return json(res,400,{error:'invalid_reservation'});
    }
    if (payments) {
      if (action !== 'status' && !reservationLimiter.admit(req.socket?.remoteAddress ?? 'unknown').allowed) {
        return json(res,429,{error:'reservation_limit'});
      }
      try {
        return await handleTestReservation(db,res,json,payments,offerId,requestId,action === 'status',paymentMode);
      } catch {
        return json(res,502,{error:'Der Mollie-Zahlungsstatus konnte nicht bestätigt werden.'});
      }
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
      FILTER (WHERE b.id IS NOT NULL AND b.test_released_at IS NULL AND (b.test_connection_id IS NULL OR b.test_authorized_until IS NOT NULL)),'[]') AS reservations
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
    if (payments) {
      const row = (await db.query(`SELECT ${offerColumns},o.platform_fee_cents,r.company_id,b.id AS reservation_id,
          b.payment_mode,b.test_connection_id,b.test_payment_id,b.test_captured_at FROM save_taste_reservations b
        JOIN save_taste_offers o ON o.id=b.offer_id JOIN restaurants r ON r.id=o.restaurant_id
        WHERE o.restaurant_id=$1 AND b.code=$2 AND b.test_released_at IS NULL AND
          (b.test_captured_at IS NOT NULL OR b.capture_requested_at IS NOT NULL OR (b.test_authorized_until>clock_timestamp() AND
           clock_timestamp()>=o.pickup_start AND clock_timestamp()<o.pickup_end))`,[restaurantId,input.code])).rows[0];
      if (!row) return json(res,409,{error:'Abholcode ungültig oder außerhalb des Abholfensters.'});
      if (row.test_captured_at) return json(res,200,{ok:true,paymentMode:row.payment_mode,testPayment:row.payment_mode === 'test'});
      const claim = await db.query(`UPDATE save_taste_reservations b
        SET capture_requested_at=coalesce(b.capture_requested_at,clock_timestamp())
        FROM save_taste_offers o WHERE b.offer_id=o.id AND b.id=$1 AND b.test_released_at IS NULL
          AND (b.capture_requested_at IS NOT NULL OR (b.test_authorized_until>clock_timestamp() AND
            clock_timestamp()>=o.pickup_start AND clock_timestamp()<o.pickup_end)) RETURNING b.id`,[row.reservation_id]);
      if (!claim.rows.length) return json(res,409,{error:'Abholcode ungültig oder außerhalb des Abholfensters.'});
      try {
        await payments.capture({...paymentOrder(row),pickupEnd:row.pickup_end},row.test_payment_id);
      } catch {
        return json(res,502,{error:'Abbuchung noch nicht bestätigt. Bitte Status erneut prüfen.'});
      }
      await db.query(`UPDATE save_taste_reservations SET collected_at=coalesce(collected_at,now()),
        test_captured_at=coalesce(test_captured_at,now()) WHERE id=$1`,[row.reservation_id]);
      return json(res,200,{ok:true,paymentMode:row.payment_mode,testPayment:row.payment_mode === 'test'});
    }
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
  if (!offer) return json(res,400,{error:'Bitte Warenwert, Abholpreis, Tagesmenge, Bestellschluss und Abholzeit prüfen. Bestellschluss und Abholung müssen am selben Tag liegen. Der Warenwert muss über dem Abholpreis liegen.'});
  await db.query(`INSERT INTO save_taste_offers(restaurant_id,title,details,address,postcode,price_cents,remaining,pickup_start,pickup_end,retail_value_cents,platform_fee_cents,sales_end,daily_quantity)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$12,$11,$7)`,[restaurantId,...offer]);
  return json(res,201,{ok:true});
}
