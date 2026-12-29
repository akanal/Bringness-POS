import {confirmedPayment} from './confirmed-delivery.js';
import { driverSession } from "./driver-access.js";

// Echte Daten für die Fahrer-Ansichten Verlauf und Standort.
// Der Verlauf kommt aus den zugestellten Zuweisungen in der Datenbank
// (kein localStorage), der Standort wird serverseitig je Fahrer gespeichert.

export function parseDriverLocation(body) {
  const latitude = Number(body?.latitude);
  const longitude = Number(body?.longitude);
  const accuracy = body?.accuracy == null ? null : Number(body.accuracy);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  if (accuracy != null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000)) return null;
  return { latitude, longitude, accuracy };
}

async function ensureDriverLocations(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS driver_locations (
    driver_id text PRIMARY KEY REFERENCES driver_accounts(id) ON DELETE CASCADE,
    restaurant_id text NOT NULL,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    accuracy double precision,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
}

export async function driverHistory(db, token, limit = 50) {
  const driver = await driverSession(db, token);
  if(!driver)throw Object.assign(Error('Bitte anmelden'),{status:401});
  const capped = Math.min(100, Math.max(1, Number(limit) || 50));
  const result = await db.query(
    `SELECT a.order_id AS id,o.pickup_number AS number,a.state,a.updated_at AS delivered_at,
       coalesce(${confirmedPayment()},false) AS paid,
       o.source='shop_pickup_test' AND o.status='test_paid' AS test,
       CASE WHEN i.id IS NOT NULL THEN jsonb_build_array(i.quote#>>'{address,recipient}',i.quote#>>'{address,street}',i.quote->>'postcode',i.quote#>>'{address,city}') END AS destination
     FROM driver_assignments a JOIN orders o ON o.id=a.order_id
     JOIN restaurants r ON r.id=o.restaurant_id
     LEFT JOIN delivery_checkout_intents i ON i.pos_order_id=o.id AND i.restaurant_id=r.id AND i.company_id=r.company_id AND i.quote->>'mode'='delivery'
     WHERE a.driver_id=$1 AND o.restaurant_id=$2 AND a.state='delivered'
     ORDER BY a.updated_at DESC LIMIT $3`,
    [driver.id,driver.restaurant_id,capped],
  );
  return result.rows;
}

export async function saveDriverLocation(db, token, body) {
  const location = parseDriverLocation(body);
  if (!location) {
    const error = new Error("Ungültiger Standort.");
    error.status = 400;
    throw error;
  }
  const driver = await driverSession(db, token);
  await ensureDriverLocations(db);
  const result = await db.query(
    `INSERT INTO driver_locations (driver_id, restaurant_id, latitude, longitude, accuracy, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (driver_id) DO UPDATE SET
       restaurant_id = EXCLUDED.restaurant_id,
       latitude = EXCLUDED.latitude,
       longitude = EXCLUDED.longitude,
       accuracy = EXCLUDED.accuracy,
       updated_at = now()
     RETURNING latitude, longitude, accuracy, updated_at`,
    [driver.id, driver.restaurant_id, location.latitude, location.longitude, location.accuracy],
  );
  return result.rows[0];
}

export async function driverLocation(db, token) {
  const driver = await driverSession(db, token);
  await ensureDriverLocations(db);
  const result = await db.query(
    `SELECT latitude, longitude, accuracy, updated_at FROM driver_locations
     WHERE driver_id = $1 AND restaurant_id = $2`,
    [driver.id, driver.restaurant_id],
  );
  return result.rows[0] || null;
}

export async function driverSchedules(db, token) {
  const driver = await driverSession(db, token);
  if (!driver) {
    const error = new Error("Bitte anmelden");
    error.status = 401;
    throw error;
  }
  const result = await db.query(
    `SELECT s.id,s.starts_at,s.ends_at,
            coalesce(s.coverage_state,'planned') AS coverage_state,
            CASE WHEN s.ends_at <= now() THEN 'past' ELSE 'upcoming' END AS status
     FROM waiter_schedules s
     JOIN employees e ON e.id=s.employee_id
      AND e.restaurant_id=$1 AND e.active=true AND lower(e.role)=lower('waiter')
     JOIN users u ON u.id=e.user_id
      AND u.company_id=(SELECT r.company_id FROM restaurants r WHERE r.id=$1)
      AND u.status='active' AND lower(u.email)=lower($3)
     JOIN driver_accounts d ON d.id=$2 AND d.restaurant_id=s.restaurant_id
      AND d.active=true AND lower(d.email)=lower(u.email)
     WHERE s.restaurant_id=$1
       AND s.starts_at >= ((now() AT TIME ZONE 'Europe/Berlin')::date::timestamp AT TIME ZONE 'Europe/Berlin')
       AND s.starts_at < now()+interval '90 days'
       AND coalesce(s.coverage_state,'planned')<> 'open'
     ORDER BY s.starts_at,s.id LIMIT 100`,
    [driver.restaurant_id, driver.id, driver.email],
  );
  return {shifts: result.rows};
}
