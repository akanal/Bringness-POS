import test from 'node:test';
import assert from 'node:assert/strict';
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
    await account.migrate();
    let cookie;
    const call = async (action, data) => {
      const res = response();
      await account.handle({
        async *[Symbol.asyncIterator]() { if (data) yield Buffer.from(JSON.stringify(data)); },
        method: data ? 'POST' : 'GET',
        url: '/api/v1/ordering-account' + action,
        headers: {origin, cookie, 'content-type': 'application/json'}
      }, res);
      return res;
    };
    assert.equal((await call('/benefits')).status, 401);
    const login = await call('/preview-login', {});
    assert.equal(login.status, 200);
    cookie = login.headers['Set-Cookie'].split(';')[0];
    assert.equal((await call('/preview-redeem', {})).status, 409);
    for (let i = 1; i <= 3; i++) {
      const event = {eventId: '00000000-0000-4000-8000-00000000000' + i};
      assert.equal((await call('/preview-stamp', event)).status, 200);
      assert.equal((await call('/preview-stamp', event)).status, 200);
    }
    assert.equal((await call('/benefits')).data.stamps, 3);
    assert.equal((await call('/preview-redeem', {})).status, 200);
    assert.deepEqual((await call('/benefits')).data, {available: true, stamps: 0, redeemed: 1, target: 3});
    assert.equal((await call('/preview-redeem', {})).status, 409);
    await call('/logout', {});
    assert.equal((await call('/benefits')).status, 401);
  } finally {
    await db.close();
  }
});
