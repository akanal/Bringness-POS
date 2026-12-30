import {confirmedPayment} from './confirmed-delivery.js';
import { driverSession } from "./driver-access.js";
import {monthWindow,personnelReport} from "./personnel-report.js";

// Echte Daten für die Fahrer-Ansichten Verlauf und Standort.
// Der Verlauf kommt aus den zugestellten Zuweisungen in der Datenbank
// (kein localStorage), der Standort wird serverseitig je Fahrer gespeichert.

export function parseDriverLocation(body) {
  if(body?.latitude==null||body?.longitude==null||body.latitude===''||body.longitude==='')return null;
  const latitude = Number(body?.latitude);
  const longitude = Number(body?.longitude);
  const accuracy = body?.accuracy == null ? null : Number(body.accuracy);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  if (accuracy != null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000)) return null;
  return { latitude, longitude, accuracy };
}

export async function ensureDriverLocations(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS driver_locations (
    driver_id uuid PRIMARY KEY REFERENCES driver_accounts(id) ON DELETE CASCADE,
    restaurant_id uuid NOT NULL,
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
    `SELECT a.order_id AS id,o.pickup_number AS number,a.state,a.updated_at AS delivered_at,a.contact_outcome,a.contact_tone,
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
  if(!driver)throw Object.assign(Error('Bitte anmelden'),{status:401});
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
  if(!driver)throw Object.assign(Error('Bitte anmelden'),{status:401});
  await ensureDriverLocations(db);
  const result = await db.query(
    `SELECT latitude, longitude, accuracy, updated_at FROM driver_locations
     WHERE driver_id = $1 AND restaurant_id = $2`,
    [driver.id, driver.restaurant_id],
  );
  return result.rows[0] || null;
}

// Drivers have separate accounts. Expose existing personnel records only when
// the already-used same-company, same-location, active employee/email binding
// resolves to exactly one person; never treat a driver session as a waiter session.
export async function driverSchedules(db, token, month) {
  const driver = await driverSession(db, token);
  if (!driver) throw Object.assign(new Error("Bitte anmelden"), {status:401});
  const reportMonth=month||new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit'}).format(new Date());
  const window=monthWindow(reportMonth);
  const people=driver.employee_id?(await db.query(
    `SELECT e.id,e.display_name FROM employees e WHERE e.id=$1 AND e.restaurant_id=$2 AND e.active=true FOR SHARE OF e`,[driver.employee_id,driver.restaurant_id])).rows:(await db.query(
    `SELECT e.id,e.display_name FROM employees e
     JOIN users u ON u.id=e.user_id AND u.status='active'
     JOIN restaurants r ON r.id=e.restaurant_id AND r.company_id=u.company_id
     JOIN driver_accounts d ON d.id=$2 AND d.restaurant_id=r.id AND d.active=true AND lower(d.email)=lower(u.email)
     WHERE r.id=$1 AND e.active=true AND lower(e.role)=lower('waiter') AND lower(u.email)=lower($3)
     AND NOT EXISTS(SELECT 1 FROM driver_accounts linked WHERE linked.employee_id=e.id AND linked.id<>d.id)
     ORDER BY e.id LIMIT 2 FOR SHARE OF e,u,d`,
    [driver.restaurant_id,driver.id,driver.email])).rows;
  if(people.length!==1)return {shifts:[],attendance:null,personnelLinked:false,month:reportMonth};
  const employee=people[0];
  const result = await db.query(
    `SELECT s.id,s.starts_at,s.ends_at,
            coalesce(s.coverage_state,'planned') AS coverage_state,
            CASE WHEN s.ends_at <= now() THEN 'past' ELSE 'upcoming' END AS status
     FROM waiter_schedules s
     WHERE s.restaurant_id=$1 AND s.employee_id=$2
       AND s.ends_at > ((now() AT TIME ZONE 'Europe/Berlin')::date::timestamp AT TIME ZONE 'Europe/Berlin')
       AND s.starts_at < now()+interval '90 days'
       AND coalesce(s.coverage_state,'planned')<> 'open'
     ORDER BY s.starts_at,s.id LIMIT 100`,
    [driver.restaurant_id,employee.id],
  );
  const entries=(await db.query(
    'SELECT id,employee_id,action,recorded_at,effective_at,correction_reason FROM personnel_time_entries WHERE restaurant_id=$1 AND employee_id=$2 AND effective_at<$3 ORDER BY recorded_at,id',
    [driver.restaurant_id,employee.id,new Date(window.to).toISOString()])).rows;
  return {shifts:result.rows,attendance:personnelReport(entries,[employee],reportMonth),personnelLinked:true,month:reportMonth};
}
