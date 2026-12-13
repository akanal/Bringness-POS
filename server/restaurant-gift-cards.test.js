import test from 'node:test';
import assert from 'node:assert/strict';
import {giftCardSaleEligibility, giftCardDraft, handleRestaurantGiftCards} from './restaurant-gift-cards.js';
const eligible = {globalEnabled:true,merchantEnabled:true,verified:true,limitCents:50000,outstandingCents:45000,amountCents:5000};
test('global switch defaults to denied and overrides merchant approval',()=>{
  assert.equal(giftCardSaleEligibility().allowed,false);
  assert.equal(giftCardSaleEligibility({...eligible,globalEnabled:false}).allowed,false);
});
test('merchant must be approved and verified',()=>{
  for(const key of ['merchantEnabled','verified']) assert.equal(giftCardSaleEligibility({...eligible,[key]:false}).allowed,false);
});
test('outstanding balance caps new sales including exact boundary',()=>{
  assert.equal(giftCardSaleEligibility(eligible).allowed,true);
  assert.equal(giftCardSaleEligibility({...eligible,amountCents:5001}).allowed,false);
  for(const amountCents of [0,-1,1.5,NaN,'100']) assert.equal(giftCardSaleEligibility({...eligible,amountCents}).allowed,false);
});
test('draft has issuer, default motif and no payable status',()=>{
  assert.deepEqual(giftCardDraft({issuerName:'Bistro',amountCents:1000}),{issuerName:'Bistro',amountCents:1000,currency:'EUR',motifId:'classic',status:'draft',payable:false});
  assert.throws(()=>giftCardDraft({issuerName:' ',amountCents:1000}));
  assert.throws(()=>giftCardDraft({issuerName:'Bistro',amountCents:-100}));
});
test('all gift-card purchase paths remain blocked, status is read-only',()=>{
  for(const [method,path,expected] of [['GET','status',200],['POST','status',409],['POST','checkout',409],['POST','purchase',409],['GET','checkout',409]]){
    const res={writeHead(code){this.code=code},end(body){this.body=JSON.parse(body)}};
    assert.equal(handleRestaurantGiftCards({method,url:'/api/v1/shop/restaurant-gift-cards/'+path},res,'pos'),true);
    assert.equal(res.code,expected);
    assert.equal(res.body.code,'GIFT_CARD_SALES_DISABLED');
  }
  assert.equal(handleRestaurantGiftCards({url:'/other'}, {},'pos'),false);
  assert.equal(handleRestaurantGiftCards({url:'/api/v1/shop/restaurant-gift-cards/status'}, {},'ai'),false);
});
