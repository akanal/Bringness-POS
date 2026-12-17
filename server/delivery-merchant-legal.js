import {createHash} from 'node:crypto';
import {readJsonObject} from './http-body.js';

const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const failure = (status,message) => Object.assign(Error(message),{status});
export const deliveryLegalFields = ['legalName','legalForm','representative','street','postcode','city','country','email','phone','register','registerNumber','vatId','authority'];
export function validateDeliveryLegal(input) {
  if (!input || Object.keys(input).some(key => !deliveryLegalFields.includes(key))) throw failure(400,'Bitte die Firmendaten prüfen.');
  const details = {};
  for (const key of deliveryLegalFields) {
    const value = input[key] ?? '';
    if (typeof value !== 'string' || value.length > 200 || /[\p{Cc}\p{Cf}]/u.test(value)) throw failure(400,'Bitte die Firmendaten prüfen.');
    details[key] = value.trim();
  }
  if (['legalName','legalForm','street','postcode','city','country','email','phone'].some(key => !details[key]) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email) ||
      (details.country.toUpperCase() === 'DE' && !/^\d{5}$/.test(details.postcode)) ||
      Boolean(details.register) !== Boolean(details.registerNumber)) throw failure(400,'Name, Rechtsform, vollständige Anschrift und Kontakt fehlen oder sind ungültig.');
  return details;
}

