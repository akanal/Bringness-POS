import {onDuty,dutyStatus,lockDuty} from './driver-access.js';
import {issueFields,migrateIssues} from "./delivery-issues.js";
import QRCode from 'qrcode';
import {paymentId,safeCheckoutUrl} from './shop-provider-proof.js';
import {createHash} from 'node:crypto';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const token=/^[a-f0-9]{64}$/;
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=(text,status=400)=>{throw Object.assign(Error(text),{status})};
export async function migrateDriverDispatch(db){
 await migrateIssues(db);
 await db.query("ALTER TABLE delivery_checkout_intents ADD COLUMN IF NOT EXISTS collection_driver_id uuid REFERENCES driver_accounts(id)");
 await db.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS driver_dispatched_at timestamptz");
 await db.query(`CREATE TABLE IF NOT EXISTS driver_assignments(
 order_id uuid PRIMARY KEY REFERENCES orders(id),driver_id uuid NOT NULL REFERENCES driver_accounts(id),
 state text NOT NULL DEFAULT 'assigned' CHECK(state IN ('assigned','accepted','dispatched','delivered')),
 revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now())`);
}
const live="o.source='shop_delivery_live'";
const eligible=`((o.source='shop_pickup_test' AND o.qr_service_mode='restaurant' AND o.status NOT IN ('cancelled','canceled','void')) OR
 (${live} AND o.status='paid' AND EXISTS (
 SELECT 1 FROM delivery_checkout_intents i JOIN restaurants r ON r.id=i.restaurant_id AND r.company_id=i.company_id
 WHERE i.restaurant_id=o.restaurant_id AND i.pos_order_id=o.id AND i.quote->>'mode'='delivery' AND i.state='paid')))`;
