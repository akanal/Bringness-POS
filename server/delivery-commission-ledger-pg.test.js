import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {PGlite} from '@electric-sql/pglite';
import pg from 'pg';
import {deliveryCommissionSnapshot} from './delivery-commission-core.js';
import {migrateDeliveryCommission} from './delivery-commission.js';
import {migrateDeliveryCommissionLedger,freezeDeliveryCommission,freezeConfiguredDeliveryCommission,
  recordDeliveryCommissionEvent as record,closeDeliveryCashStatement as closeStatement,
  prepareDeliveryCommissionCollection as prepare,resolveDeliveryCommissionCollection as resolve} from './delivery-commission-ledger.js';

const restaurantId='10000000-0000-4000-8000-000000000001';
const otherId='10000000-0000-4000-8000-000000000002';
async function fixture() {
  let pool,cleanup;
  const url=process.env.DELIVERY_COMMISSION_TEST_DATABASE_URL;
  if (url) {
    const root=new pg.Pool({connectionString:url}),schema='delivery_test_'+randomUUID().replaceAll('-','');
    await root.query('CREATE SCHEMA '+schema);
    pool=new pg.Pool({connectionString:url,options:'-c search_path='+schema});
    cleanup=async()=>{await pool.end();await root.query('DROP SCHEMA '+schema+' CASCADE');await root.end();};
  } else {
    const db=new PGlite();
    pool={query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release(){}})};
    cleanup=()=>db.close();
  }
  await migrateDeliveryCommission(pool);
  await migrateDeliveryCommissionLedger(pool);await migrateDeliveryCommissionLedger(pool);
  const periods=(await pool.query(`SELECT
    to_char(transaction_timestamp() AT TIME ZONE 'Europe/Berlin','YYYY-MM') AS current,
    to_char((transaction_timestamp() AT TIME ZONE 'Europe/Berlin')-interval '2 months','YYYY-MM') AS first,
    to_char((transaction_timestamp() AT TIME ZONE 'Europe/Berlin')-interval '1 month','YYYY-MM') AS second`)).rows[0];
  async function create({method='online',rateBps=500,merchant=restaurantId,id=randomUUID(),configured=false}={}) {
    const order={channel:'bringness-delivery',mode:'live',fulfilment:'delivery',restaurantId:merchant,orderId:id,goodsNetCents:10000};
    const snapshot=deliveryCommissionSnapshot({...order,rateBps,revision:0});
    const paymentReference=method==='cash'?'cash:'+id:'pay_'+id;
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      if(configured)await freezeConfiguredDeliveryCommission(db,{order,method,paymentReference});
      else await freezeDeliveryCommission(db,{snapshot,method,paymentReference});
      await db.query('COMMIT');
    }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
    return {restaurantId:merchant,orderId:id,paymentReference,snapshot};
  }
  const event=(order,kind='paid',extra={})=>({...order,event:{id:randomUUID(),paymentReference:order.paymentReference,kind,
    ...(kind==='paid'?{paidAt:'2026-01-15T12:00:00Z'}:{}),...extra}});
  return {pool,cleanup,create,event,periods};
}

