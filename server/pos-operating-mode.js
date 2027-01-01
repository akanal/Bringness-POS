import {createHash} from 'node:crypto';
import {readJsonObject} from './http-body.js';
import {orderingModuleAccess} from './module-catalog.js';

// No mode, license, device connection or TEST result is proof of productive TSE.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hash=s=>createHash('sha256').update(s).digest('hex');
const fail=(status,message,code)=>Object.assign(Error(message),{status,code});
export const modeMessage='Rufbetrieb: Zahlungen und Kassenbelege sind gesperrt.';
export async function migratePosOperatingMode(db){
 await db.query(`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS pos_operating_mode text
  CHECK (pos_operating_mode IN ('call_only','fiscal_pending'));
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS operational_call boolean NOT NULL DEFAULT false;`);
}

// Additive last-line guards installed after the existing payment, delivery, QR,
// offline and Center migrations. No historical row is rewritten or deleted.
export async function migratePosOperatingModeGuards(db,{delivery=true}={}){
 await migratePosOperatingMode(db);
 await db.query(`
 CREATE OR REPLACE FUNCTION bn_pos_assert_unlocked(rid uuid) RETURNS void LANGUAGE plpgsql AS $$
 DECLARE mode text;
 BEGIN
  SELECT pos_operating_mode INTO mode FROM restaurants WHERE id=rid FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Betrieb nicht gefunden' USING ERRCODE='23503'; END IF;
  IF mode IS NOT NULL THEN RAISE EXCEPTION 'Zahlung im Rufbetrieb gesperrt' USING ERRCODE='P0001', DETAIL='POS_FISCAL_LOCKED'; END IF;
 END $$;
 CREATE OR REPLACE FUNCTION bn_pos_mode_transition_guard() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN
  IF OLD.pos_operating_mode IS NOT NULL AND NEW.pos_operating_mode IS DISTINCT FROM OLD.pos_operating_mode AND NEW.pos_operating_mode IS DISTINCT FROM 'call_only' THEN RAISE EXCEPTION 'Produktive TSE-Freigabe fehlt'; END IF;
  IF NEW.pos_operating_mode='call_only' AND NEW.qr_service_mode IS DISTINCT FROM 'pickup' THEN RAISE EXCEPTION 'Rufbetrieb erfordert Tresen-QR'; END IF;
  RETURN NEW;
 END $$;
 DROP TRIGGER IF EXISTS bn_pos_mode_transition ON restaurants;
 CREATE TRIGGER bn_pos_mode_transition BEFORE UPDATE OF pos_operating_mode,qr_service_mode ON restaurants FOR EACH ROW EXECUTE FUNCTION bn_pos_mode_transition_guard();
 CREATE OR REPLACE FUNCTION bn_pos_order_mode_guard() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE mode text;
 BEGIN
  SELECT pos_operating_mode INTO mode FROM restaurants WHERE id=NEW.restaurant_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Betrieb nicht gefunden' USING ERRCODE='23503'; END IF;
  IF TG_OP='UPDATE' AND (OLD.operational_call IS DISTINCT FROM NEW.operational_call OR (OLD.operational_call AND OLD.restaurant_id IS DISTINCT FROM NEW.restaurant_id)) THEN
   RAISE EXCEPTION 'Rufaufträge können nicht in Verkäufe umgewandelt werden' USING ERRCODE='P0001', DETAIL='POS_FISCAL_LOCKED';
  END IF;
  IF NEW.operational_call THEN
   IF (TG_OP='INSERT' AND (mode IS DISTINCT FROM 'call_only' OR NEW.status IS DISTINCT FROM 'open')) OR NEW.source IS DISTINCT FROM 'qr' OR NEW.qr_service_mode IS DISTINCT FROM 'pickup' OR NEW.total_cents IS DISTINCT FROM 0 OR NEW.guest_email IS NOT NULL OR NEW.status NOT IN ('open','kitchen','preparing','ready','served','cancelled') THEN
    RAISE EXCEPTION 'Ungültiger Rufauftrag' USING ERRCODE='P0001', DETAIL='POS_FISCAL_LOCKED';
   END IF;
  ELSIF mode IS NOT NULL AND (TG_OP='INSERT' OR OLD.restaurant_id IS DISTINCT FROM NEW.restaurant_id OR OLD.status IS DISTINCT FROM NEW.status) THEN
   RAISE EXCEPTION 'Kassenvorgang ohne produktive TSE gesperrt' USING ERRCODE='P0001', DETAIL='POS_FISCAL_LOCKED';
  END IF;
  RETURN NEW;
 END $$;
 CREATE OR REPLACE FUNCTION bn_pos_call_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE is_call boolean; rid uuid;
 BEGIN
  SELECT operational_call,restaurant_id INTO is_call,rid FROM orders WHERE id=NEW.order_id FOR SHARE;
  IF TG_OP='UPDATE' AND OLD.order_id IS DISTINCT FROM NEW.order_id AND EXISTS(SELECT 1 FROM orders WHERE id=OLD.order_id AND operational_call) THEN RAISE EXCEPTION 'Rufposition kann nicht verkauft werden'; END IF;
  IF is_call THEN
   IF NEW.unit_price_cents IS DISTINCT FROM 0 OR NEW.tax_rate_snapshot IS DISTINCT FROM 0::numeric OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(NEW.extras_snapshot,'[]'::jsonb)) x WHERE coalesce((x->>'price_cents')::integer,0)<>0) THEN RAISE EXCEPTION 'Rufaufträge haben keine Abrechnungspositionen'; END IF;
  ELSE
   PERFORM bn_pos_assert_unlocked(rid);
  END IF;
  RETURN NEW;
 END $$;
 CREATE OR REPLACE FUNCTION bn_pos_order_finance_guard() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE is_call boolean; rid uuid;
 BEGIN
  SELECT operational_call,restaurant_id INTO is_call,rid FROM orders WHERE id=NEW.order_id FOR SHARE;
  IF is_call THEN RAISE EXCEPTION 'Rufauftrag ist nicht abrechenbar' USING ERRCODE='P0001', DETAIL='POS_FISCAL_LOCKED'; END IF;
  PERFORM bn_pos_assert_unlocked(rid); RETURN NEW;
 END $$;
 CREATE OR REPLACE FUNCTION bn_pos_restaurant_finance_guard() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN PERFORM bn_pos_assert_unlocked(NEW.restaurant_id); RETURN NEW; END $$;
 CREATE OR REPLACE FUNCTION bn_pos_release_guard() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN IF NEW.active THEN PERFORM bn_pos_assert_unlocked(NEW.restaurant_id); END IF; RETURN NEW; END $$;
 CREATE OR REPLACE FUNCTION bn_pos_cash_movement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE rid uuid; BEGIN SELECT restaurant_id INTO rid FROM pos_cash_sessions WHERE id=NEW.session_id; PERFORM bn_pos_assert_unlocked(rid); RETURN NEW; END $$;
 CREATE OR REPLACE FUNCTION bn_pos_offline_catalog_guard() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE r record; BEGIN
  FOR r IN SELECT id,pos_operating_mode FROM restaurants WHERE company_id=NEW.company_id ORDER BY id FOR SHARE LOOP
   IF r.pos_operating_mode IS NOT NULL THEN RAISE EXCEPTION 'Offline-Kassierung im Rufbetrieb gesperrt' USING ERRCODE='P0001', DETAIL='POS_FISCAL_LOCKED'; END IF;
  END LOOP; RETURN NEW;
 END $$;
 DROP TRIGGER IF EXISTS bn_pos_order_mode ON orders;
 CREATE TRIGGER bn_pos_order_mode BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION bn_pos_order_mode_guard();
 DROP TRIGGER IF EXISTS bn_pos_call_line ON order_items;
 CREATE TRIGGER bn_pos_call_line BEFORE INSERT OR UPDATE ON order_items FOR EACH ROW EXECUTE FUNCTION bn_pos_call_line_guard();
 `);
 const install=async(table,fn,event='INSERT OR UPDATE')=>db.query(`DROP TRIGGER IF EXISTS bn_pos_fiscal_guard ON ${table}; CREATE TRIGGER bn_pos_fiscal_guard BEFORE ${event} ON ${table} FOR EACH ROW EXECUTE FUNCTION ${fn}();`);
 for(const table of ['payments','receipts','pos_deposit_lines'])await install(table,'bn_pos_order_finance_guard','INSERT OR UPDATE OF order_id');
 for(const table of ['pos_terminal_attempts','pos_cash_sessions','pos_deposit_returns','pos_parked_bons','center_checkout_attempts'])await install(table,'bn_pos_restaurant_finance_guard','INSERT OR UPDATE OF restaurant_id');
 await install('center_restaurants','bn_pos_release_guard');
 await install('pos_cash_movements','bn_pos_cash_movement_guard','INSERT OR UPDATE OF session_id');
 await install('pos_offline_catalogs','bn_pos_offline_catalog_guard','INSERT OR UPDATE OF company_id');
 if(delivery){await install('delivery_checkout_intents','bn_pos_restaurant_finance_guard','INSERT OR UPDATE OF restaurant_id');await install('delivery_online_release','bn_pos_release_guard');}
}

