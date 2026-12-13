import {createHash} from 'node:crypto';
import {readJsonObject} from './http-body.js';
import {createGiftOfferStore} from './restaurant-gift-offers.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(status,message)=>Object.assign(Error(message),{status});
const send=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));return true};
export function createRestaurantGiftHttp(pool,{enabled=false,verifyArtwork}={}){
 return async (req,res)=>{
 const url=new URL(req.url,'http://local');
 if(url.pathname!=='/api/v1/restaurant-gifts')return false;
 if(!enabled)return send(res,404,{error:'Geschenkkarten noch nicht freigeschaltet.'});
 if(!['GET','POST'].includes(req.method))return send(res,405,{error:'Methode nicht erlaubt.'});
 let db;
 try{
 const token=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization||'')?.[1];
 if(!token)throw fail(401,'Bitte anmelden.');
 const rid=url.searchParams.get('restaurantId');if(!uuid.test(rid||''))throw fail(400,'Betrieb auswählen.');
 let body;
 if(req.method==='POST'){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw fail(415,'JSON erforderlich.');
 body=await readJsonObject(req,{maxBytes:8192});
 }
 db=await pool.connect();await db.query('BEGIN');
 const u=(await db.query(`SELECT u.id,u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id
 WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u`,[createHash('sha256').update(token).digest('hex')])).rows[0];
 if(!u)throw fail(401,'Bitte anmelden.');
 const r=(await db.query('SELECT id,name,company_id FROM restaurants WHERE id=$1 FOR SHARE',[rid])).rows[0];
 if(!r)throw fail(404,'Betrieb nicht gefunden.');
 const permission=(await db.query('SELECT user_id FROM platform_admins WHERE user_id=$1 AND active=true FOR SHARE',[u.id])).rows[0];
 const owner=u.role==='owner'&&u.company_id===r.company_id;
 if(!owner&&!permission)throw fail(404,'Betrieb nicht gefunden.');
 const actor={active:true,userId:u.id,companyId:u.company_id,role:u.role,restaurantId:r.id,platformAdmin:Boolean(permission)};
 const store=createGiftOfferStore(db,{verifyArtwork});let offer;
 if(body){
 switch(body.action){
 case 'create':offer=await store.create(actor,r.company_id,body.draft,body.requestId);break;
 case 'edit':offer=await store.edit(actor,r.company_id,body.id,body.revision,body.draft);break;
 case 'approve':offer=await store.approve(actor,r.company_id,body.id,body.revision);break;
 case 'withdraw':offer=await store.withdraw(actor,r.company_id,body.id,body.revision);break;
 default:throw fail(400,'Aktion nicht verfügbar.');
 }
 }
 const offers=await store.list(actor,r.company_id);
 await db.query('COMMIT');return send(res,200,{restaurant:{id:r.id,name:r.name},mayApprove:owner,offers,offer});
 }catch(e){
 if(db)await db.query('ROLLBACK').catch(()=>{});
 const known={FORBIDDEN:403,STALE_OR_UNAVAILABLE:409,ARTWORK_UNVERIFIED:400,INVALID_ID:400,INVALID_TEXT:400,INVALID_LIMIT:400,INVALID_DESIGN:400,INVALID_DRAFT:400,INVALID_REVISION:400};
 const status=e.status||known[e.message]||500;return send(res,status,{error:status===500?'Gutscheinverwaltung derzeit nicht verfügbar.':status===409?'Stand geändert. Bitte neu laden.':status===403?'Keine Berechtigung.':e.status?e.message:'Bitte Eingaben prüfen.'});
 }finally{db?.release()}
 };
}