test('durable snapshots, zero policy, event replay, merchant binding and rollback',async()=>{
  const f=await fixture();
  try{
    await f.pool.query('UPDATE delivery_commission_setting SET rate_bps=1500');
    const zero=await f.create({configured:true});
    assert.equal((await record(f.pool,f.event(zero))).targetNetCents,0);
    assert.equal(await prepare(f.pool,zero),null);
    await f.pool.query('UPDATE delivery_commission_setting SET revision=1');
    assert.equal((await f.create({configured:true,id:zero.orderId})).orderId,zero.orderId);
    assert.equal((await f.pool.query('SELECT snapshot FROM delivery_commission_orders WHERE order_id=$1',[zero.orderId])).rows[0].snapshot.revision,0);
    assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM delivery_commission_entries')).rows[0].n,0);
    const order=await f.create(),paid=f.event(order);
    assert.equal((await record(f.pool,paid)).changeNetCents,500);
    assert.equal((await record(f.pool,paid)).replay,true);
    const coldPool={connect:f.pool.connect.bind(f.pool)};
    assert.equal((await record(coldPool,paid)).replay,true);
    await assert.rejects(record(f.pool,{...paid,event:{...paid.event,kind:'cancelled'}}),/EVENT_CONFLICT/);
    await f.create({merchant:otherId});
    await assert.rejects(record(f.pool,{...paid,restaurantId:otherId}),/ORDER_NOT_FOUND/);
    await assert.rejects(record(f.pool,{...paid,event:{...paid.event,id:randomUUID(),paymentReference:'wrong'}}),/PAYMENT_MISMATCH/);
    assert.equal((await record(f.pool,f.event(order))).changeNetCents,0);
    await assert.rejects(record(f.pool,f.event(order,'refund',{refundedGoodsNetCents:10001})),/REFUND/);
    assert.equal(Number((await f.pool.query('SELECT target_net_cents FROM delivery_commission_orders WHERE order_id=$1',[order.orderId])).rows[0].target_net_cents),500);
    // Same order cannot be reinitialized under another rate or merchant.
    await assert.rejects(f.create({id:order.orderId,rateBps:900}),/ORDER_CONFLICT/);
    await assert.rejects(f.create({id:order.orderId,merchant:otherId}),/ORDER_CONFLICT|duplicate key/);
    assert.equal((await record(f.pool,f.event(order,'refund',{refundedGoodsNetCents:4000}))).changeNetCents,-200);
    await assert.rejects(record(f.pool,f.event(order,'refund',{refundedGoodsNetCents:3000})),/REFUND_STATE_CONFLICT/);
    assert.equal((await record(f.pool,f.event(order,'cancelled'))).changeNetCents,-300);
    await assert.rejects(record(f.pool,f.event(order)),/PAYMENT_STATE_CONFLICT/);
    assert.equal((await f.pool.query('SELECT sum(amount_net_cents)::int AS total FROM delivery_commission_entries WHERE order_id=$1',[order.orderId])).rows[0].total,0);
    // A failed entry write rolls back both the event and the order state.
    const rollback=await f.create(),request=f.event(rollback);
    await f.pool.query('ALTER TABLE delivery_commission_entries ADD CONSTRAINT force_test_rollback CHECK(amount_net_cents<0) NOT VALID');
    await assert.rejects(record(f.pool,request),/force_test_rollback/);
    assert.equal((await f.pool.query('SELECT status FROM delivery_commission_orders WHERE order_id=$1',[rollback.orderId])).rows[0].status,'unpaid');
    assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM delivery_commission_events WHERE event_id=$1',[request.event.id])).rows[0].n,0);
    await f.pool.query('ALTER TABLE delivery_commission_entries DROP CONSTRAINT force_test_rollback');
    assert.equal((await record(f.pool,request)).changeNetCents,500);
  }finally{await f.cleanup();}
});

test('database close and reopen preserve event replay and uncertain operation identity',{skip:!!process.env.DELIVERY_COMMISSION_TEST_DATABASE_URL},async()=>{
  const directory=await mkdtemp(join(tmpdir(),'delivery-commission-'));
  let db;
  try{
    db=new PGlite(directory);
    const makePool=()=>({query:db.query.bind(db),connect:async()=>({query:db.query.bind(db),release(){}})});
    let pool=makePool();await migrateDeliveryCommissionLedger(pool);
    const orderId=randomUUID(),paymentReference='pay_'+orderId;
    const snapshot=deliveryCommissionSnapshot({channel:'bringness-delivery',mode:'live',fulfilment:'delivery',restaurantId,orderId,goodsNetCents:10000,rateBps:500,revision:0});
    await db.query('BEGIN');await freezeDeliveryCommission(db,{snapshot,method:'online',paymentReference});await db.query('COMMIT');
    const request={restaurantId,orderId,event:{id:'persisted-paid',kind:'paid',paymentReference,paidAt:'2026-01-15T12:00:00Z'}};
    await record(pool,request);const operation=await prepare(pool,{restaurantId,orderId});
    await resolve(pool,{restaurantId,orderId,collectionId:operation.id,proof:null});
    await db.close();db=new PGlite(directory);pool=makePool();
    assert.equal((await record(pool,request)).replay,true);
    const restored=await prepare(pool,{restaurantId,orderId});
    assert.equal(restored.id,operation.id);assert.equal(restored.state,'unknown');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM delivery_commission_entries')).rows[0].n,1);
  }finally{if(db)await db.close();await rm(directory,{recursive:true,force:true});}
});

