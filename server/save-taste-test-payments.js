import {mollieFetch} from './mollie-request.js';
import {providerEuroCents} from './provider-money.js';
import {paymentId, safeCheckoutUrl} from './shop-provider-proof.js';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const amount = cents => ({currency:'EUR',value:(cents / 100).toFixed(2)});

// The reservation and merchant binding originate from server-side records.
export function createSaveTasteTestPayments({loadConnection,withAccessToken,publicOrigin,liveRestaurantId,liveRestaurantIds,fetcher = globalThis.fetch}) {
  const origin = new URL(publicOrigin);
  if (origin.protocol !== 'https:' || origin.origin !== publicOrigin) throw Error('INVALID_SAVE_TASTE_ORIGIN');

  const liveRestaurants = new Set(
    [liveRestaurantId, ...(liveRestaurantIds ?? '').split(',')]
      .map(id => id?.trim())
      .filter(id => uuid.test(id ?? ''))
  );
  const modeForRestaurant = restaurantId => liveRestaurants.has(restaurantId) ? 'live' : 'test';

  async function usingMerchant(order, operation) {
    if (!uuid.test(order.id) || !uuid.test(order.sellerCompanyId) || !uuid.test(order.connectionId) ||
        !Number.isSafeInteger(order.priceCents) || order.priceCents < 11 || order.priceCents > 100000 ||
        !Number.isSafeInteger(order.feeCents) || order.feeCents < 1 || order.feeCents >= order.priceCents) {
      throw Error('INVALID_SAVE_TASTE_RESERVATION');
    }
    const merchant = await loadConnection(order.sellerCompanyId);
    if (merchant?.kind !== 'mollie-oauth' || merchant.mode !== 'test' || merchant.status !== 'verified' ||
        merchant.connectionId !== order.connectionId || merchant.sellerCompanyId !== order.sellerCompanyId ||
        !/^pfl_[a-z0-9]+$/i.test(merchant.profileId) || !/^org_[a-z0-9]+$/i.test(merchant.merchantId)) {
      throw Error('SAVE_TASTE_MERCHANT_NOT_CONNECTED');
    }
    if (!['test','live'].includes(order.mode)) throw Error('INVALID_SAVE_TASTE_MODE');
    return withAccessToken(order.sellerCompanyId,order.connectionId,async token => {
      async function request(path, body, key) {
        const response = await mollieFetch('https://api.mollie.com/v2/'+path,{
          method:body ? 'POST' : 'GET',
          headers:{Authorization:'Bearer '+token,...(body ? {'Content-Type':'application/json','Idempotency-Key':key} : {})},
          ...(body ? {body:JSON.stringify(body)} : {})
        },fetcher);
        if (!response.ok) throw Error('SAVE_TASTE_PAYMENT_NOT_VERIFIED');
        return response.json();
      }
      const account = await request('organizations/me');
      if (account?.id !== merchant.merchantId) throw Error('SAVE_TASTE_MERCHANT_MISMATCH');
      return operation(request,merchant);
    });
  }

  function verify(raw,merchant,order,expectedId) {
    if (raw?.resource !== 'payment' || raw.mode !== order.mode || !paymentId(raw.id) ||
        (expectedId && raw.id !== expectedId) || raw.profileId !== merchant.profileId ||
        raw.metadata?.saveTasteReservationId !== order.id || raw.method !== 'creditcard' ||
        providerEuroCents(raw.amount) !== order.priceCents ||
        providerEuroCents(raw.applicationFee?.amount) !== order.feeCents) {
      throw Error('SAVE_TASTE_PAYMENT_MISMATCH');
    }
    return raw;
  }

  return {
    modeForRestaurant,
    authorize(order) {
      return usingMerchant(order,async (request,merchant) => {
        if (order.mode === 'live') {
          if (modeForRestaurant(order.restaurantId) !== 'live') throw Error('SAVE_TASTE_LIVE_DISABLED');
          const params = new URLSearchParams({profileId:merchant.profileId,testmode:'false'});
          const methods = (await request('methods?'+params))?._embedded?.methods;
          if (!Array.isArray(methods) || !methods.some(method=>method?.id === 'creditcard')) {
            throw Error('SAVE_TASTE_LIVE_CARD_UNAVAILABLE');
          }
        }
        const payment = verify(await request('payments',{
          testmode:order.mode === 'test',profileId:merchant.profileId,method:'creditcard',captureMode:'manual',
          amount:amount(order.priceCents),applicationFee:{amount:amount(order.feeCents),description:'Save & Taste'},
          description:'Save & Taste',redirectUrl:new URL('/bestellen/save-taste.html?'+new URLSearchParams({shop:order.restaurantId,postcode:order.postcode,offer:order.offerId,reservation:order.id}),origin).href,
          metadata:{saveTasteReservationId:order.id}
        },'save-taste-auth-'+order.id),merchant,order);
        const checkoutUrl = payment._links?.checkout?.href;
        if (!safeCheckoutUrl(checkoutUrl)) throw Error('SAVE_TASTE_CHECKOUT_URL_INVALID');
        return {paymentId:payment.id,checkoutUrl};
      });
    },
    status(order,id) {
      if (!paymentId(id)) throw Error('SAVE_TASTE_PAYMENT_MISMATCH');
      return usingMerchant(order,async (request,merchant) => {
        const payment = verify(await request('payments/'+id+'?testmode='+(order.mode === 'test')),merchant,order,id);
        return {
          status:payment.status,
          authorizedUntil:payment.status === 'authorized' && Date.parse(payment.captureBefore) > Date.now()
            ? payment.captureBefore : null
        };
      });
    },
    capture(order,id) {
      if (!paymentId(id)) throw Error('SAVE_TASTE_PAYMENT_MISMATCH');
      return usingMerchant(order,async (request,merchant) => {
        const path = 'payments/'+id;
        const read = async () => verify(await request(path+'?testmode='+(order.mode === 'test')),merchant,order,id);
        let payment = await read();
        if (payment.status === 'authorized') {
          if (!(Date.parse(order.pickupEnd) > Date.now()) || !(Date.parse(payment.captureBefore) > Date.now())) throw Error('SAVE_TASTE_AUTHORIZATION_EXPIRED');
          await request(path+'/captures',{testmode:order.mode === 'test',amount:amount(order.priceCents)},'save-taste-capture-'+order.id);
          payment = await read();
        }
        if (payment.status !== 'paid' || providerEuroCents(payment.amountCaptured) !== order.priceCents ||
            (payment.amountRefunded && providerEuroCents(payment.amountRefunded) !== 0) ||
            (payment.amountChargedBack && providerEuroCents(payment.amountChargedBack) !== 0)) {
          throw Error('SAVE_TASTE_CAPTURE_NOT_CONFIRMED');
        }
        return {paymentId:id,priceCents:order.priceCents,bringnessCents:order.feeCents,merchantCents:order.priceCents-order.feeCents};
      });
    }
  };
}
