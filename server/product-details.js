import crypto from 'node:crypto';
import {readJsonObject} from './http-body.js';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const details=p=>({name:p.name,priceCents:p.price_cents,categoryId:p.category_id,tax:Number(p.tax_rate)});
const version=p=>digest(JSON.stringify(details(p)));
export function createProductDetails(pool){return async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),match=url.pathname.match(/^\/api\/v1\/products\/([^/]+)\/details$/);if(!match)return false;
 const send=(status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));return true;};let c;
 try{
  if(!['GET','PUT'].includes(req.method))fail('Methode nicht erlaubt.',405);
  const token=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization||'')?.[1];if(!token)fail('Bitte anmelden.',401);
  if(!uuid.test(match[1]))fail('Ungültiger Artikel.');
  const writing=req.method==='PUT',b=writing?await readJsonObject(req,{maxBytes:4096}):Object.fromEntries(url.searchParams);
  if(typeof b.restaurantId!=='string'||!uuid.test(b.restaurantId))fail('Bitte den richtigen Betrieb auswählen.');
  if(writing){
   if(url.search||Object.keys(b).some(k=>!['restaurantId','expectedVersion','name','priceCents','categoryId','tax'].includes(k)))fail('Ungültige Artikelanfrage.');
   if(typeof b.expectedVersion!=='string'||!/^[a-f0-9]{64}$/.test(b.expectedVersion))fail('Artikel bitte zuerst neu laden.');
   if(typeof b.name!=='string'||!b.name.trim()||b.name.trim().length>200)fail('Artikelname mit 1 bis 200 Zeichen eingeben.');
   b.name=b.name.trim();
   if(!Number.isSafeInteger(b.priceCents)||b.priceCents<0||b.priceCents>10000000)fail('Gültigen Preis von 0 bis 100.000 Euro eingeben.');
   if(typeof b.categoryId!=='string'||!uuid.test(b.categoryId)||![0,7,19].includes(b.tax))fail('Kategorie und gültigen Steuersatz auswählen.');
  }else if([...url.searchParams.keys()].some(k=>k!=='restaurantId')||url.searchParams.getAll('restaurantId').length!==1)fail('Ungültige Artikelanfrage.');
  c=await pool.connect();await c.query('BEGIN');await c.query("SET LOCAL statement_timeout='5s'");
  const actor=(await c.query(`SELECT u.id,u.company_id FROM sessions s JOIN users u ON u.id=s.user_id
   WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active' AND u.role IN ('owner','admin')
   AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u`,[digest(token)])).rows[0];
  if(!actor)fail('Keine Berechtigung zur Artikelpflege.',403);
  const p=(await c.query(`SELECT p.id,p.restaurant_id,p.name,p.price_cents,p.category_id,p.tax_rate FROM products p JOIN restaurants r ON r.id=p.restaurant_id
   WHERE p.id=$1 AND r.id=$2 AND r.company_id=$3 AND p.active FOR ${writing?'UPDATE OF p FOR SHARE OF r':'SHARE OF p,r'}`,[match[1],b.restaurantId,actor.company_id])).rows[0];
  if(!p)fail('Artikel in diesem Betrieb nicht gefunden.',404);
  if(writing){
   const next={name:b.name,priceCents:b.priceCents,categoryId:b.categoryId,tax:b.tax};
   // An identical retry is safe even if its first acknowledgement was lost.
   if(JSON.stringify(next)!==JSON.stringify(details(p))){
    if(b.expectedVersion!==version(p))fail('Der Artikel wurde inzwischen geändert. Bitte neu laden und prüfen.',409);
    if(!(await c.query('SELECT id FROM categories WHERE id=$1 AND restaurant_id=$2 AND active FOR SHARE',[b.categoryId,b.restaurantId])).rows.length)fail('Kategorie gehört nicht zum gewählten Betrieb oder ist nicht aktiv.');
    await c.query('UPDATE products SET name=$2,price_cents=$3,category_id=$4,tax_rate=$5 WHERE id=$1',[p.id,b.name,b.priceCents,b.categoryId,b.tax]);
    await c.query("INSERT INTO audit_log(company_id,actor_user_id,event_type,entity_type,entity_id,payload) VALUES($1,$2,'product.details.updated','product',$3,$4)",[actor.company_id,actor.id,p.id,JSON.stringify({before:details(p),after:next})]);
    Object.assign(p,{name:b.name,price_cents:b.priceCents,category_id:b.categoryId,tax_rate:b.tax});
   }
  }
  await c.query('COMMIT');return send(200,{id:p.id,restaurantId:p.restaurant_id,...details(p),version:version(p)});
 }catch(error){if(c)await c.query('ROLLBACK');const status=error.status||503;return send(status,{error:status===503?'Artikel konnte nicht geladen oder gespeichert werden. Bitte den gespeicherten Stand prüfen.':error.message});}finally{c?.release();}
};}