test('closed cash statement replay and later cancellation credit never rewrite the first document',async()=>{
  const f=await fixture();
  try{
    const cash=await f.create({method:'cash'}),online=await f.create(),other=await f.create({method:'cash',merchant:otherId});
    for(const order of [cash,online,other])await record(f.pool,f.event(order));
    await f.pool.query('UPDATE delivery_commission_entries SET booking_month=$1',[f.periods.first]);
    const first=await closeStatement(f.pool,{restaurantId,period:f.periods.first});
    assert.equal(first.balanceNetCents,500);assert.equal(first.lines.length,1);
    assert.equal(first.lines[0].orderId,cash.orderId);
    assert.equal((await closeStatement(f.pool,{restaurantId,period:f.periods.first})).replay,true);
    await record(f.pool,f.event(cash,'cancelled'));
    await f.pool.query('UPDATE delivery_commission_entries SET booking_month=$1 WHERE statement_id IS NULL AND amount_net_cents<0',[f.periods.second]);
    const again=await closeStatement(f.pool,{restaurantId,period:f.periods.first});
    assert.equal(again.id,first.id);assert.equal(again.balanceNetCents,500);
    const credit=await closeStatement(f.pool,{restaurantId,period:f.periods.second});
    assert.equal(credit.balanceNetCents,-500);assert.equal(credit.lines.length,1);
    assert.equal(credit.lines[0].orderId,cash.orderId);
    assert.equal(credit.lines[0].originalStatementId,first.id);
    await assert.rejects(closeStatement(f.pool,{restaurantId,period:f.periods.current}),/PERIOD_NOT_CLOSED/);
    await assert.rejects(prepare(f.pool,cash),/MONTHLY_CASH_ONLY/);
  }finally{await f.cleanup();}
});

test('unknown online collection retains one key; exact proof and refund credit converge after restart',async()=>{
  const f=await fixture();
  try{
    const order=await f.create();await record(f.pool,f.event(order));
    const operation=await prepare(f.pool,order);
    assert.equal(Number(operation.amount_net_cents),500);assert.equal(operation.direction,'charge');
    await resolve(f.pool,{...order,collectionId:operation.id,proof:null});
    assert.equal((await prepare(f.pool,order)).id,operation.id);
    assert.equal((await prepare(f.pool,order)).state,'unknown');
    const proof={mode:'live',currency:'EUR',restaurantId,paymentReference:order.paymentReference,
      idempotencyKey:operation.id,direction:'charge',amountNetCents:500,providerReference:'fee_first'};
    for(const change of [{mode:'test'},{currency:'USD'},{restaurantId:otherId},{amountNetCents:501},{direction:'credit'},{idempotencyKey:randomUUID()},{paymentReference:'wrong'}])
      await assert.rejects(resolve(f.pool,{...order,collectionId:operation.id,proof:{...proof,...change}}),/PROOF_MISMATCH/);
    assert.equal((await resolve(f.pool,{...order,collectionId:operation.id,proof})).replay,false);
    assert.equal((await resolve(f.pool,{...order,collectionId:operation.id,proof})).replay,true);
    assert.equal(await prepare(f.pool,order),null);
    await record(f.pool,f.event(order,'refund',{refundedGoodsNetCents:4000}));
    const credit=await prepare(f.pool,order);
    assert.equal(credit.direction,'credit');assert.equal(Number(credit.amount_net_cents),200);
    await resolve(f.pool,{...order,collectionId:credit.id,proof:{...proof,idempotencyKey:credit.id,direction:'credit',amountNetCents:200,providerReference:'fee_credit'}});
    assert.equal(await prepare(f.pool,order),null);
    const row=(await f.pool.query('SELECT collected_net_cents FROM delivery_commission_orders WHERE order_id=$1',[order.orderId])).rows[0];
    assert.equal(Number(row.collected_net_cents),300);
  }finally{await f.cleanup();}
});

test('refund arriving during uncertain charge waits for reconciliation and creates a credit',async()=>{
  const f=await fixture();
  try{
    const order=await f.create();await record(f.pool,f.event(order));
    const pending=await prepare(f.pool,order);
    await record(f.pool,f.event(order,'cancelled'));
    assert.equal((await prepare(f.pool,order)).id,pending.id);
    await resolve(f.pool,{...order,collectionId:pending.id,proof:{mode:'live',currency:'EUR',restaurantId,
      paymentReference:order.paymentReference,idempotencyKey:pending.id,direction:'charge',amountNetCents:500,providerReference:'late_charge'}});
    const credit=await prepare(f.pool,order);assert.equal(credit.direction,'credit');assert.equal(Number(credit.amount_net_cents),500);
  }finally{await f.cleanup();}
});

test('PostgreSQL concurrent event and collection retries produce one accrual and one operation',{skip:!process.env.DELIVERY_COMMISSION_TEST_DATABASE_URL},async()=>{
  const f=await fixture();
  try{
    const order=await f.create(),paid=f.event(order);
    const results=await Promise.all([record(f.pool,paid),record(f.pool,paid)]);
    assert.equal(results.filter(r=>!r.replay).length,1);
    const operations=await Promise.all([prepare(f.pool,order),prepare(f.pool,order)]);
    assert.equal(operations[0].id,operations[1].id);
    assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM delivery_commission_entries')).rows[0].n,1);
  }finally{await f.cleanup();}
});
