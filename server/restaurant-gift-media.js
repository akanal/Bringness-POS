import {createHash,randomUUID} from 'node:crypto';
import {createCanvas,loadImage} from '@napi-rs/canvas';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest=x=>createHash('sha256').update(x).digest('hex');
export async function sanitizeGiftPng(value){
 const match=typeof value==='string'&&/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!match||value.length>200000)throw Error('INVALID_IMAGE');
 const b=Buffer.from(match[1],'base64');
 if(b.toString('base64')!==match[1]||b.length<33||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.readUInt32BE(8)!==13||b.toString('ascii',12,16)!=='IHDR')throw Error('INVALID_IMAGE');
 const w=b.readUInt32BE(16),h=b.readUInt32BE(20);if(!w||!h||w>1200||h>1200)throw Error('INVALID_IMAGE');
 try{const image=await loadImage(b);if(image.width!==w||image.height!==h)throw Error();
 const canvas=createCanvas(w,h);canvas.getContext('2d').drawImage(image,0,0);
 const png=canvas.toBuffer('image/png');if(png.length>150000)throw Error();return 'data:image/png;base64,'+png.toString('base64');
 }catch{throw Error('INVALID_IMAGE')}
}
export async function migrateGiftMedia(db){
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_media(id uuid PRIMARY KEY,restaurant_id uuid NOT NULL REFERENCES restaurants(id),kind text NOT NULL CHECK(kind IN ('artwork','support')),digest text NOT NULL,image text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(restaurant_id,kind,digest))`);
 await db.query(`CREATE TABLE IF NOT EXISTS restaurant_gift_support(restaurant_id uuid NOT NULL REFERENCES restaurants(id),request_id uuid NOT NULL,actor_id uuid NOT NULL REFERENCES users(id),conversation_id uuid NOT NULL REFERENCES support_conversations(id),request_hash text NOT NULL,attachment_id uuid REFERENCES restaurant_gift_media(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(restaurant_id,request_id))`);
}
export async function saveGiftMedia(db,restaurant,kind,value){
 const image=await sanitizeGiftPng(value),hash=digest(image);
 const existing=(await db.query('SELECT id FROM restaurant_gift_media WHERE restaurant_id=$1 AND kind=$2 AND digest=$3',[restaurant,kind,hash])).rows[0];if(existing)return existing.id;
 const count=(await db.query('SELECT count(*)::int n FROM restaurant_gift_media WHERE restaurant_id=$1',[restaurant])).rows[0].n;
 if(count>=100)throw Error('MEDIA_LIMIT');
 const row=(await db.query(`INSERT INTO restaurant_gift_media(id,restaurant_id,kind,digest,image) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(restaurant_id,kind,digest) DO UPDATE SET digest=EXCLUDED.digest RETURNING id`,[randomUUID(),restaurant,kind,hash,image])).rows[0];return row.id;
}
export async function giftArtwork(db,restaurant,id){
 return (await db.query("SELECT image FROM restaurant_gift_media WHERE restaurant_id=$1 AND id=$2 AND kind='artwork'",[restaurant,id])).rows[0]?.image??null;
}
export async function createGiftSupport(db,{restaurant,company,user,requestId,message,attachment,enqueueMail}){
 if(!uuid.test(requestId||'')||typeof message!=='string'||!message.trim()||message.length>2000)throw Error('INVALID_SUPPORT');
 const text=message.trim();const attachmentId=attachment?await saveGiftMedia(db,restaurant,'support',attachment):null;
 const hash=digest(JSON.stringify([text,attachmentId]));
 const previous=(await db.query('SELECT * FROM restaurant_gift_support WHERE restaurant_id=$1 AND request_id=$2',[restaurant,requestId])).rows[0];
 if(previous){if(previous.actor_id!==user||previous.request_hash!==hash)throw Error('STALE_OR_UNAVAILABLE');return previous.conversation_id}
 const count=(await db.query("SELECT count(*)::int n FROM restaurant_gift_support WHERE restaurant_id=$1 AND created_at>now()-interval '1 day'",[restaurant])).rows[0].n;
 if(count>=10)throw Error('SUPPORT_LIMIT');
 const chat=(await db.query("INSERT INTO support_conversations(company_id,user_id,subject,status) VALUES($1,$2,'Geschenkkarten – Gestaltungshilfe','needs_admin') RETURNING id",[company,user])).rows[0];
 await db.query("INSERT INTO support_messages(conversation_id,author_kind,author_user_id,content) VALUES($1,'customer',$2,$3)",[chat.id,user,text+(attachmentId?'\nPrivate Bildvorlage in der Gutscheinverwaltung verfügbar.':'')]);
 await db.query('INSERT INTO restaurant_gift_support(restaurant_id,request_id,actor_id,conversation_id,request_hash,attachment_id) VALUES($1,$2,$3,$4,$5,$6)',[restaurant,requestId,user,chat.id,hash,attachmentId]);
 if(typeof enqueueMail!=='function')throw Error('MAIL_QUEUE_UNAVAILABLE');
 await enqueueMail(db,'gift-support:'+chat.id,'info@bringness.de',{kind:'gift_support',subject:'Bringness – Neue Geschenkkarten-Hilfsanfrage',text:'Eine neue Gestaltungsanfrage ist im Admin-Supportbereich verfügbar. Vorgang: '+chat.id+'\nhttps://bringness.de/admin/'});
 return chat.id;
}
export async function listGiftSupport(db,restaurant){
 return (await db.query(`SELECT g.conversation_id,g.created_at,c.status,m.image,(SELECT sm.content FROM support_messages sm WHERE sm.conversation_id=g.conversation_id AND sm.author_kind='customer' AND sm.author_user_id=g.actor_id ORDER BY sm.id LIMIT 1) message FROM restaurant_gift_support g JOIN support_conversations c ON c.id=g.conversation_id LEFT JOIN restaurant_gift_media m ON m.id=g.attachment_id AND m.restaurant_id=g.restaurant_id AND m.kind='support' WHERE g.restaurant_id=$1 ORDER BY g.created_at DESC LIMIT 10`,[restaurant])).rows;
}
