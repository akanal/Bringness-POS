import {migrateCredits,creditReceipt} from './mollie-credits.js';
import {providerEuroCents} from './provider-money.js';

// Only called after the parent payment's profile, metadata and currency have been verified.
// Aggregate values alone cannot identify individual refunds or a chargeback reversal.
export async function readAdjustments(request,payment,{oauth=false,review=false}={}){
 const refunded=payment.amountRefunded==null?0:providerEuroCents(payment.amountRefunded);
 const disputed=payment.amountChargedBack==null?0:providerEuroCents(payment.amountChargedBack);
 if(!refunded&&!disputed&&!review)return null;
 const events=[];
 try{
  for(const kind of ['refund','chargeback']){
   const expected=kind==='refund'?refunded:disputed;
   if(!expected&&!(review&&kind==='chargeback'))continue;
   const page=await request('payments/'+payment.id+'/'+kind+'s?limit=250'+(oauth?'&testmode=false':''));
   const list=page?._embedded?.[kind+'s'];
   if(!Array.isArray(list)||page._links?.next)throw Error();
   let sum=0;
   for(const e of list){
    if(e?.resource!==kind||e.paymentId!==payment.id||e.mode&&e.mode!=='live'||
       !(kind==='refund'?/^re_[a-zA-Z0-9]+$/:/^chb_[a-zA-Z0-9]+$/).test(e.id)||
       events.some(v=>v.id===e.id))throw Error();
    if(kind==='refund'&&e.status!=='refunded')continue;
    const cents=providerEuroCents(e.amount);
    if(!cents||!Number.isFinite(Date.parse(e.createdAt)))throw Error();
    const reversed=kind==='chargeback'&&e.reversedAt!=null;
    if(reversed&&!Number.isFinite(Date.parse(e.reversedAt)))throw Error();
    if(!reversed)sum+=cents;
    events.push({id:e.id,kind,cents,createdAt:e.createdAt,reversedAt:reversed?e.reversedAt:null});
   }
   if(sum!==expected)throw Error();
  }
  if(refunded+disputed>providerEuroCents(payment.amount))throw Error();
  return {refunded,disputed,events,verified:true};
 }catch{
  // Missing read permission, incomplete pagination or inconsistent totals must stop fulfilment.
  return {refunded,disputed,events:[],verified:false};
 }
}

export async function migrateAdjustments(db){
 await migrateCredits(db);
 await db.query(`CREATE TABLE IF NOT EXISTS mollie_receipt_adjustments(
 id bigserial PRIMARY KEY, receipt_id uuid NOT NULL, provider_id text NOT NULL,
 event_id text NOT NULL, kind text NOT NULL, cents integer NOT NULL CHECK(cents>0),
 occurred_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider_id,event_id,kind))`);
}

export async function recordAdjustments(db,receiptId,paymentId,adjustments,delivery=null){
 if(!adjustments.verified)return;
 for(const e of adjustments.events){
  const entries=[[e.kind,e.createdAt]];
  if(e.reversedAt)entries.push(['chargeback_reversed',e.reversedAt]);
  for(const [kind,date] of entries){
   await db.query(`INSERT INTO mollie_receipt_adjustments(receipt_id,provider_id,event_id,kind,cents,occurred_at)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,[receiptId,paymentId,e.id,kind,e.cents,date]);
   const match=await db.query(`SELECT 1 FROM mollie_receipt_adjustments WHERE receipt_id=$1 AND provider_id=$2
    AND event_id=$3 AND kind=$4 AND cents=$5 AND occurred_at=$6`,[receiptId,paymentId,e.id,kind,e.cents,date]);
   if(!match.rows.length)throw Error('MOLLIE_EVENT_CONFLICT');
  }
 }
 await creditReceipt(db,receiptId,paymentId,adjustments,null,null,delivery);
}
