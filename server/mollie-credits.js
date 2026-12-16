import {migrateRefundCommands,reserveRefund,finishRefund} from './mollie-refund-command.js';
import {recordDeliveryEventInTransaction} from './delivery-commission-ledger.js';
import {lineDiscount} from './sale-discount.js';
import {readJsonObject} from './http-body.js';
import {createHash} from 'node:crypto';

const hash=value=>createHash('sha256').update(value).digest('hex');
const reject=()=>{throw Object.assign(Error('Belegpositionen, Erstattungsbetrag und Freigabe prüfen.'),{status:409})};

export async function migrateCredits(db){
 await migrateRefundCommands(db);
 await db.query(`CREATE TABLE IF NOT EXISTS mollie_credit_notes(
 id bigserial PRIMARY KEY, receipt_id uuid NOT NULL, provider_id text NOT NULL,
 refunded_cents integer NOT NULL CHECK(refunded_cents>0), lines jsonb NOT NULL,
 event_ids jsonb NOT NULL, actor_id uuid, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(receipt_id,refunded_cents))`);
}

// Cumulative allocation avoids penny drift across successive partial credits.
// A chargeback never implies a taxable return of goods.
export async function creditReceipt(db,receiptId,paymentId,adjustment,selection=null,actor=null,delivery=null){
 if(!adjustment?.verified||!adjustment.refunded||adjustment.disputed)return null;
 const receipt=(await db.query(`SELECT r.order_id,o.total_cents,to_jsonb(r)->'sale_adjustment' discount
  FROM receipts r JOIN orders o ON o.id=r.order_id WHERE r.id=$1 FOR UPDATE OF r`,[receiptId])).rows[0];
 if(!receipt||adjustment.refunded>receipt.total_cents)reject();
 const events=adjustment.events.filter(e=>e.kind==='refund');
 if(events.reduce((n,e)=>n+e.cents,0)!==adjustment.refunded)reject();
 const previous=(await db.query('SELECT * FROM mollie_credit_notes WHERE receipt_id=$1 ORDER BY id',[receiptId])).rows;
 const latest=previous.at(-1);
 if(latest?.refunded_cents===adjustment.refunded)return latest;
 if(latest&&(latest.refunded_cents>adjustment.refunded||latest.provider_id!==paymentId))reject();
 const full=adjustment.refunded===receipt.total_cents;
 if(!full&&!selection)return null;
 const prior=previous.flatMap(p=>p.lines);
 const items=(await db.query('SELECT * FROM order_items WHERE order_id=$1 ORDER BY id',[receipt.order_id])).rows;
 const selected=new Map();
 if(!full){
  if(!actor||!Array.isArray(selection)||!selection.length||selection.length>250)reject();
  for(const entry of selection){
   if(!entry||selected.has(entry.itemId)||!Number.isSafeInteger(entry.grossCents)||entry.grossCents<=0)reject();
   selected.set(entry.itemId,entry.grossCents);
  }
 }
 const lines=[];
 let total=0;
 for(const item of items){
  const gross=Number(item.unit_price_cents)*Number(item.quantity)-lineDiscount(receipt.discount,item.product_id);
  const rate=Number(item.tax_rate_snapshot);
  if(!Number.isSafeInteger(gross)||gross<0||!Number.isFinite(rate)||rate<0)reject();
  total+=gross;
  const used=prior.filter(l=>l.itemId===item.id).reduce((n,l)=>n+l.grossCents,0);
  const amount=full?gross-used:selected.get(item.id)||0;
  selected.delete(item.id);
  if(!amount)continue;
  if(amount<0||amount+used>gross)reject();
  const net=cents=>Math.round(cents*10000/(10000+Math.round(rate*100)));
  const netCents=net(used+amount)-net(used);
  lines.push({itemId:item.id,productId:item.product_id,name:item.product_name_snapshot,taxRate:rate,
   grossCents:amount,netCents,taxCents:amount-netCents});
 }
 if(selected.size||total!==receipt.total_cents||lines.reduce((n,l)=>n+l.grossCents,0)!==adjustment.refunded-(latest?.refunded_cents||0))reject();
 if(delivery){
  const refundedGoodsNetCents=prior.concat(lines).reduce((sum,line)=>sum+(line.productId?line.netCents:0),0);
  await recordDeliveryEventInTransaction(db,{...delivery,event:{id:'credit:'+paymentId+':'+adjustment.refunded,
   kind:'refund',paymentReference:'intent:'+delivery.orderId,refundedGoodsNetCents}});
 }
 const seen=new Set(previous.flatMap(p=>p.event_ids));
 const ids=events.filter(e=>!seen.has(e.id)).map(e=>e.id);
 if(events.filter(e=>!seen.has(e.id)).reduce((n,e)=>n+e.cents,0)!==adjustment.refunded-(latest?.refunded_cents||0))reject();
 return (await db.query(`INSERT INTO mollie_credit_notes(receipt_id,provider_id,refunded_cents,lines,event_ids,actor_id)
  VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[receiptId,paymentId,adjustment.refunded,JSON.stringify(lines),JSON.stringify(ids),actor])).rows[0];
}

// The operator assigns already confirmed provider money to original receipt lines.
// Only the distinct, explicitly enabled refunds route may send money.
export async function handleCreditNotes(req,res,pool,refundProvider,locations=[]){
 const match=/^\/api\/v1\/receipts\/([a-f0-9-]{36})\/mollie-(credits|refunds)$/.exec(new URL(req.url,'http://local').pathname);
 if(!match)return false;
 const refund=match[2]==='refunds';
 if(refund&&(!refundProvider||req.method!=='POST')){res.writeHead(405,{'cache-control':'no-store'});res.end();return true;}
 const send=(status,value)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(value));return true};
 const token=/^Bearer (\S{1,512})$/.exec(req.headers.authorization||'')?.[1];
 if(!token)return send(401,{error:'Bitte anmelden.'});
 if(!['GET','POST'].includes(req.method))return send(405,{error:'Methode nicht erlaubt.'});
 const db=await pool.connect();
 try{
  const input=req.method==='POST'?await readJsonObject(req,{maxBytes:32000}):null;
  await db.query('BEGIN');
  const actor=(await db.query(`SELECT u.id,u.company_id FROM sessions s JOIN users u ON u.id=s.user_id
   WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active' AND NOT coalesce(u.must_change_password,false)
   AND u.role IN ('owner','admin') FOR SHARE OF u,s`,[hash(token)])).rows[0];
  if(!actor)throw Object.assign(Error(),{status:403});
  const receipt=(await db.query(`SELECT rc.id,rc.order_id,rc.receipt_number,o.total_cents FROM receipts rc JOIN orders o ON o.id=rc.order_id
   JOIN restaurants r ON r.id=o.restaurant_id WHERE rc.id=$1 AND r.company_id=$2 FOR UPDATE OF rc`,[match[1],actor.company_id])).rows[0];
  if(!receipt)throw Object.assign(Error(),{status:404});
  const payment=(await db.query(`SELECT provider_payment_id provider_id,adjustment,restaurant_id,quote->>'mode' AS mode,company_id,pos_order_id AS order_id FROM delivery_checkout_intents
    WHERE pos_order_id=$1 AND company_id=$2 UNION ALL
    SELECT t.provider_id,t.adjustment,t.restaurant_id,'terminal',t.company_id,q.order_id FROM pos_terminal_attempts t JOIN pos_checkout_requests q USING(company_id,request_key)
    WHERE q.order_id=$1 AND t.company_id=$2 AND t.state='booked'`,[receipt.order_id,actor.company_id])).rows;
  if(payment.length!==1)reject();
  const {provider_id,adjustment}=payment[0];
  if(req.method==='POST'){
   const unlock=req.headers['x-personnel-unlock'];
   if(!unlock||!(await db.query('SELECT 1 FROM personnel_unlocks WHERE token_hash=$1 AND session_hash=$2 AND user_id=$3 AND expires_at>now() FOR SHARE',[hash(unlock),hash(token),actor.id])).rows.length)
    throw Object.assign(Error(),{status:403});
   if(refund){
    if(!locations.includes(payment[0].restaurant_id)||!input)throw Object.assign(Error(),{status:403});
    const operation=await reserveRefund(db,receipt,payment[0],input,actor.id);
    await db.query('COMMIT');
    const status=await finishRefund(db,payment[0],operation,refundProvider);
    return send(status==='refunded'?200:202,{requestKey:input.requestKey,status});
   }
   if(!input||!adjustment?.verified||adjustment.disputed||!adjustment.refunded||input.refundedCents!==adjustment.refunded)reject();
   if(!Array.isArray(input.lines))reject();
   await creditReceipt(db,receipt.id,provider_id,adjustment,input.lines,actor.id,
    payment[0].mode==='delivery'?{restaurantId:payment[0].restaurant_id,orderId:receipt.order_id}:null);
  }
  const credits=(await db.query('SELECT id,refunded_cents,lines,event_ids,created_at FROM mollie_credit_notes WHERE receipt_id=$1 ORDER BY id',[receipt.id])).rows;
  const items=(await db.query('SELECT id,product_name_snapshot,quantity,unit_price_cents,tax_rate_snapshot FROM order_items WHERE order_id=$1 ORDER BY id',[receipt.order_id])).rows;
  const commands=(await db.query('SELECT state,cents,refund_id FROM mollie_refund_commands WHERE receipt_id=$1 ORDER BY created_at DESC',[receipt.id])).rows;
  const waiting=commands.some(c=>!['failed','canceled'].includes(c.state)&&(c.state!=='refunded'||!adjustment?.events?.some(e=>e.kind==='refund'&&e.id===c.refund_id&&e.cents===c.cents)));
  const refundEnabled=!!refundProvider&&locations.includes(payment[0].restaurant_id)&&!waiting&&(!adjustment||(adjustment.verified&&!adjustment.disputed));
  await db.query('COMMIT');
  return send(200,{refundEnabled,waiting,lastState:commands[0]?.state,totalCents:receipt.total_cents,receiptNumber:receipt.receipt_number,items,adjustment,credits});
 }catch(e){
  await db.query('ROLLBACK');
  return send(e.status||503,{error:'Gutschrift nicht verfügbar. Freigabe und Belegzuordnung prüfen.'});
 }finally{db.release()}
}
