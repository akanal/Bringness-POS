import {createHash, randomUUID} from 'node:crypto';
import {deliveryCommissionSnapshot, deliveryCommissionBalance, deliveryCommissionMonth} from './delivery-commission-core.js';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
const reference = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,160}$/.test(value);
const fail = code => { throw Error('DELIVERY_COMMISSION_' + code); };

// Internal persistence API. No public webhook trusts its request body here.
// A caller must first verify the provider, source payment, merchant and amounts.
// Creation must be called on the checkout's transaction, using its server-owned
// immutable order and effective rate (currently zero), never customer input.
export async function migrateDeliveryCommissionLedger(db) {
  const schema = `
    CREATE TABLE IF NOT EXISTS delivery_commission_merchants (
      restaurant_id uuid PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS delivery_commission_orders (
      order_id uuid PRIMARY KEY,
      restaurant_id uuid NOT NULL REFERENCES delivery_commission_merchants(restaurant_id),
      snapshot jsonb NOT NULL,
      method text NOT NULL CHECK(method IN ('online','cash')),
      payment_reference text NOT NULL UNIQUE,
      status text NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid','paid','cancelled')),
      paid_at timestamptz,
      refunded_goods_net_cents bigint NOT NULL DEFAULT 0 CHECK(refunded_goods_net_cents>=0),
      target_net_cents bigint NOT NULL DEFAULT 0 CHECK(target_net_cents>=0),
      collected_net_cents bigint NOT NULL DEFAULT 0 CHECK(collected_net_cents>=0),
      revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
      UNIQUE(restaurant_id,order_id)
    );
    CREATE TABLE IF NOT EXISTS delivery_commission_events (
      restaurant_id uuid NOT NULL,
      event_id text NOT NULL,
      order_id uuid NOT NULL,
      fingerprint text NOT NULL,
      result jsonb NOT NULL,
      received_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
      PRIMARY KEY(restaurant_id,event_id),
      FOREIGN KEY(restaurant_id,order_id) REFERENCES delivery_commission_orders(restaurant_id,order_id)
    );
    CREATE TABLE IF NOT EXISTS delivery_commission_statements (
      id uuid PRIMARY KEY,
      restaurant_id uuid NOT NULL REFERENCES delivery_commission_merchants(restaurant_id),
      period text NOT NULL CHECK(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
      document jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
      UNIQUE(restaurant_id,period), UNIQUE(restaurant_id,id)
    );
    CREATE TABLE IF NOT EXISTS delivery_commission_entries (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      restaurant_id uuid NOT NULL,
      order_id uuid NOT NULL,
      event_id text NOT NULL,
      method text NOT NULL CHECK(method IN ('online','cash')),
      amount_net_cents bigint NOT NULL CHECK(amount_net_cents<>0),
      payment_month text,
      booking_month text NOT NULL DEFAULT to_char(transaction_timestamp() AT TIME ZONE 'Europe/Berlin','YYYY-MM'),
      statement_id uuid,
      UNIQUE(restaurant_id,event_id),
      FOREIGN KEY(restaurant_id,event_id) REFERENCES delivery_commission_events(restaurant_id,event_id),
      FOREIGN KEY(restaurant_id,order_id) REFERENCES delivery_commission_orders(restaurant_id,order_id),
      FOREIGN KEY(restaurant_id,statement_id) REFERENCES delivery_commission_statements(restaurant_id,id)
    );
    CREATE INDEX IF NOT EXISTS delivery_commission_unbilled_cash
      ON delivery_commission_entries(restaurant_id,booking_month,id)
      WHERE method='cash' AND statement_id IS NULL;
    CREATE TABLE IF NOT EXISTS delivery_commission_collections (
      id uuid PRIMARY KEY,
      restaurant_id uuid NOT NULL,
      order_id uuid NOT NULL,
      direction text NOT NULL CHECK(direction IN ('charge','credit')),
      amount_net_cents bigint NOT NULL CHECK(amount_net_cents>0),
      state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','unknown','confirmed')),
      provider_reference text UNIQUE,
      created_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
      FOREIGN KEY(restaurant_id,order_id) REFERENCES delivery_commission_orders(restaurant_id,order_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS delivery_commission_one_pending_collection
      ON delivery_commission_collections(order_id) WHERE state<>'confirmed';
  `;
  for (const statement of schema.split(';').map(sql => sql.trim()).filter(Boolean)) await db.query(statement);
}

