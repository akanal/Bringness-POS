import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
import {createDeliveryAccounting} from '../delivery-accounting.js';
import {migrateDeliveryCommissionLedger,freezeDeliveryCommission,recordDeliveryCommissionEvent} from '../delivery-commission-ledger.js';
import {deliveryCommissionSnapshot} from '../delivery-commission-core.js';

const db = new PGlite();
const pool = {query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release(){}})};
const hash = value => createHash('sha256').update(value).digest('hex');
const [uid,cid,rid,other,orderId] = Array.from({length:5},randomUUID);
await db.exec(`CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);
  CREATE TABLE sessions(user_id uuid,token_hash text PRIMARY KEY,expires_at timestamptz);
  CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text);
  CREATE TABLE personnel_unlocks(token_hash text PRIMARY KEY,session_hash text,user_id uuid,expires_at timestamptz);`);
await migrateDeliveryCommissionLedger(pool);
await db.query("INSERT INTO users VALUES($1,$2,'owner','active',false)",[uid,cid]);
await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 day')",[uid,hash('owner-session')]);
await db.query("INSERT INTO restaurants VALUES($1,$2,'Testbetrieb'),($3,$3,'Fremder Betrieb')",[rid,cid,other]);
await db.query("INSERT INTO personnel_unlocks VALUES($1,$2,$3,now()+interval '3 minutes')",[hash('unlock'),hash('owner-session'),uid]);
const handler = createDeliveryAccounting(pool);
const url = '/api/v1/pos/delivery-accounting?restaurantId='+rid+'&period=2026-12';
async function call({path=url,token='owner-session',unlock='unlock',method='GET'}={}) {
  let result;
  const req={url:path,method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(unlock?{'x-personnel-unlock':unlock}:{})}};
  const res={writeHead(status,headers){result={status,headers};},end(body){result.body=JSON.parse(body);}};
  const handled = await handler(req,res);
  return {...result,handled};
}
assert.equal((await call({token:null})).status,401);
assert.equal((await call({token:'invalid'})).status,401);
assert.equal((await call({unlock:null})).status,403);
assert.equal((await call({path:url.replace(rid,other)})).status,404);
assert.equal((await call({path:url.replace('2026-12','2026-13')})).status,400);
assert.equal((await call({method:'POST'})).status,405);
assert.equal((await call({path:'/unrelated'})).handled,false);
for (const role of ['waiter','cashier','driver']) {
  await db.query('UPDATE users SET role=$1',[role]);
  assert.equal((await call()).status,403,role+' cannot directly read accounting');
}
await db.query("UPDATE users SET role='admin'");
assert.equal((await call()).status,200);
await db.query("UPDATE personnel_unlocks SET expires_at=now()-interval '1 second'");
assert.equal((await call()).status,403);
await db.query("UPDATE personnel_unlocks SET expires_at=now()+interval '3 minutes'");
await db.query("UPDATE personnel_unlocks SET session_hash='wrong-session'");
assert.equal((await call()).status,403);
await db.query('UPDATE personnel_unlocks SET session_hash=$1',[hash('owner-session')]);
await db.query("UPDATE users SET must_change_password=true");
assert.equal((await call()).status,401);
await db.query("UPDATE users SET must_change_password=false");
let response = await call();
assert.equal(response.headers['cache-control'],'no-store');
assert.equal(response.body.summary.orders,0);
assert.equal(response.body.activeRateBps,0);
assert.equal(response.body.statement,null);

