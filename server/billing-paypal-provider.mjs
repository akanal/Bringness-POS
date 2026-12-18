// Bringness-owned subscriptions only. This module never activates an entitlement.
// Persistence, checkout claims and accounting must bind all expected values before use.
const subscriptionId = /^I-[A-Z0-9]{6,40}$/;
const planId = /^P-[A-Z0-9]{6,40}$/;
const requestId = /^[a-zA-Z0-9:-]{1,108}$/;
export function paypalBillingConfiguration(env = process.env) {
  if (!['sandbox', 'live'].includes(env.BILLING_PAYPAL_MODE)) return null;
  if (!env.BILLING_PAYPAL_CLIENT_ID || !env.BILLING_PAYPAL_CLIENT_SECRET || !env.BILLING_PAYPAL_WEBHOOK_ID) return null;
  return {mode: env.BILLING_PAYPAL_MODE, clientId: env.BILLING_PAYPAL_CLIENT_ID,
    secret: env.BILLING_PAYPAL_CLIENT_SECRET, webhookId: env.BILLING_PAYPAL_WEBHOOK_ID,
    origin: env.BILLING_PAYPAL_MODE === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'};
}
function cents(money) {
  if (money?.currency_code !== 'EUR' || !/^(0|[1-9][0-9]*)\.[0-9]{2}$/.test(money.value || '')) throw Error('PAYPAL_AMOUNT_INVALID');
  const [whole, fraction] = money.value.split('.');
  const value = Number(whole) * 100 + Number(fraction);
  if (!Number.isSafeInteger(value)) throw Error('PAYPAL_AMOUNT_INVALID');
  return value;
}
function trustedReturn(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !['bringness.de', 'bringness-pos.de'].includes(url.hostname)) throw Error('PAYPAL_RETURN_URL_INVALID');
  return url.href;
}
export function validatePaypalSubscriptionPlan(plan, expected) {
  if (!expected || !planId.test(expected.planId || '') || plan?.id !== expected.planId || plan.status !== 'ACTIVE' ||
      !Number.isSafeInteger(expected.amountCents) || expected.amountCents <= 0) return false;
  // No trial/free/setup cycles or automatic debt capture: compare the full approved schedule.
  const cycles = plan.billing_cycles;
  if (!Array.isArray(cycles) || cycles.length !== 1) return false;
  const cycle = cycles[0];
  try {
    return cycle.tenure_type === 'REGULAR' && cycle.sequence === 1 && cycle.total_cycles === 0 &&
      cycle.frequency?.interval_unit === 'MONTH' && cycle.frequency.interval_count === 1 &&
      cents(cycle.pricing_scheme?.fixed_price) === expected.amountCents && !plan.taxes &&
      (!plan.payment_preferences?.setup_fee || cents(plan.payment_preferences.setup_fee) === 0) &&
      plan.payment_preferences?.auto_bill_outstanding === false;
  } catch { return false; }
}
export function paypalSubscriptionMatches(subscription, expected) {
  return Boolean(expected && subscriptionId.test(expected.subscriptionId || '') &&
    subscription?.id === expected.subscriptionId && subscription.plan_id === expected.planId &&
    subscription.custom_id === expected.checkoutId && subscription.quantity === '1' &&
    subscription.status === 'ACTIVE' && !subscription.plan_overridden);
}
// A subscription ACTIVE event or browser return is never evidence of a paid period.
export function paypalTransactionMatches(transaction, expected) {
  try {
    return typeof transaction?.id === 'string' && /^[A-Z0-9]{6,64}$/.test(transaction.id) &&
      transaction.status === 'COMPLETED' && cents(transaction.amount_with_breakdown?.gross_amount) === expected.amountCents &&
      Number.isFinite(Date.parse(transaction.time));
  } catch { return false; }
}
export function createPaypalBillingProvider(config, fetcher = fetch) {
  if (!config || !['sandbox', 'live'].includes(config.mode) || config.origin !== (config.mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com')) throw Error('PAYPAL_NOT_CONFIGURED');
  async function token() {
    const response = await fetcher(config.origin + '/v1/oauth2/token', {method: 'POST', redirect: 'error',
      headers: {authorization: 'Basic ' + Buffer.from(config.clientId + ':' + config.secret).toString('base64'), 'content-type': 'application/x-www-form-urlencoded'},
      body: 'grant_type=client_credentials', signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('PAYPAL_AUTH_FAILED');
    const data = await response.json();
    if (typeof data.access_token !== 'string' || !data.access_token || data.token_type?.toLowerCase() !== 'bearer') throw Error('PAYPAL_AUTH_INVALID');
    return data.access_token;
  }
  async function call(path, body, key) {
    const response = await fetcher(config.origin + path, {method: body ? 'POST' : 'GET', redirect: 'error',
      headers: {authorization: 'Bearer ' + await token(), 'content-type': 'application/json', ...(key ? {'PayPal-Request-Id': key} : {})},
      ...(body ? {body: JSON.stringify(body)} : {}), signal: AbortSignal.timeout(15000)});
    // Never log provider bodies, authorization headers or credentials.
    if (!response.ok) throw Error('PAYPAL_REQUEST_UNCONFIRMED');
    return response.status === 204 ? {} : response.json();
  }
  return {
    async createSubscription(expected, returnUrl, cancelUrl) {
      if (!requestId.test(expected.checkoutId || '')) throw Error('PAYPAL_CHECKOUT_ID_INVALID');
      returnUrl = trustedReturn(returnUrl); cancelUrl = trustedReturn(cancelUrl);
      if (!planId.test(expected.planId || '')) throw Error('PAYPAL_PLAN_INVALID');
      const plan = await call('/v1/billing/plans/' + expected.planId);
      if (!validatePaypalSubscriptionPlan(plan, expected)) throw Error('PAYPAL_PLAN_MISMATCH');
      const result = await call('/v1/billing/subscriptions', {plan_id: expected.planId, quantity: '1', custom_id: expected.checkoutId,
        application_context: {brand_name: 'Bringness', shipping_preference: 'NO_SHIPPING', user_action: 'SUBSCRIBE_NOW', return_url: returnUrl, cancel_url: cancelUrl}}, expected.checkoutId);
      if (!subscriptionId.test(result.id || '') || result.plan_id !== expected.planId || result.custom_id !== expected.checkoutId || result.status !== 'APPROVAL_PENDING') throw Error('PAYPAL_SUBSCRIPTION_MISMATCH');
      const approve = result.links?.filter(link => link.rel === 'approve');
      if (approve?.length !== 1) throw Error('PAYPAL_APPROVAL_MISSING');
      const url = new URL(approve[0].href), host = config.mode === 'live' ? 'www.paypal.com' : 'www.sandbox.paypal.com';
      if (url.protocol !== 'https:' || url.hostname !== host || url.username || url.password || url.port) throw Error('PAYPAL_APPROVAL_INVALID');
      return {subscriptionId: result.id, approvalUrl: url.href, mode: config.mode};
    },
    async readSubscription(id) {
      if (!subscriptionId.test(id || '')) throw Error('PAYPAL_SUBSCRIPTION_ID_INVALID');
      return call('/v1/billing/subscriptions/' + id);
    },
    async verifyWebhook(headers, event) {
      const required = ['paypal-auth-algo', 'paypal-cert-url', 'paypal-transmission-id', 'paypal-transmission-sig', 'paypal-transmission-time'];
      if (!config.webhookId || !event || typeof event.id !== 'string' || required.some(key => typeof headers[key] !== 'string' || !headers[key] || headers[key].length > 4096)) return false;
      const result = await call('/v1/notifications/verify-webhook-signature', {auth_algo: headers['paypal-auth-algo'], cert_url: headers['paypal-cert-url'],
        transmission_id: headers['paypal-transmission-id'], transmission_sig: headers['paypal-transmission-sig'], transmission_time: headers['paypal-transmission-time'], webhook_id: config.webhookId, webhook_event: event});
      return result.verification_status === 'SUCCESS';
    }
  };
}
