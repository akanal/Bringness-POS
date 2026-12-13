// Pure lifecycle reference for isolated tests only. No payment provider or HTTP write route.
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {giftCardSaleEligibility, giftCardDraft} from './restaurant-gift-cards.js';
const assert = (condition, code) => {if (!condition) throw Error(code);};
const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const cents = value => Number.isSafeInteger(value) && value > 0;
const date = value => {
  assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),'INVALID_DATE');
  const parsed = new Date(value+'T00:00:00Z');
  assert(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===value,'INVALID_DATE');
  return parsed.getTime();
};
const hash = value => createHash('sha256').update(value).digest('hex');
const events = (card, event) => [...card.events,event];

export function createVoucherOrder({orderId, merchantId, issuerName, amountCents, motifId, validThrough=null, policy}) {
  assert(id(orderId) && id(merchantId),'INVALID_ORDER');
  if(validThrough!==null) date(validThrough);
  const draft=giftCardDraft({issuerName,amountCents,motifId});
  const eligibility=giftCardSaleEligibility({...policy,amountCents});
  assert(eligibility.allowed,eligibility.code);
  return {...draft,orderId,merchantId,validThrough,status:'awaiting_test_payment',payable:false};
}
// Only an explicit isolated fixture is accepted. Production provider integration must not call this.
export function issueTestVoucher(order, fixture, today) {
  assert(order?.status==='awaiting_test_payment' && order.payable===false,'INVALID_ORDER_STATE');
  assert(fixture?.environment==='isolated_test' && fixture.status==='paid' &&
    fixture.orderId===order.orderId && fixture.merchantId===order.merchantId &&
    fixture.amountCents===order.amountCents && fixture.currency==='EUR' && id(fixture.paymentId),'TEST_PAYMENT_MISMATCH');
  date(today);
  assert(order.validThrough===null || date(order.validThrough)>=date(today),'INVALID_EXPIRY');
  const code=randomBytes(24).toString('base64url');
  const card={...order,status:'active_test',testOnly:true,remainingCents:order.amountCents,codeHash:hash(code),
    paymentId:fixture.paymentId,events:[{type:'test_issued',date:today}]};
  return {card,code};
}
export function testVoucherCodeMatches(card,code) {
  if(card?.testOnly!==true || typeof code!=='string' || !/^[A-Za-z0-9_-]{32}$/.test(code) ||
    typeof card.codeHash!=='string'||!/^[a-f0-9]{64}$/.test(card.codeHash)) return false;
  return timingSafeEqual(Buffer.from(card.codeHash,'hex'),Buffer.from(hash(code),'hex'));
}
export function redeemTestVoucher(card,{merchantId,code,amountCents,requestId,today}) {
  assert(card?.testOnly===true && merchantId===card.merchantId && testVoucherCodeMatches(card,code),'INVALID_VOUCHER');
  assert(id(requestId) && cents(amountCents),'INVALID_REDEMPTION');
  date(today);
  const old=card.events.find(e=>e.type==='test_redeemed'&&e.requestId===requestId);
  if(old){assert(old.amountCents===amountCents,'REQUEST_CONFLICT');return {card,receipt:old,replayed:true};}
  assert(card.status==='active_test','VOUCHER_UNAVAILABLE');
  assert(card.validThrough===null || date(today)<=date(card.validThrough),'VOUCHER_EXPIRED');
  assert(amountCents<=card.remainingCents,'INSUFFICIENT_BALANCE');
  const remainingCents=card.remainingCents-amountCents;
  const receipt={type:'test_redeemed',requestId,amountCents,remainingCents,date:today};
  return {card:{...card,remainingCents,status:remainingCents?'active_test':'spent_test',events:events(card,receipt)},receipt,replayed:false};
}
export function testVoucherReminderDue(card,today,sentThresholds=[]) {
  const now=date(today);
  if(card?.testOnly!==true||card.status!=='active_test'||card.remainingCents<=0||card.validThrough===null) return null;
  const days=(date(card.validThrough)-now)/86400000;
  if(days<0 || days>30) return null;
  const threshold=days<=7?7:30;
  if(sentThresholds.includes(threshold)) return null;
  return {threshold,daysRemaining:days,remainingCents:card.remainingCents};
}
export function testMerchantClosure(cards,merchantId) {
  assert(id(merchantId),'INVALID_MERCHANT');
  const outstanding=cards.filter(c=>c.testOnly===true&&c.merchantId===merchantId&&c.remainingCents>0);
  const outstandingCents=outstanding.reduce((sum,c)=>{
    assert(cents(c.remainingCents)&&Number.isSafeInteger(sum+c.remainingCents),'INVALID_BALANCE');
    return sum+c.remainingCents;
  },0);
  return {merchantId,salesEnabled:false,outstandingCount:outstanding.length,outstandingCents,orderIds:outstanding.map(c=>c.orderId)};
}
