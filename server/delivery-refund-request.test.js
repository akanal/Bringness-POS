import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {migrateDeliveryRefundRequests, reserveDeliveryRefund} from './delivery-refund-request.js';

test('refund reservation enforces tenant, ceiling and immutable request identity', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE restaurants(id uuid PRIMARY KEY, company_id uuid);
      CREATE TABLE orders(id uuid PRIMARY KEY, restaurant_id uuid REFERENCES restaurants(id));
      CREATE TABLE users(id uuid PRIMARY KEY, company_id uuid, role text, status text, must_change_password boolean);
      CREATE TABLE sessions(user_id uuid, token_hash text, expires_at timestamptz);
    `);
    const [orderId, otherOrderId, restaurantId, otherRestaurantId, companyId, otherCompanyId, userId, requestId] =
      Array.from({length: 8}, randomUUID);
    await db.query('INSERT INTO restaurants VALUES ($1,$2), ($3,$4)', [restaurantId, companyId, otherRestaurantId, otherCompanyId]);
    await db.query('INSERT INTO orders VALUES ($1,$2), ($3,$4)', [orderId, restaurantId, otherOrderId, otherRestaurantId]);
    await db.query("INSERT INTO users VALUES ($1,$2,'owner','active',false)", [userId, companyId]);
    await db.query("INSERT INTO sessions VALUES ($1,'session',now()+interval '1 hour')", [userId]);
    await migrateDeliveryRefundRequests(db);
    await migrateDeliveryRefundRequests(db);

    const query = db.query.bind(db);
    const pool = {query, connect: async () => ({query, release() {}})};
    const request = {orderId, restaurantId, requestId, sessionHash: 'session', amountCents: 1050};
    const limit = {readLimit: async () => 1050};
    assert.equal((await reserveDeliveryRefund(pool, {...request, amountCents: 1051}, limit)).status, 409);
    assert.equal((await reserveDeliveryRefund(pool, {...request, orderId: otherOrderId, restaurantId: otherRestaurantId}, limit)).status, 404);
    assert.deepEqual(await reserveDeliveryRefund(pool, request, limit),
      {status: 201, requestId, amountCents: 1050, state: 'reserved'});
    assert.equal((await reserveDeliveryRefund(pool, request, {
      readLimit: async () => assert.fail('Replay must return the original reservation')
    })).status, 200);
    assert.equal((await reserveDeliveryRefund(pool, {...request, amountCents: 1000}, limit)).status, 409);
    assert.equal((await reserveDeliveryRefund(pool, {...request, requestId: randomUUID()}, limit)).status, 409);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM pos_delivery_refund_requests')).rows[0].n, 1);
  } finally {
    await db.close();
  }
});