async function ownerScope(db,ownerToken,restaurantId){
 if(!token.test(ownerToken||'')||!uuid.test(restaurantId||''))fail('Ungültige Anfrage');
 const row=(await db.query(`SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id
 JOIN sessions s ON s.user_id=u.id WHERE r.id=$1 AND s.token_hash=$2 AND s.expires_at>now()
 AND u.role='owner' AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF r,u,s`,[restaurantId,hash(ownerToken)])).rows[0];
 if(!row)fail('Keine Berechtigung',403);
}
export async function dispatchOverview(db,{ownerToken,restaurantId}){
 await ownerScope(db,ownerToken,restaurantId);
 const drivers=(await db.query(`SELECT d.id,d.display_name,d.active,${onDuty} AS on_duty,
 (SELECT started_at FROM driver_shifts WHERE driver_id=d.id ORDER BY started_at DESC LIMIT 1) AS last_start,
 (SELECT coalesce(ended_at,expires_at) FROM driver_shifts WHERE driver_id=d.id ORDER BY started_at DESC LIMIT 1) AS last_end
 FROM driver_accounts d WHERE restaurant_id=$1 AND (active OR invitation_hash IS NOT NULL) ORDER BY display_name`,[restaurantId])).rows;
 const orders=(await db.query(`SELECT o.id,o.pickup_number AS number,(${live}) AS paid,a.driver_id,a.state,a.revision
 FROM orders o LEFT JOIN driver_assignments a ON a.order_id=o.id WHERE o.restaurant_id=$1 AND ${eligible}
 AND o.pickup_collected_at IS NULL AND (a.state IS NULL OR a.state<>'delivered') ORDER BY o.created_at DESC LIMIT 100`,[restaurantId])).rows;
 const requests=await openRequests(db,restaurantId);
 return {drivers,orders:[...orders,...requests]};
}
export async function assignDriver(db,{ownerToken,restaurantId,orderId,driverId}){
 if(!uuid.test(orderId||'')||!uuid.test(driverId||''))fail('Ungültige Zuweisung');
 await ownerScope(db,ownerToken,restaurantId);
 const order=(await db.query(`SELECT o.id,o.source,o.qr_ready_at,o.pickup_collected_at FROM orders o WHERE o.id=$1 AND o.restaurant_id=$2 AND ${eligible} AND o.pickup_collected_at IS NULL FOR UPDATE OF o`,[orderId,restaurantId])).rows[0];
 const driver=(await db.query(`SELECT id FROM driver_accounts d WHERE id=$1 AND restaurant_id=$2 AND active AND ${lockDuty} FOR SHARE`,[driverId,restaurantId])).rows[0];
 if(!order||!driver)fail('Lieferung oder Fahrer nicht verfügbar',404);
 const existing=(await db.query('SELECT driver_id,state,revision FROM driver_assignments WHERE order_id=$1 FOR UPDATE',[orderId])).rows[0];
 if(existing&&existing.driver_id!==driverId&&existing.state!=='delivered'){
  const retired=(await db.query(`SELECT id FROM driver_accounts d WHERE id=$1 AND (NOT active OR NOT ${onDuty}) FOR SHARE`,[existing.driver_id])).rows.length;
  if(retired)return (await db.query(`UPDATE driver_assignments SET driver_id=$2,revision=revision+1,updated_at=now()
    WHERE order_id=$1 RETURNING driver_id,state,revision`,[orderId,driverId])).rows[0];
 }
 if(existing){if(existing.driver_id!==driverId)fail('Auftrag bereits zugewiesen',409);return existing;}
 return (await db.query('INSERT INTO driver_assignments(order_id,driver_id) VALUES($1,$2) RETURNING driver_id,state,revision',[orderId,driverId])).rows[0];
}
async function currentDriver(db,sessionToken,allowOff=false){
 if(!token.test(sessionToken||''))fail('Bitte anmelden',401);
 const driver=(await db.query(`SELECT d.id,d.restaurant_id FROM driver_accounts d JOIN driver_sessions s ON s.driver_id=d.id
 WHERE s.token_hash=$1 AND s.expires_at>now() AND d.active=true FOR SHARE OF d,s`,[hash(sessionToken)])).rows[0];
 if(!driver)fail('Bitte anmelden',401);
 driver.duty=await dutyStatus(db,driver.id);
 if(!allowOff&&!driver.duty.onDuty)fail('Bitte zuerst zum Dienst melden.',409);
 return driver;
}
export async function myDriverOrders(db,sessionToken){
 const driver=await currentDriver(db,sessionToken,true);
 if(!driver.duty.onDuty)return {duty:driver.duty,collections:[],orders:[]};
 return {duty:driver.duty,collections:await openRequests(db,driver.restaurant_id,driver.id),orders:(await db.query(`SELECT ${issueFields}, CASE WHEN ${live} THEN i.quote->>'phone' END AS phone,i.quote->'routeOrigin' AS origin,i.quote->'deliveryPoint' AS point,o.id,o.pickup_number AS number,a.state,a.revision,(${live}) AS paid,o.qr_ready_at IS NOT NULL AS ready,
 CASE WHEN ${live} THEN (SELECT jsonb_build_array(i.quote#>>'{address,recipient}',i.quote#>>'{address,street}',i.quote->>'postcode',i.quote#>>'{address,city}')
 FROM delivery_checkout_intents i WHERE i.restaurant_id=o.restaurant_id AND i.pos_order_id=o.id AND i.state='paid' AND i.quote->>'mode'='delivery') END AS destination
 FROM driver_assignments a JOIN orders o ON o.id=a.order_id
 LEFT JOIN delivery_checkout_intents i ON i.pos_order_id=o.id AND i.restaurant_id=o.restaurant_id AND i.state='paid'
 WHERE a.driver_id=$1 AND o.restaurant_id=$2 AND ${eligible}
 AND a.state<>'delivered' AND o.pickup_collected_at IS NULL ORDER BY a.updated_at DESC LIMIT 100`,[driver.id,driver.restaurant_id])).rows};
}
const next={assigned:'accepted',accepted:'dispatched',dispatched:'delivered'};
export async function advanceDriverOrder(db,{sessionToken,orderId,state,revision}){
 if(!uuid.test(orderId||'')||![...Object.values(next),'retry'].includes(state)||!Number.isSafeInteger(revision)||revision<1)fail('Ungültiger Status');
 const driver=await currentDriver(db,sessionToken);
 const order=(await db.query(`SELECT o.id,o.source,o.qr_ready_at,o.pickup_collected_at FROM orders o WHERE o.id=$1 AND o.restaurant_id=$2 AND ${eligible} FOR UPDATE OF o`,[orderId,driver.restaurant_id])).rows[0];
 if(!order)fail('Auftrag nicht verfügbar',404);
 const row=(await db.query('SELECT state,revision FROM driver_assignments WHERE order_id=$1 AND driver_id=$2 FOR UPDATE',[orderId,driver.id])).rows[0];
 if(!row)fail('Auftrag nicht verfügbar',404);
 if(row.state===state&&row.revision===revision+1)return row;
 if(state==='retry'){
  if(row.revision!==revision||row.state!=='dispatched'||order.pickup_collected_at)fail('Auftrag geändert',409);
  const retry=await db.query(`UPDATE delivery_issues SET retried_at=clock_timestamp()
   WHERE order_id=$1 AND reason='Kunde nicht da' AND retried_at IS NULL RETURNING order_id`,[orderId]);
  if(!retry.rows.length)fail('Kein offener Zustellversuch',409);
  return (await db.query('UPDATE driver_assignments SET revision=revision+1,updated_at=now() WHERE order_id=$1 RETURNING state,revision',[orderId])).rows[0];
 }
 if(row.revision!==revision||next[row.state]!==state)fail('Status hat sich geändert',409);
 if(order.pickup_collected_at)fail('Bereits abgeschlossen',409);
 if(order.source==='shop_delivery_live'&&state!=='accepted'){
  if(state==='delivered'&&(await db.query("SELECT 1 FROM delivery_issues WHERE order_id=$1 AND reason='Kunde nicht da' AND retried_at IS NULL",[orderId])).rows.length)
   fail('Kunde nicht da. Bitte erst erneut versuchen.',409);
  if(!order.qr_ready_at)fail('Küche hat noch nicht freigegeben',409);
  await db.query(state==='dispatched'?'UPDATE orders SET driver_dispatched_at=now() WHERE id=$1':'UPDATE orders SET pickup_collected_at=now() WHERE id=$1',[orderId]);
 }
 return (await db.query('UPDATE driver_assignments SET state=$2,revision=revision+1,updated_at=now() WHERE order_id=$1 RETURNING state,revision',[orderId,state])).rows[0];
}

