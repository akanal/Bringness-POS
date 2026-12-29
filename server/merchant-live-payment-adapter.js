import {providerRefund} from './mollie-refund-command.js';
import {readAdjustments} from './mollie-adjustments.js';
import {mollieFetch} from './mollie-request.js';
import {providerEuroCents} from './provider-money.js';
import {paymentId,safeCheckoutUrl} from './shop-provider-proof.js';

const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const statuses=new Set(['open','pending','authorized','paid','failed','expired','canceled']);
const fail=code=>{throw Error(code)};
const money=cents=>({currency:'EUR',value:`${BigInt(cents)/100n}.${String(BigInt(cents)%100n).padStart(2,'0')}`});
// Server-only adapter for merchant checkout. The caller must
// durably reserve the order before create, record provider identity, and
// reconcile an ambiguous result before retrying. No platform-key fallback.
export function createMerchantLivePaymentAdapter({loadApprovedOrder,loadConnection,withAccessToken,publicOrigin,fetcher=globalThis.fetch,delivery=false}={}){
 if([loadApprovedOrder,loadConnection,withAccessToken,fetcher].some(f=>typeof f!=='function'))fail('LIVE_CONFIG_REQUIRED');
 const origin=new URL(publicOrigin);
 if(origin.protocol!=='https:'||origin.origin!==publicOrigin||origin.username||origin.password)fail('LIVE_ORIGIN_INVALID');
 async function orderFor(orderId,operation){
  if(!uuid(orderId))fail('LIVE_ORDER_INVALID');
  const o=await loadApprovedOrder(orderId,operation);
  if(o?.id!==orderId||!['live','test'].includes(o.mode)||(!delivery&&o.mode!=='live')||o.liveApproved!==true||!uuid(o.companyId)||!uuid(o.intentId)||!uuid(o.connectionId)||
    !Number.isSafeInteger(o.amountCents)||o.amountCents<=0||o.currency!=='EUR'||!/^org_[A-Za-z0-9]{1,100}$/.test(o.merchantId||'')||
    !/^pfl_[A-Za-z0-9]{1,100}$/.test(o.profileId||''))fail('LIVE_ORDER_NOT_APPROVED');
  return Object.freeze({...o});
 }
 async function binding(o){
  const b=await loadConnection(o.companyId);
  if(b?.kind!=='mollie-oauth'||b.status!=='verified'||b.sellerCompanyId!==o.companyId||b.connectionId!==o.connectionId||
    b.merchantId!==o.merchantId||b.profileId!==o.profileId)fail('LIVE_MERCHANT_CHANGED');
 }
 function proof(raw,o,expectedId,allowAdjustment=false){
  if(raw?.resource!=='payment'||raw.mode!==o.mode||!paymentId(raw.id)||(expectedId&&raw.id!==expectedId)||
    raw.profileId!==o.profileId||!statuses.has(raw.status)||raw.sequenceType!=='oneoff'||raw.subscriptionId||raw.mandateId||raw.applicationFee||raw.routing||
    raw.metadata?.bringnessOrderId!==o.id||raw.metadata?.bringnessIntentId!==o.intentId||raw.metadata?.bringnessMerchantCompanyId!==o.companyId||
    providerEuroCents(raw.amount)!==o.amountCents||!allowAdjustment&&((raw.amountRefunded&&providerEuroCents(raw.amountRefunded)!==0)||(raw.amountChargedBack&&providerEuroCents(raw.amountChargedBack)!==0)))fail('LIVE_PAYMENT_MISMATCH');
  // Delivery checkout is actionable only while open. A processing/authorized proof needs no redirect URL.
  const checkoutUrl=(delivery?raw.status==='open':['open','pending','authorized'].includes(raw.status))?raw._links?.checkout?.href:null;
  if(checkoutUrl!==null&&!safeCheckoutUrl(checkoutUrl))fail('LIVE_CHECKOUT_INVALID');
  if(raw.status==='paid'&&(typeof raw.paidAt!=='string'||!Number.isFinite(Date.parse(raw.paidAt))))fail('LIVE_PAID_TIME_MISSING');
  return {paymentId:raw.id,status:raw.status,mode:o.mode,merchantId:o.merchantId,amountCents:o.amountCents,currency:'EUR',checkoutUrl,
   ...(raw.status==='paid'?{paidAt:new Date(raw.paidAt).toISOString()}:{}),
   paidVerified:raw.status==='paid',payoutVerified:false};
 }
 async function using(o,operation,fn){
  await binding(o);let invoked=false;
  const result=await withAccessToken(o.companyId,o.connectionId,async token=>{
   if(invoked||typeof token!=='string'||token.length<10||token.length>4096||/\s/.test(token)||/^(test|live)_/.test(token))fail('LIVE_OAUTH_REQUIRED');
   invoked=true;
   const request=async(path,body,key)=>{
    const response=await mollieFetch('https://api.mollie.com/v2/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json','Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})},fetcher);
    if(!response.ok){const e=new Error('LIVE_PROVIDER_UNCERTAIN');e.providerStatus=response.status;console.error('BRG-PAY-03 Mollie',response.status);throw e;}
    return response.json();
   };
   const org=await request('organizations/me');
   if(org?.id!==o.merchantId)fail('LIVE_MERCHANT_CHANGED');
   if(operation==='create'){
    const profile=await request('profiles/'+o.profileId),onboarding=o.mode==='live'?await request('onboarding/me'):null;
    if(profile?.id!==o.profileId||(o.mode==='live'&&(profile.status!=='verified'||onboarding?.resource!=='onboarding'||(o.mode==='live'&&onboarding.canReceivePayments!==true))))fail('LIVE_PROVIDER_NOT_READY');
   }
   await binding(o);return fn(request);
  });
  if(!invoked)fail('LIVE_OAUTH_REQUIRED');await binding(o);return result;
 }
 return Object.freeze({
  async createPayment(orderId){
   const o=await orderFor(orderId,'create');
   // Only a persisted, fresh creation claim; uncertain orders require recovery.
   if(o.state!=='creating'||o.providerPaymentId)fail('LIVE_CREATION_NOT_RESERVED');
   return using(o,'create',async request=>proof(await request('payments',{
    amount:money(o.amountCents),description:'Bringness Bestellung '+o.id,profileId:o.profileId,testmode:o.mode==='test',sequenceType:'oneoff',
    redirectUrl:delivery?origin.origin+'/bestellen/?'+new URLSearchParams({restaurant:o.restaurantId,postcode:o.postcode,mode:o.fulfilment,category:['essen','lebensmittel','kiosk','blumen','mode'].includes(o.category)?o.category:'essen'})+'#onlinezahlung='+o.intentId:origin.origin+'/shop/merchant-payment-return.html?orderId='+encodeURIComponent(o.id),
    webhookUrl:origin.origin+(delivery?'/api/v1/delivery-portal/payment-notification':'/api/v1/shop/merchant-live-payment-notification'),
    metadata:{bringnessOrderId:o.id,bringnessIntentId:o.intentId,bringnessMerchantCompanyId:o.companyId}
   },'merchant-live:'+o.intentId),o));
  },
  async refund(orderId,command,fresh){
   const o=await orderFor(orderId,'read');
   if(!delivery||o.mode!=='live'||!['paid','review'].includes(o.state)||!paymentId(o.providerPaymentId)||o.providerPaymentId!==command.provider_id)fail('LIVE_PAYMENT_MISMATCH');
   return using(o,'read',async request=>{
    const raw=await request('payments/'+o.providerPaymentId+'?testmode='+(o.mode==='test'));
    if(!proof(raw,o,o.providerPaymentId,true).paidVerified)fail('LIVE_PAYMENT_MISMATCH');
    return providerRefund(request,raw,command,fresh,true);
   });
  },
  async readPayment(orderId){
   const o=await orderFor(orderId,'read');
   if(!paymentId(o.providerPaymentId))fail('LIVE_PAYMENT_ID_REQUIRED');
   return using(o,'read',async request=>{
    const raw=await request('payments/'+o.providerPaymentId+'?testmode='+(o.mode==='test'));
    const posted=delivery&&o.mode==='live'&&['paid','review'].includes(o.state);
    const result=proof(raw,o,o.providerPaymentId,posted);
    if(posted){
     if(!result.paidVerified)fail('LIVE_PAYMENT_MISMATCH');
     result.adjustments=await readAdjustments(request,raw,{oauth:true,review:o.state==='review'});
    }
    return result;
   });
  },
  async recoverPayment(orderId){
   const o=await orderFor(orderId,'read');
   if(o.providerPaymentId)return this.readPayment(orderId);
   // Read-only, bounded recovery. Never repeat a creation POST after a lost
   // response: provider idempotency keys expire and are not a durable lock.
   return using(o,'read',async request=>{
    let from;const matches=new Map();
    for(let page=0;page<4;page++){
     const params=new URLSearchParams({profileId:o.profileId,testmode:String(o.mode==='test'),limit:'250',...(from?{from}: {})});
     const result=await request('payments?'+params),payments=result?._embedded?.payments;
     if(!Array.isArray(payments))fail('LIVE_RECOVERY_UNCERTAIN');
     for(const raw of payments)if(raw.metadata?.bringnessIntentId===o.intentId)matches.set(raw.id,proof(raw,o));
     const next=result._links?.next?.href;
     if(!next)break;
     let url;try{url=new URL(next);}catch{fail('LIVE_RECOVERY_UNCERTAIN');}
     const nextFrom=url.searchParams.get('from');
     if(url.origin!=='https://api.mollie.com'||url.pathname!=='/v2/payments'||!paymentId(nextFrom)||nextFrom===from)fail('LIVE_RECOVERY_UNCERTAIN');
     from=nextFrom;
    }
    if(matches.size>1)fail('LIVE_MULTIPLE_PAYMENTS');
    return [...matches.values()][0]??null;
   });
  }
 });
}
