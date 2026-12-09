import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {reconcileDeliveryRefund, submitDeliveryRefund} from './delivery-refund-submit.js';
import {PGlite} from '@electric-sql/pglite';
import {migrateDeliveryRefundRequests, reserveDeliveryRefund} from './delivery-refund-request.js';

test('refund reservation enforces tenant, ceiling and immutable request identity', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE restaurants(id uuid PRIMARY KEY, company_id uuid);
      CREATE TABLE orders(id uuid PRIMARY KEY, restaurant_id uuid REFERENCES restaurants(id), total_cents int DEFAULT 1050, source text DEFAULT 'web_pickup');
      CREATE TABLE receipts(order_id uuid, sale_adjustment jsonb);
      CREATE TABLE order_items(id uuid DEFAULT gen_random_uuid(),order_id uuid,unit_price_cents int,quantity int,tax_rate_snapshot numeric,product_name_snapshot text);
      CREATE TABLE users(id uuid PRIMARY KEY, company_id uuid, role text, status text, must_change_password boolean);
      CREATE TABLE sessions(user_id uuid, token_hash text, expires_at timestamptz);
    `);
    const [orderId, otherOrderId, restaurantId, otherRestaurantId, companyId, otherCompanyId, userId, requestId] =
      Array.from({length: 8}, randomUUID);
    await db.query('INSERT INTO restaurants VALUES ($1,$2), ($3,$4)', [restaurantId, companyId, otherRestaurantId, otherCompanyId]);
    await db.query('INSERT INTO orders(id,restaurant_id) VALUES ($1,$2), ($3,$4)', [orderId, restaurantId, otherOrderId, otherRestaurantId]);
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
    await db.query('INSERT INTO receipts(order_id) VALUES ($1)', [orderId]);
    await db.query("INSERT INTO order_items(order_id,unit_price_cents,quantity,tax_rate_snapshot,product_name_snapshot) VALUES ($1,1050,1,7,'Speise')", [orderId]);
    const details = {maxRefundCents: 1049, paymentId: 'tr_original', headers: {}};
    let submissions = 0;
    const provider = {
      withPayment: async (_db, _scope, operation) => operation(details),
      fetcher: async (url, options) => {
        submissions++;
        assert.equal(url, 'https://api.mollie.com/v2/payments/tr_original/refunds');
        assert.equal(options.headers['idempotency-key'], requestId);
        assert.deepEqual(JSON.parse(options.body), {
          amount: {currency: 'EUR', value: '10.50'}, metadata: {bringnessDeliveryRefund: requestId}
        });
        return Response.json({
          id: 're_original', paymentId: 'tr_original', status: 'pending',
          amount: {currency: 'EUR', value: '10.50'}, metadata: {bringnessDeliveryRefund: requestId}
        }, {status: 201});
      }
    };
    assert.deepEqual(await submitDeliveryRefund(pool, request, provider),
      {state: 'limit_changed', maxRefundCents: 1049});
    assert.equal(submissions, 0);
    details.maxRefundCents = 1050;
    const concurrentSubmissions = await Promise.all([
      submitDeliveryRefund(pool, request, provider), submitDeliveryRefund(pool, request, provider)
    ]);
    assert.ok(concurrentSubmissions.some(result => result.state === 'pending'));
    assert.equal(submissions, 1);
    assert.deepEqual(await submitDeliveryRefund(pool, request, provider), {state: 'pending', refundId: 're_original'});
    assert.equal(submissions, 1);

    // Independent fixture for a timeout after the submission was claimed.
    await db.query('UPDATE pos_delivery_refund_requests SET submission_started_at=NULL,provider_refund_id=NULL,provider_status=NULL');
    provider.fetcher = async () => { submissions++; throw Error('timeout'); };
    assert.deepEqual(await submitDeliveryRefund(pool, request, provider), {state: 'submission_unconfirmed'});
    assert.deepEqual(await submitDeliveryRefund(pool, request, provider), {state: 'submission_unconfirmed'});
    assert.equal(submissions, 2);

    const refund = {
      id: 're_recovered', paymentId: 'tr_original', status: 'processing',
      amount: {currency: 'EUR', value: '10.50'}, metadata: {bringnessDeliveryRefund: requestId}
    };
    provider.fetcher = async (url, options) => {
      assert.equal(options.method, undefined);
      assert.match(url, /refunds\?limit=50$/);
      return Response.json({_embedded: {refunds: [{...refund, paymentId: 'tr_wrong'}]}});
    };
    assert.deepEqual(await reconcileDeliveryRefund(pool, request, provider), {state: 'submission_unconfirmed'});
    provider.fetcher = async () => Response.json({_embedded: {refunds: [refund]}});
    assert.deepEqual(await reconcileDeliveryRefund(pool, request, provider),
      {state: 'processing', refundId: 're_recovered'});
    provider.fetcher = async (url, options) => {
      assert.equal(options.method, undefined);
      assert.match(url, /refunds\/re_recovered$/);
      return Response.json({...refund, status: 'refunded'});
    };
    assert.deepEqual(await reconcileDeliveryRefund(pool, request, provider),
      {state: 'refunded', refundId: 're_recovered'});
    assert.equal(submissions, 2);

  } finally {
    await db.close();
  }
});
