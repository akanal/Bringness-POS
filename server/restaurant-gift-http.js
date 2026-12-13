import {createHash} from 'node:crypto';
import {readJsonObject} from './http-body.js';
import {saveGiftMedia,giftArtwork,createGiftSupport,listGiftSupport} from './restaurant-gift-media.js';
import {createGiftOfferStore} from './restaurant-gift-offers.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(status,message)=>Object.assign(Error(message),{status});
const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));return true};
export function createRestaurantGiftHttp(pool,{enabled=false,enqueueMail,readStats}={}){
 return async (req,res)=>{
 const url=new URL(req.url,'http://local');
 const adminList=url.pathname==='/api/v1/restaurant-gifts/admin';
 if(!adminList&&url.pathname!=='/api/v1/restaurant-gifts')return false;
 if(!enabled)return send(res,404,{error:'Geschenkkarten noch nicht freigeschaltet.'});
 if(adminList&&req.method!=='GET')return send(res,405,{error:'Methode nicht erlaubt.'});
 if(!['GET','POST'].includes(req.method))return send(res,405,{error:'Methode nicht erlaubt.'});
 let db;
 try{
 const token=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization||'')?.[1];
 if(!token)throw fail(401,'Bitte anmelden.');
 const rid=url.searchParams.get('restaurantId');if(!adminList&&!uuid.test(rid||''))throw fail(400,'Betrieb auswählen.');
 let body;
 if(req.method==='POST'){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw fail(415,'JSON erforderlich.');
 body=await readJsonObject(req,{maxBytes:210000});
 }
 db=await pool.connect();await db.query('BEGIN');
 const u=(await db.query(`SELECT u.id,u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id
 WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u`,[createHash('sha256').update(token).digest('hex')])).rows[0];
 if(!u)throw fail(401,'Bitte anmelden.');
 if(adminList){
 const permission=(await db.query('SELECT user_id FROM platform_admins WHERE user_id=$1 AND active=true FOR SHARE',[u.id])).rows[0];
 if(!permission)throw fail(403,'Plattformzugriff erforderlich.');
 const q=(url.searchParams.get('q')||'').trim();if(q.length>100)throw fail(400,'Suchbegriff zu lang.');
 const rows=(await db.query(`SELECT r.id,r.name,r.company_id,
 (SELECT count(*)::int FROM restaurant_gift_support g JOIN support_conversations c ON c.id=g.conversation_id
 WHERE g.restaurant_id=r.id AND c.status='needs_admin') AS help_count,
 (SELECT count(*)::int FROM restaurant_gift_offers o WHERE o.restaurant_id=r.id AND o.state='draft') AS draft_count
 FROM restaurants r WHERE $1='' OR strpos(lower(r.name),lower($1))>0
 ORDER BY help_count DESC,r.name,r.id LIMIT 101`,[q])).rows;
 await db.query('COMMIT');
 return send(res,200,{restaurants:rows.slice(0,100),more:rows.length>100,paymentMode:'test'});
 }

 const r=(await db.query('SELECT id,name,company_id,logo_data FROM restaurants WHERE id=$1 FOR UPDATE',[rid])).rows[0];
 if(!r)throw fail(404,'Betrieb nicht gefunden.');
 const permission=(await db.query('SELECT user_id FROM platform_admins WHERE user_id=$1 AND active=true FOR SHARE',[u.id])).rows[0];
 const owner=u.role==='owner'&&u.company_id===r.company_id;
 if(!owner&&!permission)throw fail(404,'Betrieb nicht gefunden.');
 const actor={active:true,userId:u.id,companyId:u.company_id,role:u.role,restaurantId:r.id,platformAdmin:Boolean(permission)};
 const store=createGiftOfferStore(db,{verifyArtwork:async(company,id)=>company===r.company_id&&Boolean(await giftArtwork(db,r.id,id))});let offer,conversationId;
 if(body){
 switch(body.action){
 case 'create':{const draft={...body.draft};if(body.image){draft.design='custom';draft.artworkId=await saveGiftMedia(db,r.id,'artwork',body.image)}offer=await store.create(actor,r.company_id,draft,body.requestId);break;}
 case 'support':if(!owner)throw fail(403,'Nur der Betreiber kann Hilfe anfordern.');conversationId=await createGiftSupport(db,{restaurant:r.id,company:r.company_id,user:u.id,requestId:body.requestId,message:body.message,attachment:body.attachment,enqueueMail});break;
 case 'edit':offer=await store.edit(actor,r.company_id,body.id,body.revision,body.draft);break;
 case 'approve':offer=await store.approve(actor,r.company_id,body.id,body.revision);break;
 case 'withdraw':offer=await store.withdraw(actor,r.company_id,body.id,body.revision);break;
 default:throw fail(400,'Aktion nicht verfügbar.');
 }
 }
 const artworkId=url.searchParams.get('artworkId');if(req.method==='GET'&&artworkId){if(!uuid.test(artworkId))throw fail(400,'Ungültiges Motiv.');const image=await giftArtwork(db,r.id,artworkId);if(!image)throw fail(404,'Motiv nicht gefunden.');await db.query('COMMIT');return send(res,200,{image});}
 const offers=await store.list(actor,r.company_id);
 const support=await listGiftSupport(db,r.id);
 const stats=readStats?await readStats(db,r.id,r.company_id):null;
 const logo=typeof r.logo_data==='string'&&r.logo_data.length<=200000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.logo_data)?r.logo_data:null;
 await db.query('COMMIT');return send(res,200,{restaurant:{id:r.id,name:r.name,logo},mayApprove:owner,offers,offer,support,conversationId,stats});
 }catch(e){
 if(db)await db.query('ROLLBACK').catch(()=>{});
 const known={FORBIDDEN:403,STALE_OR_UNAVAILABLE:409,ARTWORK_UNVERIFIED:400,INVALID_ID:400,INVALID_TEXT:400,INVALID_LIMIT:400,INVALID_DESIGN:400,INVALID_DRAFT:400,INVALID_REVISION:400,INVALID_IMAGE:400,INVALID_SUPPORT:400,MEDIA_LIMIT:429,SUPPORT_LIMIT:429};
 const status=e.status||known[e.message]||500;return send(res,status,{error:status===500?'Gutscheinverwaltung derzeit nicht verfügbar.':status===409?'Stand geändert. Bitte neu laden.':status===403?'Keine Berechtigung.':e.status?e.message:'Bitte Eingaben prüfen.'});
 }finally{db?.release()}
 };
}