async function transaction(pool, restaurantId, operation) {
  if (!uuid(restaurantId)) fail('INVALID_MERCHANT');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // A real merchant row lock gives statements and events the same lock order,
    // and also works on the embedded PostgreSQL used by the integration tests.
    if (!(await db.query('SELECT restaurant_id FROM delivery_commission_merchants WHERE restaurant_id=$1 FOR UPDATE',[restaurantId])).rows.length) fail('MERCHANT_NOT_FOUND');
    const result = await operation(db);
    await db.query('COMMIT');
    return result;
  } catch (error) { await db.query('ROLLBACK'); throw error; }
  finally { db.release(); }
}

export async function freezeDeliveryCommission(db, {snapshot, method, paymentReference}) {
  // Validate all snapshot fields using the core's canonical reconstruction.
  const canonical = deliveryCommissionSnapshot(snapshot ?? {});
  if (!snapshot || Object.keys(canonical).length !== Object.keys(snapshot).length ||
      Object.keys(canonical).some(key => snapshot[key] !== canonical[key]) || !uuid(snapshot.orderId) || !uuid(snapshot.restaurantId) ||
      !['online','cash'].includes(method) || !reference(paymentReference) ||
      (method === 'cash' && paymentReference !== 'cash:' + snapshot.orderId)) fail('INVALID_SNAPSHOT');
  await db.query('INSERT INTO delivery_commission_merchants(restaurant_id) VALUES($1) ON CONFLICT DO NOTHING',[snapshot.restaurantId]);
  await db.query('SELECT restaurant_id FROM delivery_commission_merchants WHERE restaurant_id=$1 FOR UPDATE',[snapshot.restaurantId]);
  await db.query(`INSERT INTO delivery_commission_orders(order_id,restaurant_id,snapshot,method,payment_reference)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(order_id) DO NOTHING`,
    [snapshot.orderId,snapshot.restaurantId,canonical,method,paymentReference]);
  const row = (await db.query('SELECT * FROM delivery_commission_orders WHERE order_id=$1',[snapshot.orderId])).rows[0];
  // jsonb key order is deliberately irrelevant.
  if (row.restaurant_id !== snapshot.restaurantId || row.method !== method || row.payment_reference !== paymentReference ||
      Object.keys(canonical).some(key => row.snapshot[key] !== canonical[key])) fail('ORDER_CONFLICT');
  return row.snapshot;
}

// Current production policy: a configured/planned positive rate is never an
// effective rate. The checkout hook must use this wrapper until a separately
// implemented commercial/provider activation replaces the zero policy.
export async function freezeConfiguredDeliveryCommission(db, {order,method,paymentReference}) {
  const proposed = deliveryCommissionSnapshot({...order,rateBps:0,revision:0});
  const existing = (await db.query('SELECT snapshot,method,payment_reference FROM delivery_commission_orders WHERE order_id=$1',[proposed.orderId])).rows[0];
  if (existing) {
    if (existing.method !== method || existing.payment_reference !== paymentReference ||
        Object.keys(proposed).filter(key => !['rateBps','revision','feeNetCents'].includes(key))
          .some(key => proposed[key] !== existing.snapshot[key])) fail('ORDER_CONFLICT');
    return existing.snapshot;
  }
  const setting = (await db.query('SELECT revision FROM delivery_commission_setting WHERE singleton=true FOR SHARE')).rows[0];
  if (!setting) fail('SETTING_MISSING');
  const snapshot = deliveryCommissionSnapshot({...order,rateBps:0,revision:setting.revision});
  return freezeDeliveryCommission(db,{snapshot,method,paymentReference});
}

async function orderForUpdate(db, restaurantId, orderId) {
  if (!uuid(orderId)) fail('INVALID_ORDER');
  const row = (await db.query('SELECT * FROM delivery_commission_orders WHERE restaurant_id=$1 AND order_id=$2 FOR UPDATE',[restaurantId,orderId])).rows[0];
  if (!row) fail('ORDER_NOT_FOUND');
  return row;
}

export async function recordDeliveryCommissionEvent(pool, input) {
  return transaction(pool,input.restaurantId,db=>recordDeliveryEventInTransaction(db,input,true));
}

