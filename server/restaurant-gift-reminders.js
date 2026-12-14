import {dueGiftReminder} from './restaurant-gift-policy.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dateString=v=>typeof v==='string'?v.slice(0,10):v.toISOString().slice(0,10);
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const euro=c=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(c/100);
const emailValid=s=>typeof s==='string'&&s.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
export function berlinGiftDate(now=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const get=k=>parts.find(p=>p.type===k).value;return get('year')+'-'+get('month')+'-'+get('day')}
export async function migrateGiftReminders(db){
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_reminders(voucher_id uuid NOT NULL REFERENCES restaurant_gift_vouchers(id),milestone integer NOT NULL CHECK(milestone IN (90,30,7)),recipient text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(voucher_id,milestone))`);
 await db.query('CREATE TABLE IF NOT EXISTS restaurant_gift_reminder_deferrals(voucher_id uuid PRIMARY KEY REFERENCES restaurant_gift_vouchers(id),retry_after date NOT NULL)');
}
const select=`SELECT v.id,v.expiry,v.remaining_cents,v.usable,s.state,s.buyer_id,r.name restaurant_name FROM restaurant_gift_vouchers v JOIN restaurant_gift_sales s ON s.id=v.sale_id JOIN restaurants r ON r.id=s.restaurant_id`;
// Only for the isolated TEST ledger; no automatic production email worker.
// resolveContact must return verified contact for the exact buyer ID. It is not
// allowed to trust a submitted email or a merchant-supplied address.
export function createGiftReminders(pool,{preview=false,resolveContact,enqueueMail,clock=()=>new Date()}={}){
 if(!preview||typeof resolveContact!=='function'||typeof enqueueMail!=='function')throw Error('GIFT_REMINDERS_DISABLED');
 async function contact(db,buyer){const c=await resolveContact(db,buyer);return c?.verified===true&&c.buyerId===buyer&&emailValid(c.email)?c.email.toLowerCase():null}
 async function tx(fn){const db=await pool.connect();try{await db.query('BEGIN');const r=await fn(db);await db.query('COMMIT');return r}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}}
 async function history(db,voucher){return (await db.query('SELECT milestone FROM restaurant_gift_reminders WHERE voucher_id=$1',[voucher])).rows.map(r=>r.milestone)}
 async function rowFor(db,id){return (await db.query(select+' WHERE v.id=$1 FOR UPDATE OF v',[id])).rows[0]}
 const due=(r,today,sentDays)=>dueGiftReminder({today,expiry:dateString(r.expiry),remainingCents:r.remaining_cents,paymentVerified:r.state==='issued',usable:r.usable,sentDays});
 return {
 async tick({limit=100}={}){
 const today=berlinGiftDate(clock());if(!validDate(today)||!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('INVALID_REMINDER_INPUT');
 // Exclude already scheduled milestone before limiting, preventing old rows
 // from indefinitely blocking newer ones.
 const ids=(await pool.query(`SELECT v.id FROM restaurant_gift_vouchers v JOIN restaurant_gift_sales s ON s.id=v.sale_id
 WHERE s.state='issued' AND v.usable AND v.remaining_cents>0 AND v.expiry>$1::date AND v.expiry<=$1::date+90
 AND NOT EXISTS(SELECT 1 FROM restaurant_gift_reminder_deferrals d WHERE d.voucher_id=v.id AND d.retry_after>$1::date)
 AND NOT EXISTS(SELECT 1 FROM restaurant_gift_reminders m WHERE m.voucher_id=v.id AND m.milestone=CASE WHEN v.expiry-$1::date<=7 THEN 7 WHEN v.expiry-$1::date<=30 THEN 30 ELSE 90 END)
 ORDER BY v.expiry,v.id LIMIT $2`,[today,limit])).rows;
 let queued=0,unavailable=0;
 for(const {id} of ids){
 const result=await tx(async db=>{
 const r=await rowFor(db,id);if(!r)return 'skip';
 const milestone=due(r,today,await history(db,id));if(!milestone)return 'skip';
 const recipient=await contact(db,r.buyer_id);if(!recipient){await db.query('INSERT INTO restaurant_gift_reminder_deferrals(voucher_id,retry_after) VALUES($1,$2::date+1) ON CONFLICT(voucher_id) DO UPDATE SET retry_after=EXCLUDED.retry_after',[id,today]);return 'unavailable';}
 await db.query('INSERT INTO restaurant_gift_reminders(voucher_id,milestone,recipient) VALUES($1,$2,$3)',[id,milestone,recipient]);
 // Payload intentionally excludes the bearer code, balance and unverified URL.
 await enqueueMail(db,'gift-reminder:'+id+':'+milestone,recipient,{kind:'gift_reminder',voucherId:id,milestone});
 return 'queued';
 });if(result==='queued')queued++;if(result==='unavailable')unavailable++;
 }
 return {queued,unavailable,paymentMode:'test'};
 },
 // Must be called by the mail worker immediately before submission; no
 // queued message may use a stale balance, expired voucher or wrong address.
 async resolveMail(message,recipient){
 if(message?.kind!=='gift_reminder'||!uuid.test(message.voucherId||'')||![90,30,7].includes(message.milestone)||!emailValid(recipient))return null;
 return tx(async db=>{
 const r=await rowFor(db,message.voucherId);if(!r)return null;
 const record=(await db.query('SELECT recipient FROM restaurant_gift_reminders WHERE voucher_id=$1 AND milestone=$2',[r.id,message.milestone])).rows[0];
 if(!record||record.recipient!==recipient||await contact(db,r.buyer_id)!==recipient)return null;
 const today=berlinGiftDate(clock()),milestone=due(r,today,[]);if(milestone!==message.milestone)return null;
 const expiry=dateString(r.expiry);
 return {subject:'Bringness – Dein Restaurantgutschein',text:'Hallo,\n\nDein Gutschein von '+r.restaurant_name+' hat noch '+euro(r.remaining_cents)+' Restguthaben. Das vorgesehene Gültigkeitsdatum ist '+expiry.split('-').reverse().join('.')+'.\n\nBitte prüfe deinen Gutschein im Kundenkonto: https://bringness.de/shop/customer.html\n\nDein Bringness-Team'};
 });
 }
 };
}
