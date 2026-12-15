import {deliveryCommissionCents} from './delivery-commission.js';

const version = 'delivery-commission-v1';
const cents = value => {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('INVALID_DELIVERY_AMOUNT');
  return value;
};
const date = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new RangeError('INVALID_DELIVERY_DATE');
  }
  return new Date(value).toISOString();
};
const monthFormat = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Berlin', year:'numeric', month:'2-digit'});
export function deliveryCommissionMonth(paidAt) {
  const parts = monthFormat.formatToParts(new Date(date(paidAt)));
  return parts.find(p => p.type === 'year').value + '-' + parts.find(p => p.type === 'month').value;
}

// Only server-verified production delivery records may be passed here. Freeze
// this snapshot with the order, before payment. Settings changes cannot reprice it.
// Goods net is supplied by the existing tax calculation, excluding delivery,
// deposit and tips; never derive it by dividing the entire payment by one tax rate.
export function deliveryCommissionSnapshot({channel, mode, fulfilment, orderId, restaurantId, goodsNetCents, rateBps, revision}) {
  if (channel !== 'bringness-delivery' || mode !== 'live' || fulfilment !== 'delivery') {
    throw new RangeError('INELIGIBLE_DELIVERY_COMMISSION');
  }
  if (![orderId,restaurantId].every(id => typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) ||
      !Number.isSafeInteger(revision) || revision < 0) throw new RangeError('INVALID_DELIVERY_SNAPSHOT');
  return Object.freeze({version, channel, mode, fulfilment, orderId, restaurantId,
    currency:'EUR', basis:'goods-net-excluding-delivery-deposit-tips',
    goodsNetCents:cents(goodsNetCents), rateBps, revision,
    feeNetCents:deliveryCommissionCents(goodsNetCents,rateBps)});
}

function verifiedSnapshot(snapshot) {
  const expected = deliveryCommissionSnapshot(snapshot ?? {});
  if (Object.keys(expected).some(key => snapshot[key] !== expected[key])) throw new RangeError('INVALID_DELIVERY_SNAPSHOT');
  return expected;
}

// A target balance, not an instruction to charge a card. Callers must store
// provider-confirmed payment/refund events and deduplicate them transactionally.
// Comparing against the persisted collected amount makes retries and refunds
// converge without charging a second full fee. Unknown provider outcomes must
// be reconciled before using a new collection idempotency key.
export function deliveryCommissionBalance(snapshot, {
  status, method, paidAt, refundedGoodsNetCents = 0, collectedNetCents = 0
}) {
  const order = verifiedSnapshot(snapshot);
  if (!['unpaid','paid','cancelled'].includes(status) || !['online','cash'].includes(method)) {
    throw new RangeError('INVALID_DELIVERY_PAYMENT');
  }
  cents(refundedGoodsNetCents); cents(collectedNetCents);
  if (refundedGoodsNetCents > order.goodsNetCents || collectedNetCents > order.feeNetCents) {
    throw new RangeError('INVALID_DELIVERY_REFUND');
  }
  if (status === 'unpaid' && (refundedGoodsNetCents || collectedNetCents)) throw new RangeError('UNPAID_DELIVERY_BALANCE');
  const paid = status === 'paid';
  const targetNetCents = paid ? deliveryCommissionCents(order.goodsNetCents - refundedGoodsNetCents, order.rateBps) : 0;
  const deltaNetCents = targetNetCents - collectedNetCents;
  const period = paid || collectedNetCents ? deliveryCommissionMonth(paidAt) : null;
  return Object.freeze({orderId:order.orderId, restaurantId:order.restaurantId, currency:'EUR',
    targetNetCents, collectedNetCents, deltaNetCents, period,
    action:deltaNetCents < 0 ? 'credit' : deltaNetCents === 0 ? 'none' : method === 'cash' ? 'monthly' : 'online',
    method});
}

// Statement grouping only: never mixes merchants, excludes online collection,
// and keeps credits visible. A durable statement/collection adapter is required.
export function deliveryCashStatement(restaurantId, period, balances) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || !Array.isArray(balances)) throw new RangeError('INVALID_DELIVERY_STATEMENT');
  const seen = new Set();
  let due = 0n, credit = 0n;
  const lines = [];
  for (const balance of balances) {
    if (balance.restaurantId !== restaurantId || balance.period !== period || balance.method !== 'cash') continue;
    if (seen.has(balance.orderId)) throw new RangeError('DUPLICATE_DELIVERY_ORDER');
    seen.add(balance.orderId);
    if (!Number.isSafeInteger(balance.deltaNetCents)) throw new RangeError('INVALID_DELIVERY_BALANCE');
    if (balance.deltaNetCents === 0) continue;
    lines.push(Object.freeze({...balance}));
    if (balance.deltaNetCents > 0) due += BigInt(balance.deltaNetCents);
    else credit -= BigInt(balance.deltaNetCents);
  }
  if (due > BigInt(Number.MAX_SAFE_INTEGER) || credit > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('DELIVERY_STATEMENT_OVERFLOW');
  return Object.freeze({restaurantId,period,currency:'EUR',lines:Object.freeze(lines),
    dueNetCents:Number(due),creditNetCents:Number(credit),balanceNetCents:Number(due-credit)});
}