export async function recordDeliveryEventInTransaction(db,{restaurantId, orderId, event},merchantLocked=false) {
  if (!event || !reference(event.id) || !reference(event.paymentReference) || !['paid','refund','cancelled'].includes(event.kind)) fail('INVALID_EVENT');
  const normalized = {id:event.id,kind:event.kind,paymentReference:event.paymentReference};
  if (event.kind === 'paid') {
    deliveryCommissionMonth(event.paidAt);
    normalized.paidAt = new Date(event.paidAt).toISOString();
  }
  if (event.kind === 'refund') {
    if (!Number.isSafeInteger(event.refundedGoodsNetCents) || event.refundedGoodsNetCents < 0) fail('INVALID_REFUND');
    normalized.refundedGoodsNetCents = event.refundedGoodsNetCents;
  }
  const fingerprint = createHash('sha256').update(JSON.stringify({orderId,...normalized})).digest('hex');
  if (!merchantLocked && !(await db.query('SELECT restaurant_id FROM delivery_commission_merchants WHERE restaurant_id=$1 FOR UPDATE',[restaurantId])).rows.length) fail('MERCHANT_NOT_FOUND');
  const row = await orderForUpdate(db,restaurantId,orderId);
  if (row.payment_reference !== normalized.paymentReference) fail('PAYMENT_MISMATCH');
  const prior = (await db.query('SELECT fingerprint,result FROM delivery_commission_events WHERE restaurant_id=$1 AND event_id=$2',[restaurantId,event.id])).rows[0];
  if (prior) {
    if (prior.fingerprint !== fingerprint) fail('EVENT_CONFLICT');
    return {...prior.result,replay:true};
  }
  let status = row.status, paidAt = row.paid_at?.toISOString(), refunded = Number(row.refunded_goods_net_cents);
  if (event.kind === 'paid') {
    if (status === 'cancelled' || (paidAt && paidAt !== normalized.paidAt)) fail('PAYMENT_STATE_CONFLICT');
    status = 'paid'; paidAt = normalized.paidAt;
  } else if (event.kind === 'refund') {
    if (!paidAt || normalized.refundedGoodsNetCents < refunded) fail('REFUND_STATE_CONFLICT');
    refunded = normalized.refundedGoodsNetCents;
  } else status = 'cancelled';
  const balance = deliveryCommissionBalance(row.snapshot,{status,method:row.method,paidAt,
    refundedGoodsNetCents:refunded,collectedNetCents:Number(row.collected_net_cents)});
  const change = balance.targetNetCents - Number(row.target_net_cents);
  const result = {orderId,restaurantId,status,paidAt:paidAt ?? null,refundedGoodsNetCents:refunded,
    targetNetCents:balance.targetNetCents,changeNetCents:change,revision:row.revision+1};
  await db.query(`UPDATE delivery_commission_orders SET status=$3,paid_at=$4,refunded_goods_net_cents=$5,
    target_net_cents=$6,revision=revision+1 WHERE restaurant_id=$1 AND order_id=$2`,
    [restaurantId,orderId,status,paidAt ?? null,refunded,balance.targetNetCents]);
  await db.query('INSERT INTO delivery_commission_events(restaurant_id,event_id,order_id,fingerprint,result) VALUES($1,$2,$3,$4,$5)',
    [restaurantId,event.id,orderId,fingerprint,result]);
  if (change) await db.query(`INSERT INTO delivery_commission_entries(restaurant_id,order_id,event_id,method,amount_net_cents,payment_month)
    VALUES($1,$2,$3,$4,$5,$6)`,[restaurantId,orderId,event.id,row.method,change,paidAt ? deliveryCommissionMonth(paidAt) : null]);
  return {...result,replay:false};
}

export async function closeDeliveryCashStatement(pool, {restaurantId,period}) {
  if (typeof period !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) fail('INVALID_PERIOD');
  return transaction(pool,restaurantId,async db => {
    const prior = (await db.query('SELECT document FROM delivery_commission_statements WHERE restaurant_id=$1 AND period=$2',[restaurantId,period])).rows[0];
    if (prior) return {...prior.document,replay:true};
    const {month} = (await db.query("SELECT to_char(transaction_timestamp() AT TIME ZONE 'Europe/Berlin','YYYY-MM') AS month")).rows[0];
    if (period >= month) fail('PERIOD_NOT_CLOSED');
    // Older unbilled entries carry forward. Late refunds are new entries in
    // their receipt month; an existing closed document is never rewritten.
    const entries = (await db.query(`SELECT e.id,e.order_id AS "orderId",e.event_id AS "eventId",e.amount_net_cents AS amount,
      e.payment_month AS "paymentMonth",e.booking_month AS "bookingMonth",
      (SELECT original.statement_id FROM delivery_commission_entries original
        WHERE original.restaurant_id=e.restaurant_id AND original.order_id=e.order_id
          AND original.amount_net_cents>0 AND original.statement_id IS NOT NULL
        ORDER BY original.id LIMIT 1) AS "originalStatementId"
      FROM delivery_commission_entries e WHERE e.restaurant_id=$1 AND e.method='cash' AND e.statement_id IS NULL
      AND e.booking_month<=$2 ORDER BY e.id FOR UPDATE OF e`,[restaurantId,period])).rows;
    if (!entries.length) return null;
    const lines = entries.map(({id,amount,...line}) => ({...line,entryId:String(id),amountNetCents:Number(amount)}));
    const total = lines.reduce((sum,line) => sum + BigInt(line.amountNetCents),0n);
    if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < -BigInt(Number.MAX_SAFE_INTEGER)) fail('STATEMENT_OVERFLOW');
    const document = {id:randomUUID(),restaurantId,period,currency:'EUR',kind:'commission-statement',
      lines,balanceNetCents:Number(total)};
    await db.query('INSERT INTO delivery_commission_statements(id,restaurant_id,period,document) VALUES($1,$2,$3,$4)',[document.id,restaurantId,period,document]);
    await db.query('UPDATE delivery_commission_entries SET statement_id=$3 WHERE restaurant_id=$1 AND id=ANY($2::bigint[])',[restaurantId,entries.map(e=>e.id),document.id]);
    return {...document,replay:false};
  });
}

