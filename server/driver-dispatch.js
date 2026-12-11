import {createHash} from 'node:crypto';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const token=/^[a-f0-9]{64}$/;
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=(text,status=400)=>{throw Object.assign(Error(text),{status})};
export async function migrateDriverDispatch(db){
 await db.query(`CREATE TABLE IF NOT EXISTS driver_assignments(
 order_id uuid PRIMARY KEY REFERENCES orders(id),driver_id uuid NOT NULL REFERENCES driver_accounts(id),
 state text NOT NULL DEFAULT 'assigned' CHECK(state IN ('assigned','accepted','dispatched','delivered')),
 revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now())`);
}
const eligible="o.source='shop_pickup_test' AND o.qr_service_mode='restaurant' AND o.status NOT IN ('cancelled','canceled','void')";
async function ownerScope(db,ownerToken,restaurantId){
 if(!token.test(ownerToken||'')||!uuid.test(restaurantId||''))fail('Ungültige Anfrage');
 const row=(await db.query(`SELECT r.id FROM restaurants r JOIN users u ON u.company_id=r.company_id
 JOIN sessions s ON s.user_id=u.id WHERE r.id=$1 AND s.token_hash=$2 AND s.expires_at>now()
 AND u.role='owner' AND u.status='active' AND NOT coalesce(u.must_change_password,false) FOR SHARE OF r,u,s`,[restaurantId,hash(ownerToken)])).rows[0];
 if(!row)fail('Keine Berechtigung',403);
}
export async function dispatchOverview(db,{ownerToken,restaurantId}){
 await ownerScope(db,ownerToken,restaurantId);
 const drivers=(await db.query('SELECT id,display_name FROM driver_accounts WHERE restaurant_id=$1 AND active=true ORDER BY display_name',[restaurantId])).rows;
 const orders=(await db.query(`SELECT o.id,o.pickup_number AS number,a.driver_id,a.state,a.revision
 FROM orders o LEFT JOIN driver_assignments a ON a.order_id=o.id WHERE o.restaurant_id=$1 AND ${eligible}
 AND (a.state IS NULL OR a.state<>'delivered') ORDER BY o.created_at DESC LIMIT 100`,[restaurantId])).rows;
 return {drivers,orders,testOnly:true};
}
export async function assignDriver(db,{ownerToken,restaurantId,orderId,driverId}){
 if(!uuid.test(orderId||'')||!uuid.test(driverId||''))fail('Ungültige Zuweisung');
 await ownerScope(db,ownerToken,restaurantId);
 const order=(await db.query(`SELECT o.id FROM orders o WHERE o.id=$1 AND o.restaurant_id=$2 AND ${eligible} FOR UPDATE OF o`,[orderId,restaurantId])).rows[0];
 const driver=(await db.query('SELECT id FROM driver_accounts WHERE id=$1 AND restaurant_id=$2 AND active=true FOR SHARE',[driverId,restaurantId])).rows[0];
 if(!order||!driver)fail('Testlieferung oder Fahrer nicht verfügbar',404);
 const existing=(await db.query('SELECT driver_id,state,revision FROM driver_assignments WHERE order_id=$1 FOR UPDATE',[orderId])).rows[0];
 if(existing){if(existing.driver_id!==driverId)fail('Auftrag bereits zugewiesen',409);return existing;}
 return (await db.query('INSERT INTO driver_assignments(order_id,driver_id) VALUES($1,$2) RETURNING driver_id,state,revision',[orderId,driverId])).rows[0];
}
async function currentDriver(db,sessionToken){
 if(!token.test(sessionToken||''))fail('Bitte anmelden',401);
 const driver=(await db.query(`SELECT d.id,d.restaurant_id FROM driver_accounts d JOIN driver_sessions s ON s.driver_id=d.id
 WHERE s.token_hash=$1 AND s.expires_at>now() AND d.active=true FOR SHARE OF d,s`,[hash(sessionToken)])).rows[0];
 if(!driver)fail('Bitte anmelden',401);return driver;
}
export async function myDriverOrders(db,sessionToken){
 const driver=await currentDriver(db,sessionToken);
 return {orders:(await db.query(`SELECT o.id,o.pickup_number AS number,a.state,a.revision
 FROM driver_assignments a JOIN orders o ON o.id=a.order_id WHERE a.driver_id=$1 AND o.restaurant_id=$2 AND ${eligible}
 ORDER BY a.updated_at DESC LIMIT 100`,[driver.id,driver.restaurant_id])).rows,testOnly:true};
}
const next={assigned:'accepted',accepted:'dispatched',dispatched:'delivered'};
export async function advanceDriverOrder(db,{sessionToken,orderId,state,revision}){
 if(!uuid.test(orderId||'')||!Object.values(next).includes(state)||!Number.isSafeInteger(revision)||revision<1)fail('Ungültiger Status');
 const driver=await currentDriver(db,sessionToken);
 const order=(await db.query(`SELECT o.id FROM orders o WHERE o.id=$1 AND o.restaurant_id=$2 AND ${eligible} FOR UPDATE OF o`,[orderId,driver.restaurant_id])).rows[0];
 if(!order)fail('Auftrag nicht verfügbar',404);
 const row=(await db.query('SELECT state,revision FROM driver_assignments WHERE order_id=$1 AND driver_id=$2 FOR UPDATE',[orderId,driver.id])).rows[0];
 if(!row)fail('Auftrag nicht verfügbar',404);
 if(row.state===state&&row.revision===revision+1)return row;
 if(row.revision!==revision||next[row.state]!==state)fail('Status hat sich geändert',409);
 return (await db.query('UPDATE driver_assignments SET state=$2,revision=revision+1,updated_at=now() WHERE order_id=$1 RETURNING state,revision',[orderId,state])).rows[0];
}
