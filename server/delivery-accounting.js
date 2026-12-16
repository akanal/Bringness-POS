import {createHash} from 'node:crypto';

export const deliveryAccountingPath = '/api/v1/pos/delivery-accounting';
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (message,status) => { throw Object.assign(Error(message),{status}); };
const cents = value => {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw Error('Accounting amount out of range');
  return n;
};

async function authorize(db,req,restaurantId) {
  const token = /^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) fail('Bitte anmelden.',401);
  const user = (await db.query(`SELECT u.id,u.company_id,u.role,s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active'
    AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u`,[hash(token)])).rows[0];
  if (!user) fail('Bitte erneut anmelden.',401);
  if (!['owner','admin'].includes(user.role)) fail('Nur für die Betriebsverwaltung.',403);
  const unlock = req.headers['x-personnel-unlock'];
  if (typeof unlock !== 'string' || unlock.length>512 || !(await db.query(`SELECT token_hash FROM personnel_unlocks
    WHERE token_hash=$1 AND session_hash=$2 AND user_id=$3 AND expires_at>clock_timestamp() FOR SHARE`,
    [hash(unlock),user.token_hash,user.id])).rows.length) fail('Verwaltungs-PIN erforderlich.',403);
  const restaurant = (await db.query('SELECT id,name FROM restaurants WHERE id=$1 AND company_id=$2 FOR SHARE',[restaurantId,user.company_id])).rows[0];
  if (!restaurant) fail('Betrieb nicht gefunden.',404);
  return restaurant;
}

// Read-only internal net commission statement, never a tax invoice or payment command.
export function createDeliveryAccounting(pool) {
  return async (req,res) => {
    const url = new URL(req.url,'http://local');
    if (url.pathname !== deliveryAccountingPath) return false;
    const send = (status,data) => {
      res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
      res.end(JSON.stringify(data)); return true;
    };
    let db;
    try {
      if (req.method !== 'GET') return send(405,{error:'Nur lesender Zugriff erlaubt.'});
      const restaurantId = url.searchParams.get('restaurantId'),period = url.searchParams.get('period');
      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(restaurantId || '') ||
          !/^\d{4}-(0[1-9]|1[0-2])$/.test(period || '')) return send(400,{error:'Betrieb und Monat auswählen.'});
      db = await pool.connect();
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      const restaurant = await authorize(db,req,restaurantId);
      const filter = `restaurant_id=$1 AND to_char(paid_at AT TIME ZONE 'Europe/Berlin','YYYY-MM')=$2`;
      const summary = (await db.query(`SELECT count(*)::int AS orders,
        coalesce(sum(target_net_cents) FILTER(WHERE method='cash'),0)::text AS cash,
        coalesce(sum(target_net_cents) FILTER(WHERE method='online'),0)::text AS online,
        coalesce(sum(collected_net_cents) FILTER(WHERE method='online'),0)::text AS collected
        FROM delivery_commission_orders WHERE ${filter}`,[restaurantId,period])).rows[0];
      const rows = (await db.query(`SELECT order_id,method,status,paid_at,snapshot->>'rateBps' AS rate_bps,
        target_net_cents::text,collected_net_cents::text FROM delivery_commission_orders WHERE ${filter}
        ORDER BY paid_at DESC,order_id LIMIT 101`,[restaurantId,period])).rows;
      const movements = (await db.query(`SELECT order_id,method,amount_net_cents::text,payment_month,booking_month,statement_id
        FROM delivery_commission_entries WHERE restaurant_id=$1 AND booking_month=$2 ORDER BY id DESC LIMIT 101`,[restaurantId,period])).rows;
      const statement = (await db.query('SELECT document FROM delivery_commission_statements WHERE restaurant_id=$1 AND period=$2',[restaurantId,period])).rows[0]?.document || null;
      await authorize(db,req,restaurantId);
      await db.query('COMMIT');
      return send(200,{restaurant,period,currency:'EUR',activeRateBps:0,collectionEnabled:false,
        summary:{orders:summary.orders,cashNetCents:cents(summary.cash),onlineNetCents:cents(summary.online),collectedNetCents:cents(summary.collected)},
        orders:rows.slice(0,100).map(row=>({...row,target_net_cents:cents(row.target_net_cents),collected_net_cents:cents(row.collected_net_cents)})),
        movements:movements.slice(0,100).map(row=>({...row,amount_net_cents:cents(row.amount_net_cents)})),
        moreOrders:rows.length>100,moreMovements:movements.length>100,statement});
    } catch (error) {
      if (db) await db.query('ROLLBACK').catch(()=>{});
      return send(error.status || 503,{error:error.status ? error.message : 'Abrechnung momentan nicht verfügbar.'});
    } finally { db?.release(); }
  };
}
