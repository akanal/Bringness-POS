import {validateDeliveryPayment} from './delivery-checkout.js';
import {withMerchantToken} from './center-mollie-merchant.js';
import {molliePaymentReadUrl} from './center-mollie-mode.js';
import {mollieFetch} from './mollie-request.js';
import {providerEuroCents} from './provider-money.js';

export function deliveryRefundLimit(payment, attempt) {
  validateDeliveryPayment(payment, attempt);
  if (payment.status !== 'paid' || !payment.amountRemaining ||
      (payment.amountChargedBack && providerEuroCents(payment.amountChargedBack) > 0)) return 0;
  const refunded = payment.amountRefunded ? providerEuroCents(payment.amountRefunded) : 0;
  const remaining = providerEuroCents(payment.amountRemaining);
  return Math.max(0, Math.min(remaining, attempt.total_cents - refunded));
}

export async function withDeliveryRefundPayment(db, {orderId, restaurantId, companyId}, operation, {
  withToken = withMerchantToken, fetcher = fetch
} = {}) {
  const {rows} = await db.query(`SELECT t.* FROM pos_delivery_checkout_tests t
    JOIN orders o ON o.id=t.order_id AND o.restaurant_id=t.restaurant_id
    JOIN restaurants r ON r.id=o.restaurant_id
    WHERE o.id=$1 AND r.id=$2 AND r.company_id=$3 AND t.payment_mode='live'
      AND o.source IN ('web_delivery','web_pickup')
      AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id=o.id
        AND p.method='mollie_delivery' AND p.amount_cents=t.total_cents)`,
  [orderId, restaurantId, companyId]);
  if (rows.length !== 1 || !/^tr_[A-Za-z0-9]+$/.test(rows[0].payment_id ?? '')) return null;
  const attempt = rows[0];
  return withToken(db, restaurantId, async (token, envelope) => {
    const {rows: credentials} = await db.query(`SELECT 1 FROM center_mollie_credentials
      WHERE restaurant_id=$1 AND token_envelope=$2 AND organization_id=$3 AND profile_id=$4`,
    [restaurantId, envelope, attempt.organization_id, attempt.profile_id]);
    if (credentials.length !== 1) throw Error('DELIVERY_MERCHANT_CHANGED');
    const headers = {authorization: 'Bearer '+token, accept: 'application/json'};
    const response = await mollieFetch(molliePaymentReadUrl('/v2/payments/'+attempt.payment_id, 'live'), {
      headers
    }, fetcher);
    if (!response.ok) throw Error('DELIVERY_PAYMENT_READ_FAILED');
    const maxRefundCents = deliveryRefundLimit(await response.json(), attempt);
    return operation({maxRefundCents, paymentId: attempt.payment_id, headers});
  });
}

export function readDeliveryRefundLimit(db, scope) {
  return withDeliveryRefundPayment(db, scope, ({maxRefundCents}) => maxRefundCents);
}