// Persistent outbox only. A provider adapter must use this operation's id as
// its idempotency key and verify the exact amount, currency, direction, mode
// and merchant before confirming. A network timeout remains unresolved.
export async function prepareDeliveryCommissionCollection(pool, {restaurantId,orderId}) {
  return transaction(pool,restaurantId,async db => {
    const row = await orderForUpdate(db,restaurantId,orderId);
    if (row.method !== 'online') fail('MONTHLY_CASH_ONLY');
    const pending = (await db.query("SELECT * FROM delivery_commission_collections WHERE order_id=$1 AND state<>'confirmed'",[orderId])).rows[0];
    if (pending) return pending;
    const delta = Number(row.target_net_cents) - Number(row.collected_net_cents);
    if (!delta) return null;
    return (await db.query(`INSERT INTO delivery_commission_collections(id,restaurant_id,order_id,direction,amount_net_cents)
      VALUES($1,$2,$3,$4,$5) RETURNING *`,[randomUUID(),restaurantId,orderId,delta>0?'charge':'credit',Math.abs(delta)])).rows[0];
  });
}

export async function resolveDeliveryCommissionCollection(pool, {restaurantId,orderId,collectionId,proof}) {
  if (!uuid(collectionId)) fail('INVALID_COLLECTION');
  return transaction(pool,restaurantId,async db => {
    const row = await orderForUpdate(db,restaurantId,orderId);
    const collection = (await db.query('SELECT * FROM delivery_commission_collections WHERE id=$1 AND restaurant_id=$2 AND order_id=$3 FOR UPDATE',[collectionId,restaurantId,orderId])).rows[0];
    if (!collection) fail('COLLECTION_NOT_FOUND');
    if (proof === null) {
      if (collection.state === 'confirmed') fail('COLLECTION_CLOSED');
      await db.query("UPDATE delivery_commission_collections SET state='unknown' WHERE id=$1",[collectionId]);
      return {id:collectionId,state:'unknown'};
    }
    if (!proof || proof.mode !== 'live' || proof.currency !== 'EUR' || proof.restaurantId !== restaurantId ||
        proof.paymentReference !== row.payment_reference || proof.idempotencyKey !== collectionId ||
        proof.direction !== collection.direction || proof.amountNetCents !== Number(collection.amount_net_cents) ||
        !reference(proof.providerReference)) fail('COLLECTION_PROOF_MISMATCH');
    if (collection.state === 'confirmed') {
      if (collection.provider_reference !== proof.providerReference) fail('COLLECTION_PROOF_CONFLICT');
      return {id:collectionId,state:'confirmed',replay:true};
    }
    const collected = Number(row.collected_net_cents) + (collection.direction === 'charge' ? 1 : -1)*proof.amountNetCents;
    if (!Number.isSafeInteger(collected) || collected < 0 || collected > row.snapshot.feeNetCents) fail('COLLECTION_BALANCE_INVALID');
    await db.query('UPDATE delivery_commission_orders SET collected_net_cents=$3 WHERE restaurant_id=$1 AND order_id=$2',[restaurantId,orderId,collected]);
    await db.query("UPDATE delivery_commission_collections SET state='confirmed',provider_reference=$2 WHERE id=$1",[collectionId,proof.providerReference]);
    return {id:collectionId,state:'confirmed',replay:false};
  });
}
