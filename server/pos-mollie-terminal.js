import {isolatedPreview} from './preview-policy.js';
import {providerRefund} from './mollie-refund-command.js';
import {migrateAdjustments,readAdjustments,recordAdjustments} from './mollie-adjustments.js';
import {mollieFetch} from './mollie-request.js';
import {providerEuroCents} from './provider-money.js';
import {paymentId} from './shop-provider-proof.js';
import {randomUUID} from 'node:crypto';

export async function migrateTerminal(db){
 await migrateAdjustments(db);
 await db.query(`CREATE TABLE IF NOT EXISTS pos_terminal_attempts(
 company_id uuid NOT NULL, restaurant_id uuid NOT NULL, request_key uuid NOT NULL,
 attempt_id uuid UNIQUE NOT NULL, fingerprint text NOT NULL, amount_cents integer NOT NULL,
 profile_id text NOT NULL,terminal_id text NOT NULL,provider_id text UNIQUE,
 state text NOT NULL CHECK(state IN ('reserved','open','declined','booked')),
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(company_id,request_key))`);
 await db.query('ALTER TABLE pos_terminal_attempts ADD COLUMN IF NOT EXISTS adjustment jsonb');
 await db.query('ALTER TABLE pos_terminal_attempts ADD COLUMN IF NOT EXISTS next_check_at timestamptz NOT NULL DEFAULT now()');
 await db.query("CREATE INDEX IF NOT EXISTS pos_terminal_due ON pos_terminal_attempts(next_check_at) WHERE state='booked'");
 await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS pos_terminal_active ON pos_terminal_attempts(terminal_id)
 WHERE state IN ('reserved','open')`);
}

// Profile-specific merchant API key, independent of delivery OAuth and platform billing.
export function terminalFor(restaurantId,companyId,config=process.env.POS_MOLLIE_TERMINALS,fetcher=globalThis.fetch){
 if(isolatedPreview()||process.env.APP_MODE==="ai")return null;
 let c;
 try{c=JSON.parse(config||'{}')[restaurantId]}catch{return null}
 if(!c||c.companyId!==companyId||c.enabled!==true||!/^term_[a-zA-Z0-9]+$/.test(c.terminalId)||
    !/^pfl_[a-zA-Z0-9]+$/.test(c.profileId)||!/^live_[a-zA-Z0-9]{20,100}$/.test(c.key))return null;
 const {terminalId,profileId}=c;
 async function request(path,body,key){
  const headers={Authorization:'Bearer '+c.key,Accept:'application/json'};
  if(body)Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':key||'pos-'+body.metadata.attempt});
  const response=await mollieFetch('https://api.mollie.com/v2/'+path,{
   headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(7000)
  },fetcher);
  if(!response.ok)throw Error('TERMINAL_UNAVAILABLE');
  return response.json();
 }
 async function ready(){
  const t=await request('terminals/'+terminalId);
  return t.id===terminalId&&t.profileId===profileId&&t.mode==='live'&&t.status==='active';
 }
 function verify(p,a){
  if(!paymentId(p?.id)||p.resource!=='payment'||p.mode!=='live'||p.method!=='pointofsale'||
    p.profileId!==profileId||(p.terminalId??p.details?.terminalId)!==terminalId||
    p.metadata?.attempt!==a.attempt_id||providerEuroCents(p.amount)!==a.amount_cents||
    (a.provider_id&&a.provider_id!==p.id)||p.applicationFee||p.routing||
    (a.state!=='booked'&&((p.amountRefunded&&providerEuroCents(p.amountRefunded))||(p.amountChargedBack&&providerEuroCents(p.amountChargedBack)))))
   throw Error('TERMINAL_PROOF_MISMATCH');
  return p;
 }
 async function start(db,a){
  const p=verify(await request('payments',{method:'pointofsale',terminalId,description:'Bringness POS '+a.attempt_id,
   amount:{currency:'EUR',value:(a.amount_cents/100).toFixed(2)},metadata:{attempt:a.attempt_id}}),a);
  await db.query("UPDATE pos_terminal_attempts SET provider_id=$2,state='open' WHERE attempt_id=$1 AND state='reserved'",[a.attempt_id,p.id]);
 }
 async function read(a){
  if(a.profile_id!==profileId||a.terminal_id!==terminalId)throw Error('TERMINAL_CHANGED');
  let payment;
  if(a.provider_id)payment=await request('payments/'+a.provider_id);
  else{
   // A missing response cannot justify a second charge. Search only for our server nonce.
   const page=await request('payments?limit=100');
   const matches=page._embedded.payments.filter(p=>p.metadata?.attempt===a.attempt_id);
   if(matches.length!==1)return null;
   payment=verify(matches[0],a);
  }
  return verify(payment,a);
 }
 async function adjustments(a){
  const payment=await read(a);
  if(payment?.status!=='paid')throw Error('TERMINAL_PAYMENT_CONFLICT');
  return readAdjustments(request,payment,{review:!!a.adjustment});
 }
 async function refund(a,command,fresh){
  if(a.state!=='booked')throw Error('TERMINAL_NOT_BOOKED');
  return providerRefund(request,await read(a),command,fresh,false);
 }
 return {ready,start,read,adjustments,refund,terminalId,profileId};
}

export async function terminalStep(db,terminal,order,existing){
 const {companyId,restaurantId,requestKey,fingerprint,totalCents}=order;
 if(!existing){
  if(!await terminal.ready())return {status:'unavailable'};
  const a=(await db.query(`INSERT INTO pos_terminal_attempts
   (company_id,restaurant_id,request_key,fingerprint,amount_cents,attempt_id,profile_id,terminal_id,state)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,'reserved') ON CONFLICT DO NOTHING RETURNING *`,
   [companyId,restaurantId,requestKey,fingerprint,totalCents,randomUUID(),terminal.profileId,terminal.terminalId])).rows[0];
  return a?{status:'processing',start:()=>terminal.start(db,a)}:{status:'busy'};
 }
 if(existing.state==='declined')return {status:'declined'};
 if(existing.state==='booked'||existing.amount_cents!==totalCents)throw Error('TERMINAL_CONFLICT');
 const p=await terminal.read(existing);
 if(!p)return {status:'processing'};
 const booked=p.status==='paid'&&typeof p.paidAt==='string'&&Number.isFinite(Date.parse(p.paidAt));
 const declined=['failed','expired','canceled'].includes(p.status);
 await db.query('UPDATE pos_terminal_attempts SET provider_id=$2,state=$3 WHERE attempt_id=$1',
  [existing.attempt_id,p.id,booked?'booked':declined?'declined':'open']);
 return {status:booked?'paid':declined?'declined':'processing'};
}

// Claim a bounded batch before provider I/O. Only settled sales with a receipt qualify.
export async function syncTerminalReceipts(pool,resolve=terminalFor){
 const due=await pool.query(`UPDATE pos_terminal_attempts SET next_check_at=now()+interval '10 minutes'
  WHERE attempt_id IN (SELECT attempt_id FROM pos_terminal_attempts WHERE state='booked'
   AND next_check_at<=now() AND (created_at>now()-interval '121 days' OR adjustment->>'verified'='false'
   OR (adjustment->>'disputed')::bigint>0) ORDER BY next_check_at LIMIT 20 FOR UPDATE SKIP LOCKED)
  RETURNING *`);
 let failed=false;
 for(const a of due.rows){
  try{
   const terminal=resolve(a.restaurant_id,a.company_id);
   if(!terminal)throw Error('TERMINAL_MISSING');
   const result=await terminal.adjustments(a);
   const db=await pool.connect();
   try{
    await db.query('BEGIN');
    const receipt=(await db.query(`SELECT r.id FROM pos_checkout_requests q JOIN receipts r ON r.order_id=q.order_id
     JOIN orders o ON o.id=q.order_id WHERE q.company_id=$1 AND q.request_key=$2 AND q.fingerprint=$3 AND o.restaurant_id=$4 FOR SHARE`,
     [a.company_id,a.request_key,a.fingerprint,a.restaurant_id])).rows[0];
    if(!receipt)throw Error('TERMINAL_RECEIPT_MISSING');
    if(result)await recordAdjustments(db,receipt.id,a.provider_id,result);
    await db.query(`UPDATE pos_terminal_attempts SET adjustment=$2,next_check_at=now()+interval '6 hours' WHERE attempt_id=$1`,
     [a.attempt_id,result]);
    await db.query('COMMIT');
   }catch(error){await db.query('ROLLBACK');throw error}finally{db.release()}
  }catch{failed=true}
 }
 if(failed)throw Error('TERMINAL_RECONCILIATION_INCOMPLETE');
}
