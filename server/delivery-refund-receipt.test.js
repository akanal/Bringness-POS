import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {recordDeliveryRefundReceipt} from './delivery-refund-receipt.js';
import {migrateDeliveryRefundRequests} from './delivery-refund-request.js';

test('a confirmed full Mollie refund produces one counter receipt with original tax amounts', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE restaurants(id uuid PRIMARY KEY, company_id uuid);
      CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid, status text,
        source text, total_cents int, closed_at timestamptz, reversal_of_receipt uuid);
      CREATE TABLE order_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid,
        product_id uuid, product_name_snapshot text, unit_price_cents int, tax_rate_snapshot numeric,
        quantity numeric, fixed_net_cents int);
      CREATE TABLE receipts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid, receipt_number text,
        merchant_snapshot jsonb, sale_adjustment jsonb, fiscal_status text);
      CREATE SEQUENCE receipt_number_seq;
    `);
    await migrateDeliveryRefundRequests(db);
    await db.exec('ALTER TABLE pos_delivery_refund_requests ADD COLUMN credit_receipt_id uuid UNIQUE REFERENCES receipts(id)');
    const [companyId, restaurantId, orderId, requestId, originalId] = Array.from({length: 5}, randomUUID);
    await db.query('INSERT INTO restaurants VALUES ($1,$2)', [restaurantId, companyId]);
    await db.query("INSERT INTO orders(id,restaurant_id,status,source,total_cents) VALUES($1,$2,'paid','web_pickup',2260)", [orderId, restaurantId]);
    await db.query("INSERT INTO receipts(id,order_id,receipt_number,merchant_snapshot) VALUES($1,$2,'BN-1','{}')", [originalId, orderId]);
    await db.query(`INSERT INTO order_items(order_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity)
      VALUES($1,'Speise',1070,7,1),($1,'Getränk',1190,19,1)`, [orderId]);
    await db.query(`INSERT INTO pos_delivery_refund_requests(id,order_id,amount_cents,provider_refund_id,provider_status)
      VALUES($1,$2,2260,'re_test','pending')`, [requestId, orderId]);
    const query = db.query.bind(db);
    const pool = {connect: async () => ({query, release() {}})};
    const scope = {companyId, restaurantId, orderId, requestId};
    assert.equal(await recordDeliveryRefundReceipt(pool, scope), null);
    await db.query("UPDATE pos_delivery_refund_requests SET provider_status='refunded',amount_cents=1190");
    assert.equal(await recordDeliveryRefundReceipt(pool, scope), null);
    await db.query('UPDATE pos_delivery_refund_requests SET amount_cents=2260');
    assert.equal(await recordDeliveryRefundReceipt(pool, {...scope, companyId: randomUUID()}), null);
    const credit = await recordDeliveryRefundReceipt(pool, scope);
    assert.deepEqual(await recordDeliveryRefundReceipt(pool, scope), credit);
    const {rows: [receipt]} = await db.query(`SELECT o.total_cents,o.reversal_of_receipt,rc.fiscal_status,rc.merchant_snapshot
      FROM receipts rc JOIN orders o ON o.id=rc.order_id WHERE rc.id=$1`, [credit.receiptId]);
    assert.deepEqual(receipt, {
      total_cents: -2260, reversal_of_receipt: originalId, fiscal_status: 'pending',
      merchant_snapshot: {reversal: {originalNumber: 'BN-1', method: 'mollie_delivery',
        amountCents: 2260, providerRefundId: 're_test'}}
    });
    const {rows: lines} = await db.query(`SELECT unit_price_cents,fixed_net_cents,tax_rate_snapshot
      FROM order_items WHERE order_id=(SELECT order_id FROM receipts WHERE id=$1) ORDER BY tax_rate_snapshot`, [credit.receiptId]);
    assert.deepEqual(lines, [
      {unit_price_cents: -1070, fixed_net_cents: -1000, tax_rate_snapshot: '7'},
      {unit_price_cents: -1190, fixed_net_cents: -1000, tax_rate_snapshot: '19'}
    ]);
    assert.equal((await db.query('SELECT count(*)::int n FROM receipts')).rows[0].n, 2);
  } finally {
    await db.close();
  }
});
