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

export async function submitDeliveryRefund(db, {requestId, orderId, restaurantId, sessionHash}, {
  withPayment = withDeliveryRefundPayment,
  fetcher = fetch
} = {}) {
  const {company_id: companyId} = await shopActor(db, sessionHash);
  const scope = [requestId, orderId, restaurantId, companyId];
  const {rows: [request]} = await db.query(`SELECT q.* ${scopedRequest}`, scope);
  if (!request) return {state: 'not_found'};
  if (request.submission_started_at) return submissionState(request);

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
      if (!/^re_[A-Za-z0-9]+$/.test(refund.id ?? '') || refund.paymentId !== paymentId ||
          refund.metadata?.bringnessDeliveryRefund !== requestId || providerEuroCents(refund.amount) !== cents ||
          !refundStates.has(refund.status)) return {state: 'submission_unconfirmed'};

      await db.query(`UPDATE pos_delivery_refund_requests SET provider_refund_id=$2,provider_status=$3
        WHERE id=$1`, [requestId, refund.id, refund.status]);
      return {state: refund.status, refundId: refund.id};
    } catch {
      return {state: 'submission_unconfirmed'};
    }
  }, {fetcher}) ?? {state: 'not_found'};
}
