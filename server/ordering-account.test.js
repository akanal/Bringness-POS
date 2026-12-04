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

test('guest cannot access ordering benefits or borrow POS credentials', async () => {
  const account = createOrderingAccount({query() { assert.fail('guest must not query the database'); }}, {enabled: true});
  const res = response();
  assert.equal(await account.handle({
    method: 'GET', url: '/api/v1/ordering-account/benefits',
    headers: {authorization: 'Bearer pos-token', cookie: '__Host-bn-ordering=invalid'}
  }, res), true);
  assert.equal(res.status, 401);
});

test('rejects cross-origin account writes before touching the database', async () => {
  const account = createOrderingAccount({query() { assert.fail('unsafe request must not query the database'); }}, {enabled: true});
  const res = response();
  await account.handle({
    method: 'POST', url: '/api/v1/ordering-account/logout',
    headers: {origin: 'https://other.example'}
  }, res);
  assert.equal(res.status, 403);
});

test('an ordering session authorizes benefits and logout revokes it', async () => {
  const queries = [];
  const account = createOrderingAccount({async query(sql, params) {
    queries.push({sql, params});
    return {rows: [{email: 'guest@example.com'}]};
  }}, {enabled: true});
  const token = 'a'.repeat(64);
  const headers = {origin: 'https://bringness.de', cookie: '__Host-bn-ordering=' + token};
  const benefits = response();
  await account.handle({method: 'GET', url: '/api/v1/ordering-account/benefits', headers}, benefits);
  assert.equal(benefits.status, 200);
  assert.equal(benefits.data.available, false);
  assert.notEqual(queries[0].params[0], token);
  const logout = response();
  await account.handle({method: 'POST', url: '/api/v1/ordering-account/logout', headers}, logout);
  assert.equal(logout.status, 200);
  assert.match(logout.headers['Set-Cookie'], /Max-Age=0; Path=\/; Secure; HttpOnly; SameSite=Lax/);
  assert.match(queries[1].sql, /^DELETE FROM ordering_account_sessions/);
  assert.equal(queries[0].params[0], queries[1].params[0]);
});

test('accepts originless same-origin browser JSON and rejects other originless writes', async () => {
  const account = createOrderingAccount({}, {enabled: true});
  for (const [headers, expected] of [
    [{'sec-fetch-site': 'same-origin', 'content-type': 'application/json'}, 200],
    [{'sec-fetch-site': 'same-site', 'content-type': 'application/json'}, 403],
    [{'sec-fetch-site': 'same-origin', 'content-type': 'text/plain'}, 403],
    [{'sec-fetch-site': 'same-origin', 'content-type': 'application/json', origin: 'https://other.example'}, 403]
  ]) {
    const res = response();
    await account.handle({method: 'POST', url: '/api/v1/ordering-account/logout', headers}, res);
    assert.equal(res.status, expected);
  }
});
