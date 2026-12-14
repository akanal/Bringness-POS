import {createHash,randomUUID} from 'node:crypto';
const cookieName='__Host-bringness-customer';
const emailValid=s=>typeof s==='string'&&s.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
export async function migrateGiftCustomers(db){
 await db.query('CREATE TABLE IF NOT EXISTS restaurant_gift_customers(id uuid PRIMARY KEY,email text NOT NULL UNIQUE,created_at timestamptz NOT NULL DEFAULT now())');
}
// Same verified session as the delivery storefront; only this isolated feature
// uses the UUID mapping. Lock current session through the calling transaction.
export async function giftCustomer(db,req){
 const cookies=String(req.headers.cookie??'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookieName+'='));
 if(cookies.length!==1)return null;
 const token=cookies[0].slice(cookieName.length+1);if(!/^[a-f0-9]{64}$/.test(token))return null;
 const row=(await db.query('SELECT email FROM storefront_customer_sessions WHERE token_hash=$1 AND expires_at>clock_timestamp() FOR SHARE',[createHash('sha256').update(token).digest('hex')])).rows[0];
 if(!emailValid(row?.email))return null;
 const email=row.email.trim().toLowerCase();
 const existing=(await db.query('SELECT id,email FROM restaurant_gift_customers WHERE email=$1',[email])).rows[0];if(existing)return existing;
 return (await db.query('INSERT INTO restaurant_gift_customers(id,email) VALUES($1,$2) ON CONFLICT(email) DO UPDATE SET email=EXCLUDED.email RETURNING id,email',[randomUUID(),email])).rows[0];
}
export async function resolveGiftContact(db,buyerId){
 const row=(await db.query('SELECT id,email FROM restaurant_gift_customers WHERE id=$1',[buyerId])).rows[0];
 return row&&emailValid(row.email)?{buyerId:row.id,email:row.email,verified:true}:null;
}
