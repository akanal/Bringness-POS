// Restaurant-issued vouchers: separate from marketplace goods and POS payments.
// This initial foundation deliberately cannot initiate or accept real payments.
const money = n => Number.isSafeInteger(n) && n >= 0;
export function giftCardSaleEligibility({globalEnabled, merchantEnabled, verified, limitCents, outstandingCents, amountCents} = {}) {
  if (globalEnabled !== true) return {allowed:false,code:'GIFT_CARD_SALES_DISABLED'};
  if (merchantEnabled !== true || verified !== true) return {allowed:false,code:'GIFT_CARD_MERCHANT_NOT_APPROVED'};
  if (![limitCents,outstandingCents,amountCents].every(money) || amountCents === 0) return {allowed:false,code:'GIFT_CARD_INVALID_LIMIT'};
  if (outstandingCents > limitCents || amountCents > limitCents - outstandingCents) return {allowed:false,code:'GIFT_CARD_LIMIT_REACHED'};
  return {allowed:true,code:'GIFT_CARD_ELIGIBLE'};
}
export function giftCardDraft({issuerName, amountCents, motifId = 'classic'} = {}) {
  if (typeof issuerName !== 'string' || !issuerName.trim() || issuerName.length > 160 ||
      !money(amountCents) || !amountCents ||
      typeof motifId !== 'string' || !/^[a-z0-9-]{1,80}$/.test(motifId)) throw Error('INVALID_GIFT_CARD_DRAFT');
  return {issuerName:issuerName.trim(), amountCents, currency:'EUR', motifId, status:'draft', payable:false};
}
export function handleRestaurantGiftCards(req,res,mode) {
  if (mode === 'ai') return false;
  const url = new URL(req.url,'http://local');
  if (!url.pathname.startsWith('/api/v1/shop/restaurant-gift-cards/')) return false;
  const status = req.method === 'GET' && url.pathname === '/api/v1/shop/restaurant-gift-cards/status';
  const value = status ? {salesEnabled:false, checkoutAvailable:false, code:'GIFT_CARD_SALES_DISABLED'} :
    {code:'GIFT_CARD_SALES_DISABLED'};
  res.writeHead(status ? 200 : 409, {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(value));
  return true;
}
