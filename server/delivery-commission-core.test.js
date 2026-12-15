import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryCommissionSnapshot as snapshot, deliveryCommissionBalance as balance,
  deliveryCommissionMonth as month, deliveryCashStatement as statement} from './delivery-commission-core.js';

const restaurantId='10000000-0000-4000-8000-000000000001';
const orderId='20000000-0000-4000-8000-000000000001';
const input={channel:'bringness-delivery',mode:'live',fulfilment:'delivery',restaurantId,orderId,goodsNetCents:10000,rateBps:500,revision:1};
const payment={status:'paid',method:'online',paidAt:'2026-12-15T12:00:00Z'};

test('zero percent never requests collection, including cash',()=>{
  const order=snapshot({...input,rateBps:0});
  for(const method of ['online','cash']){
    const result=balance(order,{...payment,method});
    assert.equal(result.action,'none'); assert.equal(result.deltaNetCents,0);
  }
});
test('snapshot preserves rate and rejects other sales and modified amounts',()=>{
  const order=snapshot(input);
  assert.ok(Object.isFrozen(order)); assert.equal(order.feeNetCents,500);
  for(const change of [{mode:'test'},{channel:'pos'},{channel:'marketplace'},{channel:'save-taste'},{channel:'ai'},{fulfilment:'pickup'}])
    assert.throws(()=>snapshot({...input,...change}));
  for(const change of [{feeNetCents:900},{currency:'USD'},{version:'other'},{rateBps:900}])
    assert.throws(()=>balance({...order,...change},payment));
  assert.equal(snapshot({...input,rateBps:1000,revision:2}).feeNetCents,1000);
  assert.equal(balance(order,payment).targetNetCents,500);
});
test('only paid orders accrue; online and cash scheduling remain separate',()=>{
  const order=snapshot(input);
  assert.equal(balance(order,{status:'unpaid',method:'cash'}).action,'none');
  assert.equal(balance(order,{...payment,status:'cancelled'}).action,'none');
  assert.equal(balance(order,payment).action,'online');
  assert.equal(balance(order,{...payment,method:'cash'}).action,'monthly');
  assert.equal(balance(order,{...payment,collectedNetCents:500}).action,'none');
  assert.throws(()=>balance(order,{...payment,status:'unpaid',collectedNetCents:1}));
  assert.throws(()=>balance(order,{...payment,paidAt:undefined}));
});
test('partial and full refunds converge from persisted collected balances',()=>{
  const order=snapshot(input);
  const partial=balance(order,{...payment,refundedGoodsNetCents:4000,collectedNetCents:500});
  assert.equal(partial.action,'credit');assert.equal(partial.deltaNetCents,-200);
  assert.equal(balance(order,{...payment,refundedGoodsNetCents:4000,collectedNetCents:300}).action,'none');
  assert.equal(balance(order,{...payment,refundedGoodsNetCents:10000,collectedNetCents:300}).deltaNetCents,-300);
  assert.equal(balance(order,{...payment,status:'cancelled',collectedNetCents:500}).deltaNetCents,-500);
  assert.throws(()=>balance(order,{...payment,refundedGoodsNetCents:10001}));
  assert.throws(()=>balance(order,{...payment,collectedNetCents:501}));
});
test('cent rounding remains consistent across many refund increments',()=>{
  const order=snapshot({...input,goodsNetCents:99});
  let collected=order.feeNetCents,credits=0;
  assert.equal(collected,5);
  for(let refunded=1;refunded<=99;refunded++){
    const result=balance(order,{...payment,refundedGoodsNetCents:refunded,collectedNetCents:collected});
    credits-=result.deltaNetCents; collected+=result.deltaNetCents;
  }
  assert.equal(credits,5);assert.equal(collected,0);
});
test('cash statements use Berlin payment month and isolate restaurants',()=>{
  assert.equal(month('2026-12-31T23:30:00Z'),'2027-01');
  assert.equal(month('2026-06-30T22:30:00Z'),'2026-07');
  assert.throws(()=>month('2026-12-31T23:30:00'));
  const cash=balance(snapshot(input),{...payment,method:'cash'});
  const credit=balance(snapshot({...input,orderId:'20000000-0000-4000-8000-000000000002'}),
    {...payment,method:'cash',status:'cancelled',collectedNetCents:500});
  const report=statement(restaurantId,'2026-12',[cash,credit,balance(snapshot(input),payment),{...cash,restaurantId:'other'},{...cash,period:'2026-11'}]);
  assert.equal(report.lines.length,2);assert.equal(report.dueNetCents,500);
  assert.equal(report.creditNetCents,500);assert.equal(report.balanceNetCents,0);
  assert.throws(()=>statement(restaurantId,'2026-12',[cash,cash]));
  assert.throws(()=>statement(restaurantId,'2026-13',[]));
});
