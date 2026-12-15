import {randomUUID} from 'node:crypto';
import {providerEuroCents} from './provider-money.js';
import {paymentId} from './shop-provider-proof.js';

const reject=()=>{throw Object.assign(Error('REFUND_CONFLICT'),{status:409})};
const final=['failed','canceled','refunded'];
export async function migrateRefundCommands(db){
 await db.query(`CREATE TABLE IF NOT EXISTS mollie_refund_commands(
 request_key uuid PRIMARY KEY, receipt_id uuid NOT NULL, provider_id text NOT NULL,
 nonce uuid NOT NULL UNIQUE, cents integer NOT NULL CHECK(cents>0), actor_id uuid NOT NULL,
 reason text NOT NULL, state text NOT NULL, refund_id text UNIQUE, created_at timestamptz NOT NULL DEFAULT now())`);
 await db.query("ALTER TABLE mollie_refund_commands ADD COLUMN IF NOT EXISTS next_check_at timestamptz NOT NULL DEFAULT now()+interval '1 minute'");
 await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS mollie_refund_pending ON mollie_refund_commands(receipt_id)
 WHERE state NOT IN ('failed','canceled','refunded')`);
}

// Caller holds the original receipt lock and has checked company, role and PIN.
export async function reserveRefund(db,receipt,payment,input,actorId){
 if(input.confirm!==true||typeof input.requestKey!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(input.requestKey)||
    !Number.isSafeInteger(input.amountCents)||input.amountCents<=0||input.amountCents>receipt.total_cents||
    !paymentId(payment.provider_id)||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>250)reject();
 const old=(await db.query('SELECT * FROM mollie_refund_commands WHERE request_key=$1 FOR UPDATE',[input.requestKey])).rows[0];
 if(old){
  if(old.receipt_id!==receipt.id||old.provider_id!==payment.provider_id||old.cents!==input.amountCents||old.reason!==input.reason)reject();
  return {command:old,fresh:false};
 }
 const a=payment.adjustment;
 if(a&&(!a.verified||a.disputed))reject();
 const prior=(await db.query("SELECT * FROM mollie_refund_commands WHERE receipt_id=$1 AND state NOT IN ('failed','canceled')",[receipt.id])).rows;
 if(prior.some(r=>r.state!=='refunded'||!a?.events?.some(e=>e.id===r.refund_id&&e.kind==='refund'&&e.cents===r.cents)))reject();
 if(input.amountCents+(a?.refunded||0)>receipt.total_cents)reject();
 const command=(await db.query(`INSERT INTO mollie_refund_commands
  (request_key,receipt_id,provider_id,nonce,cents,actor_id,reason,state)
  VALUES($1,$2,$3,$4,$5,$6,$7,'reserved') RETURNING *`,
  [input.requestKey,receipt.id,payment.provider_id,randomUUID(),input.amountCents,actorId,input.reason])).rows[0];
 return {command,fresh:true};
}

export async function providerRefund(request,payment,command,fresh,oauth){
 const id=command.provider_id;
 if(payment.id!==id||payment.status!=='paid'||payment.mode!=='live'||!paymentId(id))reject();
 const path='payments/'+id+'/refunds';
 const page=await request(path+'?limit=250'+(oauth?'&testmode=false':''));
 const list=page?._embedded?.refunds;
 if(!Array.isArray(list)||page._links?.next)reject();
 const matches=list.filter(r=>r.metadata?.bringnessRefund===command.nonce);
 if(matches.length>1)reject();
 let result=matches[0];
 if(!result&&fresh){
  const remaining=providerEuroCents(payment.amountRemaining);
  if(command.cents>remaining||remaining>providerEuroCents(payment.amount)||
     payment.amountChargedBack&&providerEuroCents(payment.amountChargedBack)>0||
     list.some(r=>!final.includes(r.status)))reject();
  result=await request(path,{amount:{currency:'EUR',value:(command.cents/100).toFixed(2)},
   metadata:{bringnessRefund:command.nonce},...(oauth?{testmode:false}:{})},'refund-'+command.nonce);
 }
 // Never send another POST after an uncertain result, even after key expiry.
 if(!result||result.resource!=='refund'||result.paymentId!==id||!/^re_[a-zA-Z0-9]+$/.test(result.id)||
    result.metadata?.bringnessRefund!==command.nonce||providerEuroCents(result.amount)!==command.cents||
    result.mode&&result.mode!=='live'||command.refund_id&&result.id!==command.refund_id||
    ![...final,'queued','pending','processing'].includes(result.status))reject();
 return {id:result.id,status:result.status};
}

export async function finishRefund(db,payment,operation,provider){
 const {command,fresh}=operation;
 if(final.includes(command.state))return command.state;
 try{
  const result=await provider(payment,command,fresh);
  const updated=await db.query(`UPDATE mollie_refund_commands SET state=$2,refund_id=$3
   WHERE request_key=$1 AND state NOT IN ('failed','canceled','refunded')
   AND (refund_id IS NULL OR refund_id=$3) RETURNING state`,[command.request_key,result.status,result.id]);
  if(!updated.rows.length)return 'uncertain';
  if(payment.mode==='terminal')await db.query('UPDATE pos_terminal_attempts SET next_check_at=now() WHERE provider_id=$1',[command.provider_id]);
  else await db.query('UPDATE delivery_checkout_intents SET notification_id=gen_random_uuid(),next_check_at=now() WHERE provider_payment_id=$1',[command.provider_id]);
  return result.status;
 }catch{return 'uncertain'}
}

// Recovery workers are read-only at Mollie, including for a crash before the first POST.
export async function reconcileRefunds(pool,provider){
 const due=await pool.query(`UPDATE mollie_refund_commands SET next_check_at=now()+interval '5 minutes'
  WHERE request_key IN (SELECT request_key FROM mollie_refund_commands
   WHERE state NOT IN ('failed','canceled','refunded') AND next_check_at<=now()
   ORDER BY next_check_at LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING *`);
 for(const command of due.rows){
  const found=await pool.query(`SELECT t.company_id,t.restaurant_id,t.provider_id,q.order_id,'terminal' mode
   FROM pos_terminal_attempts t JOIN pos_checkout_requests q USING(company_id,request_key)
   JOIN receipts r ON r.order_id=q.order_id JOIN restaurants b ON b.id=t.restaurant_id AND b.company_id=t.company_id
   WHERE r.id=$1 AND t.provider_id=$2 AND t.state='booked'
   UNION ALL SELECT d.company_id,d.restaurant_id,d.provider_payment_id,d.pos_order_id,d.quote->>'mode'
   FROM delivery_checkout_intents d JOIN receipts r ON r.order_id=d.pos_order_id
   JOIN restaurants b ON b.id=d.restaurant_id AND b.company_id=d.company_id
   WHERE r.id=$1 AND d.provider_payment_id=$2`,[command.receipt_id,command.provider_id]);
  if(found.rows.length===1)await finishRefund(pool,found.rows[0],{command,fresh:false},provider);
 }
}
