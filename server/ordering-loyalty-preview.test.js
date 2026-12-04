import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createOrderingAccount} from './ordering-account.js';

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    writeHead(status) { this.status = status; },
    end(data) { this.data = JSON.parse(data); }
  };
}

test('isolated preview credits test orders once and debits a redeemed reward', async () => {
  const {PGlite} = await import('../ops/shop/node_modules/@electric-sql/pglite/dist/index.js');
  const db = new PGlite();
  try {
    const pool = {
      query: (sql, params) => params ? db.query(sql, params) : db.exec(sql),
      async connect() { return {...this, release() {}}; }
    };
    const origin = 'https://demo.bringness-pos.de';
    const account = createOrderingAccount(pool, {enabled: true, preview: true, origin});
    const restaurantId = '00000000-0000-4000-8000-000000000001';
    const companyId = '00000000-0000-4000-8000-000000000002';
    await db.exec(`
      CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid NOT NULL);
      CREATE TABLE users(id int PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);
      CREATE TABLE sessions(user_id int,token_hash text,expires_at timestamptz);
      CREATE TABLE preview_seed_state(key text PRIMARY KEY,value jsonb);
    `);
    await db.query('INSERT INTO restaurants VALUES($1,$2)', [restaurantId,companyId]);
    await db.query('INSERT INTO preview_seed_state VALUES($1,$2)', ['fixture-v1',JSON.stringify({restaurant:restaurantId})]);
    await db.query("INSERT INTO users VALUES(1,$1,'owner','active',false), (2,$2,'owner','active',false)", [companyId,restaurantId]);
    for (const [id,token] of [[1,'owner-token'],[2,'other-owner-token']]) {
      await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')", [id,createHash('sha256').update(token).digest('hex')]);
    }
    await account.migrate();
    let cookie;
    const call = async (action, data, token) => {
      const res = response();
      await account.handle({
        async *[Symbol.asyncIterator]() { if (data) yield Buffer.from(JSON.stringify(data)); },
        method: data ? 'POST' : 'GET',
        url: '/api/v1/ordering-account' + action,
        headers: {origin, cookie, authorization: token && 'Bearer ' + token, 'content-type': 'application/json'}
      }, res);
      return res;
    };
    assert.equal((await call('/benefits')).status, 401);
    const login = await call('/preview-login', {});
    assert.equal(login.status, 200);
    cookie = login.headers['Set-Cookie'].split(';')[0];
    const settings = '/preview-card-settings?restaurantId=' + restaurantId;
    assert.equal((await call(settings, undefined, 'owner-token')).data.target, 3);
    assert.equal((await call(settings, {target: 5})).status, 401);
    assert.equal((await call(settings, {target: 5}, 'other-owner-token')).status, 403);
    assert.equal((await call(settings, {target: 0}, 'owner-token')).status, 400);
    assert.equal((await call(settings, {target: 5}, 'owner-token')).data.target, 5);
    assert.equal((await call('/benefits')).data.target, 5);
    assert.equal((await call('/preview-redeem', {})).status, 409);
    for (let i = 1; i <= 5; i++) {
      const event = {eventId: '00000000-0000-4000-8000-00000000000' + i};
      assert.equal((await call('/preview-stamp', event)).status, 200);
      assert.equal((await call('/preview-stamp', event)).status, 200);
      if (i === 4) assert.equal((await call('/preview-redeem', {})).status, 409);
    }
    assert.equal((await call('/benefits')).data.stamps, 5);
    assert.equal((await call('/preview-redeem', {})).status, 200);
    assert.deepEqual((await call('/benefits')).data, {available: true, stamps: 0, redeemed: 1, target: 5});
    assert.equal((await call('/preview-redeem', {})).status, 409);
    await call('/logout', {});
    assert.equal((await call('/benefits')).status, 401);
  } finally {
    await db.close();
  }
});