export async function requireNewPosPayment(client,restaurantId,companyId){
 const row=(await client.query(`SELECT to_jsonb(r)->>'pos_operating_mode' AS mode
  FROM restaurants r WHERE r.id=$1 AND r.company_id=$2 FOR SHARE OF r`,[restaurantId,companyId])).rows[0];
 if(!row)throw fail(404,'Betrieb nicht gefunden.');
 // The previous workflow is retained for existing installations pending their
 // individual fiscal migration. NULL is never evidence of legal TSE readiness.
 if(row.mode===null)return;
 throw fail(409,row.mode==='call_only'?modeMessage:'Kassenbetrieb: produktive TSE-Freigabe fehlt.','POS_FISCAL_LOCKED');
}

// Deliberately conservative onboarding: no automatic mutation of existing
// financial, external checkout, device or offline histories. No switch back to
// a cashier mode until the genuine production TSE integration is available.
export async function activateCallOnly(db,restaurantId,companyId,actorId){
 const r=(await db.query('SELECT id,qr_service_mode,pos_operating_mode FROM restaurants WHERE id=$1 AND company_id=$2 FOR UPDATE',[restaurantId,companyId])).rows[0];
 if(!r)throw fail(404,'Betrieb nicht gefunden.');
 if(r.pos_operating_mode==='call_only')return {mode:'call_only',paymentLocked:true};
 if(r.pos_operating_mode!==null&&r.pos_operating_mode!=='fiscal_pending')throw fail(409,'Betriebsmodus muss geprüft werden.');
 if(r.qr_service_mode!=='pickup'||!await orderingModuleAccess(db,companyId,'pickup'))throw fail(409,'Aktives Tresen-QR-System erforderlich.');
 const other=(await db.query('SELECT 1 FROM restaurants WHERE company_id=$1 AND id<>$2 LIMIT 1',[companyId,restaurantId])).rows.length;
 if(other)throw fail(409,'Mehrere Betriebe müssen vor der Umstellung gemeinsam geprüft werden.');
 // Guard tables are mandatory in the productive POS runtime. Missing schema
 // fails closed and never enables a partly protected mode.
 for(const [table,condition,arg] of [
  ['orders','restaurant_id=$1',restaurantId],['pos_terminal_attempts','restaurant_id=$1',restaurantId],
  ['pos_cash_sessions','restaurant_id=$1',restaurantId],['pos_parked_bons','restaurant_id=$1',restaurantId],
  ['center_restaurants','restaurant_id=$1',restaurantId],['delivery_checkout_intents','restaurant_id=$1',restaurantId],
  ['delivery_online_release','restaurant_id=$1 AND active',restaurantId],['pos_offline_catalogs','company_id=$1',companyId],
  ['devices','company_id=$1',companyId],['pos_marketplace_inbox','restaurant_id=$1',restaurantId]
 ])if((await db.query(`SELECT 1 FROM ${table} WHERE ${condition} LIMIT 1`,[arg])).rows.length)throw fail(409,'Vorhandene Vorgänge oder Anbindungen zuerst durch Bringness prüfen lassen. Es wurden keine Daten geändert.');
 const download=(await db.query(`SELECT 1 FROM company_entitlements ce JOIN billing_plans bp ON bp.id=ce.plan_id WHERE ce.company_id=$1 AND bp.code='download_license' AND ce.status='active' LIMIT 1`,[companyId])).rows.length;
 if(download)throw fail(409,'Download-Kasse vor Umstellung prüfen lassen.');
 await db.query("UPDATE restaurants SET pos_operating_mode='call_only' WHERE id=$1 AND company_id=$2",[restaurantId,companyId]);
 await db.query("INSERT INTO audit_log(company_id,restaurant_id,actor_user_id,event_type,entity_type,entity_id,payload) VALUES($1,$2,$3,'pos_call_only_enabled','restaurant',$2,'{\"paymentLocked\":true}'::jsonb)",[companyId,restaurantId,actorId]);
 return {mode:'call_only',paymentLocked:true};
}