export async function migrateDeliveryMerchantLegal(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS delivery_merchant_legal (
    restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
    company_id uuid NOT NULL, details jsonb NOT NULL,
    state text NOT NULL CHECK(state IN ('pending','approved','rejected')),
    revision integer NOT NULL CHECK(revision>0), updated_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
  await db.query(`CREATE TABLE IF NOT EXISTS delivery_merchant_legal_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    restaurant_id uuid NOT NULL, actor_user_id uuid NOT NULL,
    revision integer NOT NULL, state text NOT NULL, note text NOT NULL,
    details jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
}

// Approval is tied to both the restaurant and its current owning company.
export async function requireDeliveryMerchantApproval(db,restaurantId) {
  const row = (await db.query(`SELECT legal.restaurant_id FROM delivery_merchant_legal legal
    JOIN restaurants r ON r.id=legal.restaurant_id AND r.company_id=legal.company_id
    WHERE r.id=$1 AND legal.state='approved' FOR SHARE OF r,legal`,[restaurantId])).rows[0];
  if (!row) throw failure(409,'Der Shop ist noch nicht durch Bringness freigegeben.');
}

export async function handleDeliveryMerchantLegal(req,res,url,pool,{json}) {
  const publicView = url.pathname === '/api/v1/delivery-legal';
  const admin = url.pathname === '/api/v1/platform/control/delivery-legal';
  if (!publicView && !admin && url.pathname !== '/api/v1/pos/delivery/legal') return false;
  if (!['GET',...(publicView ? [] : ['PUT'])].includes(req.method)) return json(res,405,{error:'Methode nicht erlaubt.'});
  const restaurantId = url.searchParams.get('restaurantId');
  if ((!admin || req.method === 'PUT' || restaurantId) && !uuid(restaurantId)) return json(res,400,{error:'Betrieb fehlt.'});
  if (publicView) {
    const row = (await pool.query(`SELECT r.name,legal.details FROM delivery_merchant_legal legal
      JOIN restaurants r ON r.id=legal.restaurant_id AND r.company_id=legal.company_id
      JOIN pos_delivery_catalog catalog ON catalog.restaurant_id=r.id
      WHERE r.id=$1 AND legal.state='approved' AND catalog.settings->>'enabled'='true'`,[restaurantId])).rows[0];
    return row ? json(res,200,row) : json(res,404,{error:'Impressum derzeit nicht öffentlich verfügbar.'});
  }
  const token = /^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization ?? '')?.[1];
  if (!token) return json(res,401,{error:'Bitte anmelden.'});
  if (req.method === 'PUT' && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) return json(res,415,{error:'Ungültiges Anfrageformat.'});
  const input = req.method === 'PUT' ? await readJsonObject(req,{maxBytes:12000}) : null;
  const db = await pool.connect();
  let committed = false;
  try {
    await db.query('BEGIN');
    const actor = (await db.query(`SELECT u.id,u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id
      ${admin ? 'JOIN platform_admins a ON a.user_id=u.id AND a.active' : ''}
      WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active'
        AND NOT coalesce(u.must_change_password,false) ${admin ? '' : "AND u.role IN ('owner','admin')"}
      FOR SHARE OF s,u${admin ? ',a' : ''}`,[createHash('sha256').update(token).digest('hex')])).rows[0];
    if (!actor) throw failure(403,'Keine Berechtigung.');
    if (admin && !restaurantId) {
      const {rows} = await db.query(`SELECT r.id,r.name,legal.state,legal.revision,legal.details,legal.updated_at
        FROM delivery_merchant_legal legal JOIN restaurants r ON r.id=legal.restaurant_id AND r.company_id=legal.company_id
        ORDER BY (legal.state='pending') DESC,legal.updated_at DESC,r.id LIMIT 200`);
      await db.query('COMMIT'); committed = true;
      return json(res,200,{shops:rows,limit:200});
    }
    const restaurant = (await db.query(`SELECT id,company_id FROM restaurants WHERE id=$1
      ${admin ? '' : 'AND company_id=$2'} FOR UPDATE`,admin ? [restaurantId] : [restaurantId,actor.company_id])).rows[0];
    if (!restaurant) throw failure(404,'Betrieb nicht gefunden.');
    const row = (await db.query('SELECT * FROM delivery_merchant_legal WHERE restaurant_id=$1 FOR UPDATE',[restaurantId])).rows[0];
    const current = row?.company_id === restaurant.company_id ? row : null;
    let result = {state:current?.state ?? 'missing',revision:row?.revision ?? 0,details:current?.details ?? {}};
    if (input) {
      if (!Number.isSafeInteger(input.revision) || input.revision !== (row?.revision ?? 0)) throw failure(409,'Daten wurden geändert. Bitte neu laden und prüfen.');
      let details, state, note;
      if (admin) {
        if (Object.keys(input).some(key => !['revision','state','note','identityChecked','detailsChecked'].includes(key)) ||
            !current || !['approved','rejected'].includes(input.state) || typeof input.note !== 'string' ||
            !input.note.trim() || input.note.length > 1000 || /[\p{Cc}\p{Cf}]/u.test(input.note)) throw failure(400,'Prüfergebnis und Prüfvermerk erforderlich.');
        if (input.state === 'approved' && (input.identityChecked !== true || input.detailsChecked !== true)) throw failure(400,'Identität und Firmendaten müssen ausdrücklich geprüft werden.');
        details = validateDeliveryLegal(current.details); state = input.state; note = input.note.trim();
      } else {
        if (Object.keys(input).some(key => !['revision','details','confirmed'].includes(key)) || input.confirmed !== true) throw failure(400,'Öffentliche Firmendaten ausdrücklich bestätigen.');
        details = validateDeliveryLegal(input.details); state = 'pending'; note = 'Firmendaten zur Prüfung eingereicht.';
        // An identical resubmission preserves approval; every actual edit needs review.
        if (current && deliveryLegalFields.every(key => details[key] === current.details[key])) {
          await db.query('COMMIT'); committed = true; return json(res,200,result);
        }
      }
      const revision = (row?.revision ?? 0) + 1;
      await db.query(`INSERT INTO delivery_merchant_legal(restaurant_id,company_id,details,state,revision)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(restaurant_id) DO UPDATE SET company_id=excluded.company_id,
        details=excluded.details,state=excluded.state,revision=excluded.revision,updated_at=clock_timestamp()`,
      [restaurantId,restaurant.company_id,details,state,revision]);
      await db.query(`INSERT INTO delivery_merchant_legal_audit(restaurant_id,actor_user_id,revision,state,note,details)
        VALUES($1,$2,$3,$4,$5,$6)`,[restaurantId,actor.id,revision,state,note,details]);
      result = {state,revision,details};
    }
    await db.query('COMMIT'); committed = true;
    return json(res,200,result);
  } catch (error) {
    if (!error.status) throw error;
    return json(res,error.status,{error:error.message});
  } finally {
    try { if (!committed) await db.query('ROLLBACK'); } finally { db.release(); }
  }
}
