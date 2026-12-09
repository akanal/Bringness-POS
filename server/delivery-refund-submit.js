import {receiptLines} from './receipt-lines.js';
import {mollieFetch} from './mollie-request.js';
import {providerEuroCents} from './provider-money.js';
import {shopActor} from './shop-account.js';
import {withDeliveryRefundPayment} from './delivery-refund-limit.js';

const refundStates = new Set(['queued', 'pending', 'processing', 'refunded', 'failed', 'canceled']);
const scopedRequest = `FROM pos_delivery_refund_requests q
  JOIN orders o ON o.id=q.order_id JOIN restaurants r ON r.id=o.restaurant_id
  WHERE q.id=$1 AND o.id=$2 AND r.id=$3 AND r.company_id=$4`;

function submissionState(row) {
  if (row.provider_refund_id) return {state: row.provider_status, refundId: row.provider_refund_id};
  return {state: 'submission_unconfirmed'};
}

function matchesRefund(refund, request, paymentId) {
  try {
    return /^re_[A-Za-z0-9]+$/.test(refund?.id ?? '') && refund.paymentId === paymentId &&
      refund.metadata?.bringnessDeliveryRefund === request.id &&
      providerEuroCents(refund.amount) === request.amount_cents && refundStates.has(refund.status);
  } catch {
    return false;
  }
}

export async function reconcileDeliveryRefund(db, {requestId, orderId, restaurantId, sessionHash}, {
  withPayment = withDeliveryRefundPayment,
  fetcher = fetch
} = {}) {
  const {company_id: companyId} = await shopActor(db, sessionHash);
  const scope = [requestId, orderId, restaurantId, companyId];
  const {rows: [request]} = await db.query(`SELECT q.* ${scopedRequest}`, scope);
  if (!request) return {state: 'not_found'};
  if (!request.submission_started_at) return {state: 'reserved'};
  if (['refunded', 'failed', 'canceled'].includes(request.provider_status)) return submissionState(request);

  return await withPayment(db, {orderId, restaurantId, companyId}, async ({paymentId, headers}) => {
    const knownId = request.provider_refund_id;
    if (knownId && !/^re_[A-Za-z0-9]+$/.test(knownId)) throw Error('INVALID_REFUND_REFERENCE');
    const endpoint = 'https://api.mollie.com/v2/payments/'+paymentId+'/refunds';
    const response = await mollieFetch(endpoint+(knownId ? '/'+knownId : '?limit=50'), {headers}, fetcher);
    if (!response.ok) return submissionState(request);
    const data = await response.json();
    const matches = knownId ? [data].filter(refund => refund.id === knownId && matchesRefund(refund, request, paymentId))
      : (Array.isArray(data?._embedded?.refunds) ? data._embedded.refunds : [])
        .filter(refund => matchesRefund(refund, request, paymentId));
    if (matches.length !== 1) return submissionState(request);

    const [refund] = matches;
    const updated = await db.query(`UPDATE pos_delivery_refund_requests
      SET provider_refund_id=$2,provider_status=$3
      WHERE id=$1 AND provider_refund_id IS NOT DISTINCT FROM $4
      AND provider_status IS NOT DISTINCT FROM $5 RETURNING *`,
    [requestId, refund.id, refund.status, knownId, request.provider_status]);
    const current = updated.rows[0] ?? (await db.query(`SELECT q.* ${scopedRequest}`, scope)).rows[0];
    return current ? submissionState(current) : {state: 'not_found'};
  }, {fetcher}) ?? {state: 'not_found'};
}

export async function submitDeliveryRefund(db, {requestId, orderId, restaurantId, sessionHash}, {
  withPayment = withDeliveryRefundPayment,
  fetcher = fetch
} = {}) {
  const {company_id: companyId} = await shopActor(db, sessionHash);
  const scope = [requestId, orderId, restaurantId, companyId];
  const {rows: [request]} = await db.query(`SELECT q.* ${scopedRequest}`, scope);
  if (!request) return {state: 'not_found'};
  if (request.submission_started_at) return submissionState(request);
  const {rows: [original]} = await db.query(`SELECT o.total_cents, rc.sale_adjustment
    FROM orders o JOIN receipts rc ON rc.order_id=o.id
    WHERE o.id=$1 AND o.restaurant_id=$2 AND o.source IN ('web_delivery','web_pickup')`,
  [orderId, restaurantId]);
  if (!original || original.total_cents !== request.amount_cents) return {state: 'full_refund_required'};
  const {rows: items} = await db.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY id',[orderId]);
  const lines = receiptLines(items,original.sale_adjustment);
  if (!lines.length || lines.some(line=>line.mixedTax) ||
      lines.reduce((sum,line)=>sum+line.grossCents,0)!==request.amount_cents) return {state: 'receipt_review_required'};


  return await withPayment(db, {orderId, restaurantId, companyId}, async ({maxRefundCents, paymentId, headers}) => {
    if (request.amount_cents > maxRefundCents) return {state: 'limit_changed', maxRefundCents};
    const currentActor = await shopActor(db, sessionHash);
    if (currentActor.company_id !== companyId) throw Error('FORBIDDEN');
    const claim = await db.query(`UPDATE pos_delivery_refund_requests SET submission_started_at=clock_timestamp()
      WHERE id=(SELECT q.id ${scopedRequest}) AND submission_started_at IS NULL RETURNING id`, scope);
    if (!claim.rows.length) {
      const {rows: [current]} = await db.query(`SELECT q.* ${scopedRequest}`, scope);
      return current ? submissionState(current) : {state: 'not_found'};
    }

    try {
      const cents = request.amount_cents;
      const response = await mollieFetch('https://api.mollie.com/v2/payments/'+paymentId+'/refunds', {
        method: 'POST',
        headers: {...headers, 'content-type': 'application/json', 'idempotency-key': requestId},
        body: JSON.stringify({
          amount: {currency: 'EUR', value: Math.floor(cents / 100)+'.'+String(cents % 100).padStart(2, '0')},
          metadata: {bringnessDeliveryRefund: requestId}
        })
      }, fetcher);
      if (!response.ok) return {state: 'submission_unconfirmed'};
      const refund = await response.json();
      if (!matchesRefund(refund, request, paymentId)) return {state: 'submission_unconfirmed'};

      const saved = await db.query(`UPDATE pos_delivery_refund_requests SET provider_refund_id=$2,provider_status=$3
        WHERE id=$1 AND provider_refund_id IS NULL RETURNING *`, [requestId, refund.id, refund.status]);
      const current = saved.rows[0] ?? (await db.query(`SELECT q.* ${scopedRequest}`, scope)).rows[0];
      return current ? submissionState(current) : {state: 'submission_unconfirmed'};
    } catch {
      return {state: 'submission_unconfirmed'};
    }
  }, {fetcher}) ?? {state: 'not_found'};
}
