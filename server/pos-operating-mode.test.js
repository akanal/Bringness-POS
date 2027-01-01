import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {requireNewPosPayment,migratePosOperatingMode} from './pos-operating-mode.js';
import {createPaymentCheckout} from './payment-checkout.js';
import {createTableSettlement} from './table-settlement.js';
import {createPartialSettlement} from './partial-settlement.js';
const id='11111111-1111-4111-8111-111111111111',product='22222222-2222-4222-8222-222222222222';
const actor={id,company_id:id,role:'owner'};
const direct={requestKey:id,restaurantId:id,items:[{productId:product,qty:1}],payments:[{method:'cash',amountCents:100}]};
const table={requestKey:id,tableId:id,orderIds:[id],expectedTotalCents:100,paymentMethod:'cash'};
const partial={requestKey:id,tableId:id,expectedRemainingCents:100,amountCents:50,paymentMethod:'cash'};
const rows=(...r)=>({rows:r,rowCount:r.length});
function fixture(mode,replay=null){const calls=[];const db={async query(sql,params){calls.push([sql,params]);if(/FROM sessions/.test(sql))return rows(actor);if(sql==='BEGIN'||sql==='ROLLBACK'||sql==='COMMIT'||sql.includes('pg_advisory_xact_lock'))return rows();if(sql.includes('AS mode'))return rows({mode});if(sql.includes('SELECT id FROM restaurants'))return rows({id});if(sql.includes('FROM dining_tables'))return rows({id,restaurant_id:id});if(replay&&sql.includes('FROM '+replay.table))return rows({fingerprint:replay.fingerprint,response:{status:'paid',requestKey:id}});if(/FROM (pos_checkout_requests|pos_terminal_attempts|pos_table_settlements|pos_partial_requests)/.test(sql))return rows();throw Error('Unexpected query: '+sql);},release(){}};return {calls,db,pool:{query:(...args)=>db.query(...args),connect:async()=>db}};}
async function call(handler,path,data){const req=Readable.from([Buffer.from(JSON.stringify(data))]);Object.assign(req,{url:path,method:'POST',headers:{authorization:'Bearer fixture'}});const res={writeHead(status){this.status=status},end(raw){this.body=JSON.parse(raw)}};await handler(req,res);return res;}

test('additive draft migration has no backfill or default activation',async()=>{const sql=[];await migratePosOperatingMode({query:async s=>sql.push(s)});assert.equal(sql.length,1);assert.match(sql[0],/ADD COLUMN IF NOT EXISTS/);assert.doesNotMatch(sql[0],/\b(?:UPDATE|DELETE|INSERT)\b/i);assert.match(sql[0],/operational_call boolean NOT NULL DEFAULT false/)});
test('explicit modes fail closed; an unknown store cannot be treated as legacy',async()=>{for(const mode of ['call_only','fiscal_pending','unknown',undefined]){const {db,calls}=fixture(mode);await assert.rejects(requireNewPosPayment(db,id,id),e=>e.status===409&&e.code==='POS_FISCAL_LOCKED');assert.deepEqual(calls[0][1],[id,id]);assert.match(calls[0][0],/FOR SHARE OF r/)}await assert.rejects(requireNewPosPayment({query:async()=>rows()},id,id),e=>e.status===404);await requireNewPosPayment(fixture(null).db,id,id)});
test('direct, full-table and partial payments reject a new write before financial side effects',async()=>{for(const mode of ['call_only','fiscal_pending']){for(const [factory,path,data] of [[createPaymentCheckout,'/api/v1/orders/checkout',direct],[createTableSettlement,'/api/v1/tables/settle',table],[createPartialSettlement,'/api/v1/tables/partial',partial]]){const {pool,calls}=fixture(mode);const res=await call(factory(pool),path,data);assert.equal(res.status,409,`${mode} ${path}: ${JSON.stringify(res.body)}`);assert.match(res.body.error,/gesperrt|TSE-Freigabe/);assert.equal(calls.at(-1)[0],'ROLLBACK');assert.ok(calls.some(([s])=>s.includes('AS mode')));assert.ok(!calls.some(([s])=>/\b(INSERT|UPDATE)\s+(INTO\s+)?(?:payments|receipts|orders)\b/i.test(s)))}}});

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
test('already confirmed payments replay without new sale or mode approval',async()=>{
 const cases=[
  [createPaymentCheckout,'/api/v1/orders/checkout',direct,'pos_checkout_requests',hash({restaurantId:id,items:direct.items,payments:direct.payments,receiptEmail:''})],
  [createTableSettlement,'/api/v1/tables/settle',table,'pos_table_settlements',hash({tableId:id,orderIds:[id],total:100,method:'cash'})],
  [createPartialSettlement,'/api/v1/tables/partial',partial,'pos_partial_requests',hash({tableId:id,expectedRemainingCents:100,items:null,amountCents:50,method:'cash'})]
 ];
 for(const [factory,path,data,table,fingerprint] of cases){const {pool,calls}=fixture('call_only',{table,fingerprint});const res=await call(factory(pool),path,data);assert.equal(res.status,200,path);assert.equal(res.body.replayed,true);assert.ok(!calls.some(([s])=>s.includes('AS mode')));assert.equal(calls.at(-1)[0],'COMMIT');}
});
test('unconfirmed status lookup remains read-only and available in locked mode',async()=>{const {pool,calls}=fixture('call_only');const res=await call(createPaymentCheckout(pool),'/api/v1/orders/checkout/status',direct);assert.equal(res.status,200);assert.equal(res.body.status,'unconfirmed');assert.ok(!calls.some(([s])=>s.includes('AS mode')));assert.equal(calls.at(-1)[0],'COMMIT')});
test('card terminal is never contacted to collect a new payment while locked',async()=>{const {pool,calls}=fixture('call_only');const terminal=new Proxy({},{get(){assert.fail('Terminal was contacted before the fiscal lock')}});const res=await call(createPaymentCheckout(pool,()=>terminal),'/api/v1/orders/checkout',{...direct,payments:[{method:'card',amountCents:100}]});assert.equal(res.status,409);assert.match(res.body.error,/Rufbetrieb/);assert.equal(calls.at(-1)[0],'ROLLBACK')});
