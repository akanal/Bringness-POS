// Dormant server-only Shift4 adapter. No routes, payment activation or settlement writes.
const fail = code => { throw new Error('SHIFT4_' + code); };
const sessionPattern = /^chse_[A-Za-z0-9]{1,100}$/;
const referencePattern = /^[A-Za-z0-9_-]{1,80}$/;
function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) fail('AMOUNT_INVALID');
  const result = Math.round(value * 100);
  if (!Number.isSafeInteger(result) || result / 100 !== value) fail('AMOUNT_INVALID');
  return result;
}
export function buildShift4Checkout({orderReference, amountCents, redirectUrl, webhookUrl}) {
  if (!referencePattern.test(orderReference ?? '') || typeof orderReference !== 'string') fail('ORDER_INVALID');
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || cents(amountCents / 100) !== amountCents) fail('AMOUNT_INVALID');
  for (const url of [redirectUrl, webhookUrl]) {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://bringness.de' || parsed.username || parsed.password || parsed.hash) fail('CALLBACK_INVALID');
  }
  return {checkoutSession:{action:'payment',capture:true,vendorReference:orderReference,
    lineItems:[{product:{name:'Bringness Bestellung',currencyCode:'EUR',amount:{total:amountCents/100}},quantity:1}],
    redirectUrl,webhookUrl}};
}
export function verifyShift4PaidSession(session, expected) {
  if (!sessionPattern.test(expected?.sessionId ?? '') || session?.id !== expected.sessionId ||
      !referencePattern.test(expected.orderReference ?? '') || session.vendorReference !== expected.orderReference) fail('REFERENCE_MISMATCH');
  if (session.status !== 'paid' || session.action !== 'payment' || session.capture !== true) fail('NOT_CAPTURED');
  const tx = session.lastTransaction;
  if (typeof expected.merchantId !== 'string' || !expected.merchantId || tx?.merchant?.mid !== expected.merchantId) fail('MERCHANT_MISMATCH');
  if (!Number.isSafeInteger(expected.amountCents) || expected.amountCents <= 0 ||
      !Array.isArray(session.lineItems) || session.lineItems.length !== 1 ||
      session.lineItems[0]?.quantity !== 1 || session.lineItems[0]?.product?.currencyCode !== 'EUR' ||
      cents(session.lineItems[0]?.product?.amount?.total) !== expected.amountCents ||
      cents(tx.amount?.total) !== expected.amountCents) fail('AMOUNT_MISMATCH');
  if (tx.transaction?.responseCode !== 'A' || tx.transaction?.saleFlag !== 'S' ||
      typeof tx.transaction.invoice !== 'string' || !tx.transaction.invoice.trim()) fail('TRANSACTION_INVALID');
  return {provider:'shift4',sessionId:session.id,orderReference:expected.orderReference,
    merchantId:expected.merchantId,amountCents:expected.amountCents,currency:'EUR',invoice:tx.transaction.invoice};
}
export function createShift4SessionReader({accessToken,mode,fetchImpl=globalThis.fetch}) {
  if (typeof accessToken !== 'string' || !accessToken.trim() || /[\r\n]/.test(accessToken)) fail('TOKEN_INVALID');
  const origin = mode === 'test' ? 'https://api.shift4test.com' : mode === 'live' ? 'https://api.shift4.com' : fail('MODE_INVALID');
  return async expected => {
    if (!sessionPattern.test(expected?.sessionId ?? '')) fail('SESSION_INVALID');
    const response = await fetchImpl(origin+'/api/rest/v1/checkoutsessions/retrieve',{
      method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{AccessToken:accessToken,InterfaceVersion:'1.0',InterfaceName:'Bringness',CompanyName:'Bringness',CheckoutSessionId:expected.sessionId,Accept:'application/json'}});
    if (!response.ok) fail('FETCH_FAILED');
    const body = await response.json();
    if (!Array.isArray(body?.result) || body.result.length !== 1) fail('RESPONSE_INVALID');
    return verifyShift4PaidSession(body.result[0].checkoutSession,expected);
  };
}
