import crypto from 'node:crypto';
import {readJsonObject} from './http-body.js';
import {buildEInvoice} from './einvoice-core.js';
import {validateEInvoice} from './einvoice-validator.js';
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(s,m)=>{throw Object.assign(Error(m),{status:s});};
export async function migrateEInvoices(db){await db.query(`CREATE TABLE IF NOT EXISTS pos_e_invoices(
 receipt_id uuid PRIMARY KEY REFERENCES receipts(id) ON DELETE RESTRICT,
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
 restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
 invoice_number text NOT NULL,version text NOT NULL,xml bytea NOT NULL,sha256 text NOT NULL,
 source_hash text NOT NULL,request_hash text NOT NULL,snapshot jsonb NOT NULL,validation jsonb NOT NULL,
 created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,created_at timestamptz NOT NULL DEFAULT now());
 CREATE OR REPLACE FUNCTION pos_e_invoice_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Issued E-invoice archives are immutable'; END $$;
 DROP TRIGGER IF EXISTS pos_e_invoice_immutable ON pos_e_invoices;
 CREATE TRIGGER pos_e_invoice_immutable BEFORE UPDATE OR DELETE ON pos_e_invoices FOR EACH ROW EXECUTE FUNCTION pos_e_invoice_immutable();`);}
export function createEInvoices(pool,{validate=validateEInvoice}={}){return async(req,res)=>{
 const p=new URL(req.url,'http://local').pathname,m=p.match(/^\/api\/v1\/trade\/e-invoices\/([^/]+)(\/xml)?$/);if(!m)return false;
 const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'};
 const send=(s,data)=>{res.writeHead(s,{...headers,'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));return true;};
 if(!uuid.test(m[1]))return send(404,{error:'Rechnung nicht gefunden.'});
 if(!['GET','POST'].includes(req.method)||m[2]&&req.method!=='GET')return send(405,{error:'Methode nicht erlaubt.'});
 const token=/^Bearer ([^\s]{1,512})$/i.exec(req.headers.authorization||'')?.[1];if(!token)return send(401,{error:'Bitte anmelden.'});
 let extra;if(req.method==='POST')try{extra=await readJsonObject(req,{maxBytes:4096});}catch{return send(400,{error:'Ungültige E-Rechnungsangaben.'});}
 const db=await pool.connect();try{
  await db.query('BEGIN');
  const actor=(await db.query(`SELECT u.id,u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF u,s`,[hash(token)])).rows[0];
  if(!actor)fail(401,'Bitte erneut anmelden.');if(!['owner','admin','manager'].includes(actor.role))fail(403,'Kein Verwaltungszugang.');
  const receipt=(await db.query(`SELECT rc.id,rc.receipt_number,rc.issued_at,rc.merchant_snapshot,rc.sale_adjustment,o.id order_id,o.total_cents,o.status,r.id restaurant_id,t.recipient FROM receipts rc JOIN orders o ON o.id=rc.order_id JOIN restaurants r ON r.id=o.restaurant_id JOIN pos_trade_sales t ON t.order_id=o.id WHERE rc.id=$1 AND r.company_id=$2 FOR SHARE OF rc,o,r,t`,[m[1],actor.company_id])).rows[0];
  if(!receipt)fail(404,'Eigene Firmenrechnung nicht gefunden.');
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['einvoice:'+receipt.id]);
  const archived=(await db.query('SELECT * FROM pos_e_invoices WHERE receipt_id=$1 AND company_id=$2',[receipt.id,actor.company_id])).rows[0];
  const metadata=row=>({receiptId:receipt.id,number:row.invoice_number,version:row.version,sha256:row.sha256,archived:true,createdAt:row.created_at,validation:row.validation});
  if(archived){
   if(hash(archived.xml)!==archived.sha256)fail(409,'Archivprüfung fehlgeschlagen. Bitte Support kontaktieren.');
   if(req.method==='POST'&&hash(JSON.stringify(Object.fromEntries(Object.entries(extra).sort())))!==archived.request_hash)fail(409,'Diese E-Rechnung ist bereits unveränderlich gespeichert. Bitte die vorhandene XML herunterladen.');
   await db.query('COMMIT');
   if(m[2]){res.writeHead(200,{...headers,'content-type':'application/xml; charset=utf-8','content-disposition':'attachment; filename="XRechnung-'+receipt.receipt_number.replace(/[^A-Za-z0-9_.-]/g,'_')+'.xml"','content-length':archived.xml.length,'x-content-sha256':archived.sha256});res.end(archived.xml);return true;}
   return send(200,metadata(archived));
  }
  if(m[2])fail(404,'Zuerst die E-Rechnung prüfen und speichern.');
  if(req.method==='GET'){
   const s=receipt.merchant_snapshot||{},d=s.documentDetails||{};
   await db.query('COMMIT');return send(200,{receiptId:receipt.id,number:receipt.receipt_number,archived:false,defaults:{sellerContact:s.contactName||'',sellerPhone:d.phone||'',sellerEmail:d.email||'',buyerEmail:receipt.recipient?.email||''}});
  }
  if(receipt.status!=='paid')fail(422,'Nur bereits bezahlte Firmenrechnungen werden unterstützt.');
  const items=(await db.query("SELECT product_id,product_name_snapshot,unit_price_cents,tax_rate_snapshot,quantity,(to_jsonb(order_items)->>'fixed_net_cents')::int fixed_net_cents FROM order_items WHERE order_id=$1 ORDER BY id FOR SHARE",[receipt.order_id])).rows;
  const payments=(await db.query('SELECT method,amount_cents FROM payments WHERE order_id=$1 ORDER BY created_at,id FOR SHARE',[receipt.order_id])).rows;
  const source={companyId:actor.company_id,receipt,recipient:receipt.recipient,items,payments};
  const result=buildEInvoice(source,extra),validation=await validate(result.xml);
  if(validation?.accepted!==true)fail(422,'Offizielle Rechnungsprüfung nicht bestanden.');
  if(!(await db.query('SELECT 1 FROM sessions WHERE token_hash=$1 AND user_id=$2 AND expires_at>clock_timestamp()',[hash(token),actor.id])).rowCount)fail(401,'Sitzung ist während der Prüfung abgelaufen. Bitte erneut anmelden.');
  const saved=(await db.query(`INSERT INTO pos_e_invoices(receipt_id,company_id,restaurant_id,invoice_number,version,xml,sha256,source_hash,request_hash,snapshot,validation,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,[receipt.id,actor.company_id,receipt.restaurant_id,receipt.receipt_number,result.version,result.xml,result.sha256,hash(JSON.stringify(source)),hash(JSON.stringify(Object.fromEntries(Object.entries(extra).sort()))),JSON.stringify(result.snapshot),JSON.stringify(validation),actor.id])).rows[0];
  await db.query("INSERT INTO audit_log(company_id,actor_user_id,event_type,entity_type,entity_id,payload) VALUES($1,$2,'einvoice.archived','receipt',$3,$4)",[actor.company_id,actor.id,receipt.id,JSON.stringify({version:result.version,sha256:result.sha256})]);
  await db.query('COMMIT');return send(201,metadata(saved));
 }catch(e){await db.query('ROLLBACK');return send(e.status||503,{error:e.status?e.message:'E-Rechnung momentan nicht verfügbar.'});}finally{db.release();}
};}