const available=` FROM delivery_checkout_intents i
 JOIN delivery_online_release r USING(restaurant_id,company_id)
 JOIN delivery_mollie_connections c ON c.seller_company_id=r.company_id AND c.connection_id=r.connection_id
  AND c.merchant_id=r.merchant_id AND c.profile_id=r.profile_id AND c.status='verified'
 JOIN restaurants l ON l.id=i.restaurant_id AND l.company_id=i.company_id
 WHERE i.restaurant_id=$1 AND i.state='open' AND i.pos_order_id IS NULL
 AND i.quote->>'mode'='delivery' AND i.created_at>now()-interval '30 minutes'
 AND r.active AND r.connection_id::text=i.quote->>'connectionId'
 AND r.merchant_id=i.quote->>'merchantId' AND r.profile_id=i.quote->>'profileId'`;
const valid=i=>paymentId(i.provider_payment_id)&&safeCheckoutUrl(i.checkout_url)&&Number.isSafeInteger(i.quote.totalCents)&&i.quote.totalCents>0;
async function openRequests(db,restaurant,driver=null){
 const rows=(await db.query(`SELECT i.* ${available}
 AND ($2::uuid IS NULL OR i.collection_driver_id=$2) ORDER BY i.created_at DESC LIMIT 100`,[restaurant,driver])).rows;
 return rows.filter(valid).map(i=>({id:i.id,collection:true,cents:i.quote.totalCents,driver_id:i.collection_driver_id,state:'assigned'}));
}
export async function assignCollection(db,{ownerToken,restaurantId,orderId,driverId}){
 if(!uuid.test(orderId)||!uuid.test(driverId))fail('Anfrage prüfen');
 await ownerScope(db,ownerToken,restaurantId);
 const row=(await db.query(`SELECT i.* ${available} AND i.id=$2 FOR UPDATE OF i`,[restaurantId,orderId])).rows[0];
 if(!row||!valid(row)||(row.collection_driver_id&&row.collection_driver_id!==driverId&&
  (await db.query(`SELECT id FROM driver_accounts d WHERE id=$1 AND active AND ${lockDuty} FOR SHARE`,[row.collection_driver_id])).rows.length))fail('Anfrage nicht verfügbar',409);
 if(!(await db.query(`SELECT id FROM driver_accounts d WHERE id=$1 AND active AND restaurant_id=$2 AND ${lockDuty} FOR SHARE`,[driverId,restaurantId])).rows.length)fail('Fahrer nicht verfügbar',404);
 await db.query('UPDATE delivery_checkout_intents SET collection_driver_id=$2 WHERE id=$1',[orderId,driverId]);
 return {assigned:true};
}
export async function collectionQR(db,token,id){
 const driver=await currentDriver(db,token);
 if(!uuid.test(id))fail('Anfrage prüfen');
 const row=(await db.query(`SELECT i.* ${available} AND i.id=$2 AND i.collection_driver_id=$3 FOR SHARE OF i,r,c`,[driver.restaurant_id,id,driver.id])).rows[0];
 if(!row||!valid(row))fail('Zahlungslink nicht verfügbar',409);
 return {qr:await QRCode.toDataURL(row.checkout_url,{width:280}),cents:row.quote.totalCents};
}

export async function reportIssue(db,{sessionToken,orderId,reason,note='',revision}){
 const driver=await currentDriver(db,sessionToken);
 if(!uuid.test(orderId)||!Number.isSafeInteger(revision)||
  !['Kunde nicht da','Nicht erreichbar','Adresse unklar','Zugang versperrt','Sonstiges'].includes(reason)||
  typeof note!=='string'||note.length>300||/[\p{Cc}\p{Cf}]/u.test(note)||(!note.trim()&&reason==='Sonstiges'))fail('Bitte Meldung prüfen.');
 const result=await db.query(`INSERT INTO delivery_issues(order_id,driver_id,reason,note)
 SELECT o.id,a.driver_id,$5,$6 FROM orders o JOIN driver_assignments a ON a.order_id=o.id
 WHERE o.id=$1 AND o.restaurant_id=$2 AND a.driver_id=$3 AND a.revision=$4
 AND a.state IN ('assigned','accepted','dispatched') AND o.pickup_collected_at IS NULL AND ${live} AND ${eligible}
 FOR UPDATE OF o,a ON CONFLICT(order_id) DO UPDATE SET
 history=delivery_issues.history || jsonb_build_array(to_jsonb(delivery_issues)-'history'),
 reason=excluded.reason,note=excluded.note,driver_id=excluded.driver_id,reported_at=clock_timestamp(),retried_at=NULL
 WHERE delivery_issues.retried_at IS NOT NULL RETURNING order_id`,
 [orderId,driver.restaurant_id,driver.id,revision,reason,note.trim()]);
 if(!result.rows.length)fail('Auftrag geändert oder Problem bereits gemeldet.',409);
 return {reported:true};
}