async function seed(id,merchant,rateBps,paidAt,method='online') {
  const paymentReference=method==='cash'?'cash:'+id:'pay:'+id;
  const snapshot=deliveryCommissionSnapshot({orderId:id,restaurantId:merchant,channel:'bringness-delivery',mode:'live',fulfilment:'delivery',goodsNetCents:10000,rateBps,revision:0});
  await db.query('BEGIN');
  await freezeDeliveryCommission(pool,{snapshot,method,paymentReference});
  await db.query('COMMIT');
  await recordDeliveryCommissionEvent(pool,{restaurantId:merchant,orderId:id,event:{id:'paid:'+id,kind:'paid',paymentReference,paidAt}});
  return paymentReference;
}
const reference=await seed(orderId,rid,500,'2026-11-30T23:30:00Z'); // Berlin December
await seed(randomUUID(),rid,0,'2026-12-10T12:00:00Z','cash');
await seed(randomUUID(),other,1000,'2026-12-10T12:00:00Z');
await seed(randomUUID(),rid,500,'2026-12-31T23:30:00Z'); // Berlin January
response = await call();
assert.equal(response.body.summary.orders,2);
assert.equal(response.body.summary.onlineNetCents,500);
assert.equal(response.body.summary.cashNetCents,0);
assert.equal(response.body.orders.length,2);
assert.ok(response.body.orders.every(row=>!('payment_reference' in row)));
await recordDeliveryCommissionEvent(pool,{restaurantId:rid,orderId,event:{id:'refund:1',kind:'refund',paymentReference:reference,refundedGoodsNetCents:4000}});
assert.equal((await call()).body.summary.onlineNetCents,300);
await recordDeliveryCommissionEvent(pool,{restaurantId:rid,orderId,event:{id:'cancel:1',kind:'cancelled',paymentReference:reference}});
assert.equal((await call()).body.summary.onlineNetCents,0);
const before=await db.query('SELECT count(*)::int AS count FROM delivery_commission_collections');
await call(); await call();
assert.deepEqual((await db.query('SELECT count(*)::int AS count FROM delivery_commission_collections')).rows,before.rows);
await db.close();

// Exercise the actual settings controller, including delayed responses and logout.
const source=await readFile(new URL('../../apps/web/public/pos/delivery-accounting.js',import.meta.url),'utf8');
const dom=new JSDOM('<body data-pos-view="einstellungen"><div id="workspace" class="show"><select id="restaurant"><option value="'+rid+'">Betrieb</option></select><div id="moduleBody"><div id="posSettingsOperations"></div></div></div></body>',{url:'https://test.invalid/pos/',runScripts:'outside-only'});
const w=dom.window;
w.localStorage.setItem('bringness-pos-token','owner-session');
w.ensurePersonnelAccess=async()=>true;
const pending=[];
w.fetch=()=>new Promise(resolve=>pending.push(resolve));
w.eval(source);
const card=w.document.querySelector('[data-delivery-accounting]');
assert.ok(card);
assert.equal(card.dataset.settingsGroup,'finance');
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
card.open=true; await tick();
card.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
await tick();
assert.equal(pending.length,1);
const selected=card.querySelector('[data-period]').value;
const payload={restaurant:{id:rid,name:'<img src=x onerror=alert(1)>'},period:selected,summary:{orders:0,cashNetCents:0,onlineNetCents:0,collectedNetCents:0},orders:[],movements:[],statement:null};
pending.shift()({ok:true,json:async()=>payload}); await tick();
assert.match(card.textContent,/Keine bestätigten bezahlten Lieferaufträge/);
assert.equal(card.querySelector('[data-result] img'),null);
assert.match(card.textContent,/0,00/);
card.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true})); await tick();
card.querySelector('[data-period]').value='2026-01';
card.querySelector('[data-period]').dispatchEvent(new w.Event('change'));
pending.shift()({ok:true,json:async()=>payload}); await tick();
assert.equal(card.querySelector('[data-result]').textContent,'');
card.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true})); await tick();
w.localStorage.removeItem('bringness-pos-token');
pending.shift()({ok:true,json:async()=>payload}); await tick();
assert.equal(card.querySelector('[data-result]').textContent,'');
w.close();
console.log('Delivery accounting: SQL permissions, PIN/session binding, Berlin month, refunds, tenant isolation, read-only and UI stale-response checks passed.');
