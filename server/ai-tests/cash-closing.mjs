import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {Readable} from 'node:stream';
import pg from 'pg';
import {migrateCashClosing,createCashClosing} from '../cash-closing.js';
const postgresUrl=process.env.CASH_TEST_DATABASE_URL;let db,admin,schema;
if(postgresUrl){const u=new URL(postgresUrl);assert(['localhost','127.0.0.1'].includes(u.hostname)&&u.pathname==='/bringness_device_test');schema='cash_'+crypto.randomBytes(8).toString('hex');admin=new pg.Pool({connectionString:postgresUrl});await admin.query('CREATE SCHEMA '+schema);db=new pg.Pool({connectionString:postgresUrl,options:'-c search_path='+schema});db.exec=s=>db.query(s);db.close=()=>db.end();}else{db=new PGlite();await db.waitReady;}
await db.exec('CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid);CREATE TABLE users(id uuid PRIMARY KEY);CREATE TABLE orders(id uuid PRIMARY KEY,restaurant_id uuid);CREATE TABLE payments(id uuid PRIMARY KEY,order_id uuid,method text,amount_cents int);CREATE TABLE pos_trade_sales(order_id uuid PRIMARY KEY);');
const query=async(s,a)=>a===undefined&&s.includes(';')?(await db.exec(s),{rows:[]}):db.query(s,a);
const pool={query,connect:async()=>postgresUrl?db.connect():({query,release(){}})};
const rid=crypto.randomUUID(),company=crypto.randomUUID(),uid=crypto.randomUUID(),foreign=crypto.randomUUID();
await query('INSERT INTO restaurants VALUES($1,$2)',[rid,company]);await query('INSERT INTO users VALUES($1)',[uid]);await migrateCashClosing(pool);await migrateCashClosing(pool);
let role='owner';const handler=createCashClosing(pool,async()=>({id:uid,company_id:company,role}));
async function call(body,method='POST',date=''){const req=Readable.from(body?[JSON.stringify(body)]:[]);req.url='/api/v1/cash-sessions'+(method==='GET'?'?restaurantId='+rid+(date?'&date='+date:''):'');req.method=method;req.headers={};let status,result;await handler(req,{writeHead(s){status=s;},end(s){result=JSON.parse(s);}});return {status,body:result};}
const draft=(action,amountCents,sessionId,reason='')=>({restaurantId:rid,requestKey:crypto.randomUUID(),action,amountCents,sessionId,reason});
try{
const open=draft('open',1000);const opened=await call(open);assert.equal(opened.status,200);const sid=opened.body.session.id;assert.equal((await call(open)).body.session.id,sid);assert.equal((await call(draft('open',0))).status,409);
role='waiter';assert.equal((await call(null,'GET')).status,403);role='owner';assert.equal((await call({...draft('open',0),restaurantId:foreign})).status,404);
for(const [mode,method,amount] of [['retail','cash',100],['trade','cash',300],['trade','card',900],['retail','mollie_delivery',648]]){const oid=crypto.randomUUID();await query('INSERT INTO orders VALUES($1,$2)',[oid,rid]);if(mode==='trade')await query('INSERT INTO pos_trade_sales VALUES($1)',[oid]);await query('INSERT INTO payments VALUES($1,$2,$3,$4)',[crypto.randomUUID(),oid,method,amount]);}
const dep=draft('deposit',200,sid,'Wechselgeld');assert.equal((await call(dep)).status,200);await call(dep);assert.equal((await call({...dep,amountCents:201})).status,409);
assert.equal((await call(draft('withdraw',2000,sid,'Bank'))).status,409);
assert.equal((await call(draft('withdraw',100,sid,'Bank'))).status,200);
const active=(await call(null,'GET')).body.sessions[0];assert.equal(active.expectedCents,1500);assert.equal(active.payments.length,4);assert.equal(active.movements.length,2);assert.match(active.reviewToken,/^[a-f0-9]{64}$/);const stale=draft('close',1500,sid);stale.reviewToken=active.reviewToken;const before=(await query('SELECT count(*) n FROM pos_cash_requests')).rows[0].n;const moved=await call(draft('deposit',1,sid,'Prüfstand geändert'));assert.equal(moved.status,200);assert.equal((await call(stale)).status,409);assert.equal((await query('SELECT closed_at FROM pos_cash_sessions WHERE id=$1',[sid])).rows[0].closed_at,null);assert.equal(Number((await query('SELECT count(*) n FROM pos_cash_requests')).rows[0].n),Number(before)+1);await call(draft('withdraw',1,sid,'Prüfstand wiederhergestellt'));const fresh=(await call(null,'GET')).body.sessions[0];assert.notEqual(fresh.reviewToken,active.reviewToken);
if(postgresUrl){const blocker=await db.connect();try{await blocker.query('BEGIN');const oid=crypto.randomUUID();await blocker.query('INSERT INTO orders VALUES($1,$2)',[oid,rid]);await blocker.query('INSERT INTO payments VALUES($1,$2,$3,$4)',[crypto.randomUUID(),oid,'card',1]);const competing=call({...draft('close',1500,sid),reviewToken:fresh.reviewToken});await blocker.query('COMMIT');assert.equal((await competing).status,409);assert.equal((await query('SELECT closed_at FROM pos_cash_sessions WHERE id=$1',[sid])).rows[0].closed_at,null);}finally{await blocker.query('ROLLBACK');blocker.release();}}
assert.equal((await call(draft('close',1400,sid))).status,400);const close={...draft('close',1400,sid,'Zähldifferenz'),reviewToken:(await call(null,'GET')).body.sessions[0].reviewToken};const closed=await call(close);assert.equal(closed.status,200);assert.equal(closed.body.session.differenceCents,-100);assert.deepEqual((await call(close)).body,closed.body);
assert.deepEqual(closed.body.session.payments.find(payment=>payment.method==='mollie_delivery'),{method:'mollie_delivery',mode:'retail',amount_cents:648});
assert.equal((await call(draft('deposit',100,sid,'Zu spät'))).status,409);
if(postgresUrl){const starts=await Promise.all(Array.from({length:5},()=>call(draft('open',0))));assert.equal(starts.filter(r=>r.status===200).length,1);assert.equal(starts.filter(r=>r.status===409).length,4);}else await call(draft('open',0));const report=(await call(null,'GET')).body.sessions.find(s=>s.id===sid);assert.ok(report.closed_at);assert.equal(report.expectedCents,1500);assert.equal(report.differenceCents,-100);
assert.deepEqual(report.payments,closed.body.session.payments);
const reportDay='2026-12-09';
await query("UPDATE pos_cash_sessions SET opened_at='2026-12-09 12:00+01',closed_at='2026-12-09 16:00+01' WHERE id=$1",[sid]);
await db.exec(`
  CREATE TABLE receipts(id uuid PRIMARY KEY,order_id uuid UNIQUE,receipt_number text,issued_at timestamptz);
  CREATE TABLE pos_delivery_refund_requests(id uuid PRIMARY KEY,order_id uuid,amount_cents integer,requested_at timestamptz,provider_status text,credit_receipt_id uuid);
  CREATE TABLE storefront_rewards(code text,restaurant_id uuid,redeemed_at timestamptz,redeemed_reward text,redeemed_value_cents integer);
`);
for (const [status,cents,hasCredit] of [['refunded',510,true],['refunded',620,false],['pending',900,false]]) {
  const oid=crypto.randomUUID(),credit=hasCredit?crypto.randomUUID():null;
  await query('INSERT INTO orders VALUES($1,$2)',[oid,rid]);
  await query("INSERT INTO receipts VALUES($1,$2,$3,'2026-12-09 12:15+01')",[crypto.randomUUID(),oid,'O-'+cents]);
  if(credit) await query("INSERT INTO receipts VALUES($1,NULL,'G-510','2026-12-09 15:00+01')",[credit]);
  await query("INSERT INTO pos_delivery_refund_requests VALUES($1,$2,$3,'2026-12-09 13:00+01',$4,$5)",[crypto.randomUUID(),oid,cents,status,credit]);
}
await query("INSERT INTO storefront_rewards VALUES('A',$1,'2026-12-09 14:00+01','Getränk',250),('B',$1,'2026-12-09 14:01+01','Altprämie',NULL)",[rid]);
const daily=(await call(null,'GET',reportDay)).body.sessions.find(v=>v.id===sid);
assert.deepEqual(daily.onlineRefunds.map(v=>[v.amount_cents,v.reversal_receipt_number]),[[620,null],[510,'G-510']]);
assert.deepEqual(daily.rewards.map(v=>v.value_cents),[250,null]);
assert.equal(daily.expectedCents,1500);
console.log('Cash closing database tests passed: scopes, permissions, replay, payment capture, reports, immutable closure.');
}finally{await db.close();if(admin){await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();}}