export function createPosOperatingMode(pool){return async(req,res)=>{
 const url=new URL(req.url,'http://local');if(url.pathname!=='/api/v1/pos/operating-mode')return false;
 const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));return true;};
 if(!['GET','POST'].includes(req.method))return send(405,{error:'Methode nicht erlaubt.'});
 const token=/^Bearer (\S{1,512})$/i.exec(req.headers.authorization||'')?.[1],rid=url.searchParams.get('restaurantId');
 if(!token)return send(401,{error:'Bitte anmelden.'});if(!uuid.test(rid||''))return send(400,{error:'Betrieb auswählen.'});
 let c;try{
  const b=req.method==='POST'?await readJsonObject(req,{maxBytes:2048}):null;
  if(b&&(Object.keys(b).sort().join()!=='confirm,mode'||b.mode!=='call_only'||b.confirm!==true))throw fail(400,'Nur ausdrücklich bestätigter Rufbetrieb möglich.');
  c=await pool.connect();await c.query('BEGIN');
  const u=(await c.query(`SELECT u.id,u.company_id,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF s,u`,[hash(token)])).rows[0];
  if(!u)throw fail(401,'Bitte anmelden.');if(!['owner','admin','manager'].includes(u.role))throw fail(403,'Kein Verwaltungszugang.');
  let result;
  if(req.method==='GET'){
   const r=(await c.query('SELECT pos_operating_mode mode,qr_service_mode FROM restaurants WHERE id=$1 AND company_id=$2 FOR SHARE',[rid,u.company_id])).rows[0];if(!r)throw fail(404,'Betrieb nicht gefunden.');
   result={mode:r.mode||'legacy_unreviewed',paymentLocked:r.mode!==null,tseProductionReady:false,canRequestCallOnly:['owner','admin'].includes(u.role)&&r.qr_service_mode==='pickup'};
  }else{
   if(!['owner','admin'].includes(u.role))throw fail(403,'Nur Inhaber oder Administratoren.');
   const unlock=req.headers['x-personnel-unlock'];
   if(typeof unlock!=='string'||unlock.length>512||!(await c.query('SELECT 1 FROM personnel_unlocks WHERE token_hash=$1 AND session_hash=$2 AND user_id=$3 AND expires_at>clock_timestamp() FOR SHARE',[hash(unlock),hash(token),u.id])).rows.length)throw fail(403,'Verwaltungs-PIN erforderlich.');
   result=await activateCallOnly(c,rid,u.company_id,u.id);
  }
  await c.query('COMMIT');return send(200,result);
 }catch(e){if(c)await c.query('ROLLBACK');return send(e.status||503,{error:e.status?e.message:'Betriebsmodus nicht verfügbar. Keine Freigabe erteilt.',...(e.code==='POS_FISCAL_LOCKED'?{code:e.code}:{})});}finally{c?.release();}
};}
