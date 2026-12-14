import {createGiftReminders} from './restaurant-gift-reminders.js';
import {resolveGiftContact} from './restaurant-gift-customers.js';

// Deliberately separate from SMTP and the transactional mail queue.
// A preview reminder can never become a real outbound email.
export async function migrateGiftPreviewMail(db){
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_preview_mail(
 dedupe text PRIMARY KEY,recipient text NOT NULL,payload jsonb NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','simulated','suppressed')),
 created_at timestamptz NOT NULL DEFAULT now(),checked_at timestamptz)`);
}
export function createGiftPreviewMail(pool,{isolated=false,enabled=false,clock=()=>new Date(),resolveContact=resolveGiftContact}={}){
 if(!isolated||!enabled)throw Error('GIFT_PREVIEW_MAIL_DISABLED');
 const reminders=createGiftReminders(pool,{preview:true,clock,resolveContact,
 enqueueMail:async(db,key,recipient,payload)=>db.query('INSERT INTO restaurant_gift_preview_mail(dedupe,recipient,payload) VALUES($1,$2,$3)',[key,recipient,JSON.stringify(payload)])});
 let running=false;
 return async function tick(){
 if(running)return {skipped:true,paymentMode:'test'};
 running=true;
 try{
 const result=await reminders.tick();
 const rows=(await pool.query("SELECT dedupe,recipient,payload FROM restaurant_gift_preview_mail WHERE state='pending' ORDER BY created_at,dedupe LIMIT 100")).rows;
 let simulated=0,suppressed=0;
 for(const row of rows){
 const message=await reminders.resolveMail(row.payload,row.recipient);
 const state=message?'simulated':'suppressed';
 const changed=await pool.query("UPDATE restaurant_gift_preview_mail SET state=$2,checked_at=now() WHERE dedupe=$1 AND state='pending' RETURNING dedupe",[row.dedupe,state]);
 if(changed.rows.length){if(message)simulated++;else suppressed++;}
 }
 return {...result,simulated,suppressed};
 }finally{running=false;}
 };
}
