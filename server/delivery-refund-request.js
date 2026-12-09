import {readDeliveryRefundLimit} from './delivery-refund-limit.js';
import {shopActor} from './shop-account.js';

export async function migrateDeliveryRefundRequests(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS pos_delivery_refund_requests (
    id uuid PRIMARY KEY,
    order_id uuid NOT NULL UNIQUE REFERENCES orders(id),
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    requested_at timestamptz NOT NULL DEFAULT clock_timestamp()
  )`);
  await db.query(`ALTER TABLE pos_delivery_refund_requests
    ADD COLUMN IF NOT EXISTS submission_started_at timestamptz,
    ADD COLUMN IF NOT EXISTS provider_refund_id text UNIQUE,
    ADD COLUMN IF NOT EXISTS provider_status text`);
}

export async function reserveDeliveryRefund(db, input, {
  readLimit = readDeliveryRefundLimit, fullOnly = false
} = {}) {
  const {requestId, orderId, restaurantId, sessionHash, amountCents} = input;
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > 2147483647) {
    return {status: 400, error: 'Ungültiger Erstattungsbetrag.'};
  }
  const actor = await shopActor(db, sessionHash);
  const scope = {orderId, restaurantId, companyId: actor.company_id};
  const previous = (await db.query(`SELECT q.id, q.amount_cents FROM pos_delivery_refund_requests q
    JOIN orders o ON o.id=q.order_id JOIN restaurants r ON r.id=o.restaurant_id
    WHERE o.id=$1 AND r.id=$2 AND r.company_id=$3`, [orderId, restaurantId, actor.company_id])).rows[0];
  const replay = row => row.id === requestId && row.amount_cents === amountCents
    ? {status: 200, requestId, amountCents, state: 'reserved'}
    : {status: 409, error: 'Für diese Bestellung besteht bereits ein Erstattungsauftrag.'};
  if (previous) return replay(previous);
  const maxRefundCents = await readLimit(db, scope);
  if (maxRefundCents === null) return {status: 404, error: 'Zahlung nicht gefunden.'};
  if (amountCents > maxRefundCents) {
    return {status: 409, maxRefundCents, error: 'Der Betrag überschreitet die verfügbare Erstattung.'};
  }

  const client = await db.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    const {rows: orders} = await client.query(`SELECT o.id, o.total_cents FROM orders o
      JOIN restaurants r ON r.id=o.restaurant_id
      WHERE o.id=$1 AND r.id=$2 AND r.company_id=$3 FOR UPDATE OF o`,
    [orderId, restaurantId, actor.company_id]);
    if (!orders.length) return {status: 404, error: 'Zahlung nicht gefunden.'};
    if (fullOnly && orders[0].total_cents !== amountCents) {
      return {status: 409, error: 'Hier ist nur eine vollständige Erstattung möglich.'};
    }

    const {rows: [concurrent]} = await client.query(`SELECT id, amount_cents FROM pos_delivery_refund_requests
      WHERE order_id=$1`, [orderId]);
    if (concurrent) return replay(concurrent);

    const currentActor = await shopActor(client, sessionHash, true);
    if (currentActor.company_id !== actor.company_id) throw Error('FORBIDDEN');
    const inserted = await client.query(`INSERT INTO pos_delivery_refund_requests (id,order_id,amount_cents)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id`, [requestId, orderId, amountCents]);
    if (!inserted.rows.length) return {status: 409, error: 'Diese Vorgangskennung wurde bereits verwendet.'};
    await client.query('COMMIT');
    committed = true;
    return {status: 201, requestId, amountCents, state: 'reserved'};
  } finally {
    try {
      if (!committed) await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }
}
