import {mollieFetch} from './mollie-request.js';
import {providerEuroCents} from './provider-money.js';
import {paymentId,safeCheckoutUrl} from './shop-provider-proof.js';

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const states=new Set(['open','pending','authorized','paid','failed','expired','canceled']);

// This adapter accepts only server-priced, durably stored checkout attempts.
// It does not create orders or enable live checkout on its own.
export function createDeliveryCheckoutPayment({loadConnection,withAccessToken,publicOrigin,liveRestaurantIds=[],fetcher=globalThis.fetch}){
 const origin=new URL(publicOrigin);
 if(origin.protocol!=='https:'||origin.origin!==publicOrigin)throw Error('INVALID_DELIVERY_ORIGIN');
 const live=new Set(liveRestaurantIds.filter(x=>uuid.test(x)));
 async function using(attempt,operation,{creating=false}={}){
  if(![attempt.id,attempt.restaurantId,attempt.sellerCompanyId,attempt.connectionId].every(x=>uuid.test(x??''))||
    !Number.isSafeInteger(attempt.totalCents)||attempt.totalCents<1||attempt.totalCents>100000000||
    !['test','live'].includes(attempt.mode))throw Error('INVALID_DELIVERY_PAYMENT');
  if(creating&&attempt.mode==='live'&&!live.has(attempt.restaurantId))throw Error('DELIVERY_LIVE_DISABLED');
  const binding=await loadConnection(attempt.sellerCompanyId);
  if(binding?.kind!=='mollie-oauth'||binding.status!=='verified'||binding.sellerCompanyId!==attempt.sellerCompanyId||
    binding.connectionId!==attempt.connectionId||!/^pfl_[a-z0-9]+$/i.test(binding.profileId??'')||
    !/^org_[a-z0-9]+$/i.test(binding.merchantId??''))throw Error('DELIVERY_MERCHANT_NOT_VERIFIED');
  return withAccessToken(attempt.sellerCompanyId,attempt.connectionId,async token=>{
   async function request(path,body){
    const response=await mollieFetch('https://api.mollie.com/v2/'+path,{
     method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json',
       ...(body?{'Content-Type':'application/json','Idempotency-Key':'delivery-'+attempt.id}:{})},
     ...(body?{body:JSON.stringify(body)}:{})},fetcher);
    if(!response.ok)throw Error('DELIVERY_PAYMENT_UNAVAILABLE');
    return response.json();
   }
   if((await request('organizations/me'))?.id!==binding.merchantId)throw Error('DELIVERY_MERCHANT_MISMATCH');
   function verify(p,expected){
    if(p?.resource!=='payment'||!paymentId(p.id)||expected&&p.id!==expected||p.mode!==attempt.mode||
      p.profileId!==binding.profileId||p.metadata?.deliveryCheckoutId!==attempt.id||
      p.metadata?.restaurantId!==attempt.restaurantId||providerEuroCents(p.amount)!==attempt.totalCents||
      !states.has(p.status))throw Error('DELIVERY_PAYMENT_MISMATCH');
    if((p.amountRefunded&&providerEuroCents(p.amountRefunded)!==0)||
       (p.amountChargedBack&&providerEuroCents(p.amountChargedBack)!==0))throw Error('DELIVERY_PAYMENT_REVIEW');
    return p;
   }
   return operation(request,binding,verify);
  });
 }
 return {
  create(attempt){return using(attempt,async(request,binding,verify)=>{
   const payment=verify(await request('payments',{
    testmode:attempt.mode==='test',profileId:binding.profileId,
    amount:{currency:'EUR',value:(attempt.totalCents/100).toFixed(2)},
    description:'Bringness Lieferdienst',redirectUrl:new URL('/bestellen/#onlinezahlung='+attempt.id,origin).href,
    metadata:{deliveryCheckoutId:attempt.id,restaurantId:attempt.restaurantId}
   }));
   const checkoutUrl=payment._links?.checkout?.href;
   if(!safeCheckoutUrl(checkoutUrl))throw Error('DELIVERY_CHECKOUT_URL_INVALID');
   return {paymentId:payment.id,checkoutUrl,status:payment.status};
  },{creating:true});},
  status(attempt,reference){
   if(!paymentId(reference))throw Error('DELIVERY_PAYMENT_MISMATCH');
   return using(attempt,async(request,_binding,verify)=>{
    const p=verify(await request('payments/'+reference+'?testmode='+(attempt.mode==='test')),reference);
    return {paymentId:p.id,status:p.status,totalCents:attempt.totalCents};
   });
  }
 };
}
