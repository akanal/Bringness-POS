import {processOfflineStock} from '../offline-stock.js';
import fs from 'node:fs';
import {applyCenterStock} from '../center-stock-bridge.js';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {migratePosStockBridge,configurePosStockLink,requestPosStockAction,processPosStockCommands,createPosStockHandler,syncPosStockAvailability} from '../pos-stock-bridge-core.js';
import {migrateStockLifecycle,kitchenAction,kitchenRoutes,recipeAvailability} from '../ai-stock-lifecycle.js';
const dbs=[];
async function database(schema){const db=new PGlite();dbs.push(db);await db.waitReady;await db.exec(schema);const query=async(sql,args)=>{if(args===undefined&&sql.includes(';')){await db.exec(sql);return {rows:[],rowCount:0}}const r=await db.query(sql,args);return {...r,rowCount:r.rows.length||r.affectedRows||0}};return {query,connect:async()=>({query,release(){}})}}
const pos=await database(`CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid);CREATE TABLE products(id uuid PRIMARY KEY,restaurant_id uuid,name text,active boolean DEFAULT true);CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text DEFAULT 'active',must_change_password boolean DEFAULT false);CREATE TABLE sessions(token_hash text,user_id uuid,expires_at timestamptz);CREATE TABLE employees(id uuid,user_id uuid,restaurant_id uuid,active boolean DEFAULT true);CREATE TABLE dining_tables(id uuid,waiter_employee_ids uuid[] NOT NULL DEFAULT '{}',waiter_employee_id uuid);CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),restaurant_id uuid,table_id uuid,source text DEFAULT 'pos',status text DEFAULT 'open',created_at timestamptz DEFAULT now(),closed_at timestamptz);CREATE TABLE order_items(order_id uuid,product_id uuid,quantity numeric);`);
const ai=await database(`CREATE TABLE ai_accounts(id uuid PRIMARY KEY,role text,status text DEFAULT 'active');CREATE TABLE ai_locations(id uuid PRIMARY KEY,account_id uuid);CREATE TABLE ai_stock(id uuid PRIMARY KEY,account_id uuid,location_id uuid,name text,quantity numeric(15,3),minimum numeric(15,3));CREATE TABLE ai_recipes(id uuid PRIMARY KEY,account_id uuid,location_id uuid,external_code text,name text,active boolean DEFAULT true);CREATE TABLE ai_recipe_items(recipe_id uuid,stock_id uuid,quantity numeric(15,3));CREATE TABLE ai_connectors(id uuid PRIMARY KEY,account_id uuid,location_id uuid,kind text,active boolean,pos_restaurant_id uuid,pos_user_id uuid,pos_company_id uuid,last_sync timestamptz,last_error text);CREATE TABLE ai_stock_moves(stock_id uuid,actor_id uuid,delta numeric,reason text,kind text,quantity_before numeric,quantity_after numeric);CREATE TABLE ai_audit(actor_id uuid,target_id uuid,action text,detail jsonb);`);
const company=crypto.randomUUID(),restaurant=crypto.randomUUID(),owner=crypto.randomUUID(),account=crypto.randomUUID(),location=crypto.randomUUID(),stock=crypto.randomUUID(),product=crypto.randomUUID(),recipe=crypto.randomUUID(),connector=crypto.randomUUID();
const user={id:owner,company_id:company,role:'owner'},link={id:connector,kind:'pos',account_id:account,location_id:location,pos_restaurant_id:restaurant,pos_user_id:owner,pos_company_id:company};
await pos.query('INSERT INTO restaurants VALUES($1,$2)',[restaurant,company]);await pos.query("INSERT INTO users(id,company_id,role) VALUES($1,$2,'owner')",[owner,company]);await pos.query("INSERT INTO products(id,restaurant_id,name) VALUES($1,$2,'Burger')",[product,restaurant]);
await ai.query("INSERT INTO ai_accounts(id,role) VALUES($1,'restaurant')",[account]);await ai.query('INSERT INTO ai_locations VALUES($1,$2)',[location,account]);await ai.query("INSERT INTO ai_stock VALUES($1,$2,$3,'Fleisch',1,0.2)",[stock,account,location]);await ai.query("INSERT INTO ai_recipes(id,account_id,location_id,external_code,name) VALUES($1,$2,$3,$4,'Burger')",[recipe,account,location,product]);await ai.query('INSERT INTO ai_recipe_items VALUES($1,$2,0.15)',[recipe,stock]);await ai.query("INSERT INTO ai_connectors(id,account_id,location_id,kind,active,pos_restaurant_id,pos_user_id,pos_company_id) VALUES($1,$2,$3,'pos',true,$4,$5,$6)",[connector,account,location,restaurant,owner,company]);
await migratePosStockBridge(pos);await migratePosStockBridge(pos);await migrateStockLifecycle(ai);await ai.query("UPDATE ai_connectors SET consumption_mode='lifecycle'");await configurePosStockLink(pos,link,true);
let checks=0;
await assert.rejects(pos.query("INSERT INTO orders(restaurant_id,source,status) VALUES($1,'offline','paid')",[restaurant]),/zuerst anlegen/);checks++;

const getStock=async()=>(await ai.query('SELECT quantity,reserved_quantity FROM ai_stock WHERE id=$1',[stock])).rows[0];const status=async oid=>(await pos.query('SELECT status FROM orders WHERE id=$1',[oid])).rows[0].status;
const order=async qty=>{const oid=crypto.randomUUID();await pos.query('INSERT INTO orders(id,restaurant_id) VALUES($1,$2)',[oid,restaurant]);await pos.query('INSERT INTO order_items VALUES($1,$2,$3)',[oid,product,qty]);await pos.query('INSERT INTO order_items VALUES($1,NULL,24)',[oid]);return oid};
const run=()=>processPosStockCommands(pos,ai,kitchenAction);
const a=await order(2);const accept=await requestPosStockAction(pos,user,a,{status:'kitchen'});assert(accept.pending);assert.equal(await status(a),'open');assert.equal(Number((await getStock()).reserved_quantity),0);checks++;
assert.equal((await requestPosStockAction(pos,user,a,{status:'kitchen'})).commandId,accept.commandId);await assert.rejects(requestPosStockAction(pos,user,a,{status:'preparing'}),/läuft/);checks++;
await assert.rejects(pos.query('UPDATE order_items SET quantity=3 WHERE order_id=$1',[a]),/nicht ändern/);await assert.rejects(pos.query("UPDATE orders SET status='paid' WHERE id=$1",[a]),/geprüft/);checks++;
await run();assert.equal(await status(a),'kitchen');assert.equal(Number((await getStock()).quantity),1);assert.equal(Number((await getStock()).reserved_quantity),0.3);checks++;
await run();assert.equal(Number((await getStock()).reserved_quantity),0.3);assert.equal((await requestPosStockAction(pos,user,a,{status:'kitchen'})).pending,undefined);checks++;
await assert.rejects(pos.query("UPDATE orders SET status='paid' WHERE id=$1",[a]),/Zubereitungsstart/);await assert.rejects(pos.query('UPDATE order_items SET quantity=3 WHERE order_id=$1',[a]),/nicht ändern/);checks++;
await requestPosStockAction(pos,user,a,{status:'cancelled',reason:'Gast storniert'});await run();assert.equal(await status(a),'cancelled');assert.equal(Number((await getStock()).quantity),1);assert.equal(Number((await getStock()).reserved_quantity),0);checks++;
for (const source of ['web_pickup','web_delivery']) {
 const onlineOrder=await order(1);
 await pos.query('UPDATE orders SET source=$2 WHERE id=$1',[onlineOrder,source]);
 for (let attempt=0;attempt<2;attempt++) {
  await assert.rejects(requestPosStockAction(pos,user,onlineOrder,{status:'cancelled',reason:'Gast storniert'}),/bestätigter Rückerstattung/);
 }
 assert.equal(await status(onlineOrder),'open');
 await assert.rejects(requestPosStockAction(pos,{...user,company_id:crypto.randomUUID()},onlineOrder,
  {status:'cancelled',reason:'Fremder Betrieb'}),/nicht gefunden/);
 checks++;
}
const b=await order(2);await requestPosStockAction(pos,user,b,{status:'kitchen'});await run();const start=await requestPosStockAction(pos,user,b,{status:'preparing'});assert.equal(await status(b),'kitchen');await run();assert.equal(await status(b),'preparing');assert.equal(Number((await getStock()).quantity),0.7);assert.equal(Number((await getStock()).reserved_quantity),0);checks++;
await requestPosStockAction(pos,user,b,{status:'cancelled',reason:'Nach Start storniert'});await run();assert.equal(Number((await getStock()).quantity),0.7);checks++;
await kitchenRoutes(ai,'/api/ai/kitchen-orders','POST',{connectorId:connector,action:'return',requestKey:crypto.randomUUID(),orderId:'pos:'+b,confirmed:true,reason:'Nicht verwendet',lines:[{stockId:stock,quantity:0.1}]},{id:account,role:'restaurant'});assert.equal(Number((await getStock()).quantity),0.8);checks++;
await assert.rejects(kitchenRoutes(ai,'/api/ai/kitchen-orders','POST',{connectorId:connector,action:'start'},{id:account,role:'restaurant'}),/Kasse gesteuert/);checks++;
// AI commit succeeds but acknowledgement fails: the durable command replays exactly once.
const crash=await order(2);const crashAccept=await requestPosStockAction(pos,user,crash,{status:'kitchen'});
await kitchenAction(ai,{id:account,role:'restaurant'},{requestKey:crashAccept.commandId,orderId:'pos:'+crash,action:'accept',items:[{productCode:product,quantity:2}],reason:''},link);assert.equal(await status(crash),'open');assert.equal(Number((await getStock()).reserved_quantity),0.3);await run();assert.equal(await status(crash),'kitchen');assert.equal(Number((await getStock()).reserved_quantity),0.3);checks++;
const tooMany=await order(9);const rejected=await requestPosStockAction(pos,user,tooMany,{status:'kitchen'});await run();assert.equal(await status(tooMany),'open');assert.equal((await pos.query('SELECT state FROM pos_stock_commands WHERE id=$1',[rejected.commandId])).rows[0].state,'rejected');assert.equal(Number((await getStock()).reserved_quantity),0.3);checks++;
await pos.query('UPDATE order_items SET quantity=1 WHERE order_id=$1',[tooMany]);await requestPosStockAction(pos,user,tooMany,{status:'kitchen'});await run();assert.equal(await status(tooMany),'kitchen');assert.equal(Number((await getStock()).reserved_quantity),0.45);checks++;
await assert.rejects(requestPosStockAction(pos,{...user,company_id:crypto.randomUUID()},tooMany,{status:'preparing'}),/nicht gefunden/);await assert.rejects(requestPosStockAction(pos,{...user,role:'cashier'},tooMany,{status:'preparing'}),/Kein Zugriff/);await assert.rejects(requestPosStockAction(pos,{...user,role:'waiter'},tooMany,{status:'preparing'}),/nicht zugeordnet/);checks++;
await assert.rejects(configurePosStockLink(pos,link,false),/Offene Kassenbestellungen/);await assert.rejects(pos.query("INSERT INTO orders(restaurant_id,status) VALUES($1,'paid')",[restaurant]),/zuerst anlegen/);checks++;
const pending=await requestPosStockAction(pos,user,tooMany,{status:'preparing'});await ai.query('UPDATE ai_connectors SET active=false');await run();assert.equal(await status(tooMany),'kitchen');assert.equal((await pos.query('SELECT state FROM pos_stock_commands WHERE id=$1',[pending.commandId])).rows[0].state,'pending');await ai.query('UPDATE ai_connectors SET active=true');await pos.query('UPDATE pos_stock_commands SET retry_after=NULL');await run();assert.equal(await status(tooMany),'preparing');checks++;
await pos.query('UPDATE orders SET table_id=$2 WHERE id=$1',[tooMany,crypto.randomUUID()]);
const stockBeforeService = await getStock();
await assert.rejects(requestPosStockAction(pos,user,tooMany,{status:'served'}),/Bestellstatus/);
await requestPosStockAction(pos,user,tooMany,{status:'ready'});
assert.equal(await status(tooMany),'ready');
await requestPosStockAction(pos,user,tooMany,{status:'served'});
await requestPosStockAction(pos,user,tooMany,{status:'served'});
assert.equal(await status(tooMany),'served');
assert.deepEqual(await getStock(),stockBeforeService);
// A failed POS commit is recovered using the same AI request key.
const recoveryStart=await requestPosStockAction(pos,user,crash,{status:'preparing'});let failed=true;
const faulty={query:pos.query,connect:async()=>{const c=await pos.connect();return {...c,query:async(sql,args)=>{if(failed&&sql.startsWith('UPDATE orders SET status=')){failed=false;throw Error('connection lost before POS commit')}return c.query(sql,args)}}}};
await processPosStockCommands(faulty,ai,kitchenAction);const consumed=Number((await getStock()).quantity);assert.equal(await status(crash),'kitchen');await pos.query('UPDATE pos_stock_commands SET retry_after=NULL');await run();assert.equal(await status(crash),'preparing');assert.equal(Number((await getStock()).quantity),consumed);checks++;
// Native HTTP handler respects auth and reports pending/rejected commands.
const token='bridge-test-token';await pos.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[crypto.createHash('sha256').update(token).digest('hex'),owner]);const handle=createPosStockHandler(pos);
async function http(path,method='GET',body=null,auth=token){const req={url:path,method,headers:{authorization:'Bearer '+auth},async *[Symbol.asyncIterator](){if(body)yield JSON.stringify(body)}};let code,data;const res={writeHead(status){code=status},end(s){data=JSON.parse(s)}};await handle(req,res);return {code,data}}
assert.equal((await http('/api/v1/stock-commands/'+recoveryStart.commandId)).code,200);assert.equal((await http('/api/v1/stock-commands/'+recoveryStart.commandId,'GET',null,'bad')).code,401);checks++;
const early=await order(1);await requestPosStockAction(pos,user,early,{status:'cancelled',reason:'Vor Annahme'});assert.equal(await status(early),'cancelled');checks++;
assert.equal((await recipeAvailability(ai,account))[0].available,true);checks++;
await syncPosStockAvailability(pos,ai,recipeAvailability);assert.equal((await pos.query('SELECT ai_stock_available FROM products WHERE id=$1',[product])).rows[0].ai_stock_available,true);checks++;
await ai.query('UPDATE ai_stock SET quantity=0 WHERE id=$1',[stock]);await syncPosStockAvailability(pos,ai,recipeAvailability);assert.equal((await pos.query('SELECT ai_stock_available FROM products WHERE id=$1',[product])).rows[0].ai_stock_available,false);checks++;
const waiting=await order(1);await assert.rejects(pos.query('UPDATE orders SET qr_ready_at=now() WHERE id=$1',[waiting]),/Zubereitungsstart/);checks++;
// Drive the actual kitchen buttons through the native handler and both ledgers.
await ai.query('UPDATE ai_stock SET quantity=2 WHERE id=$1',[stock]);await ai.query('UPDATE ai_recipes SET stock_blocked=false WHERE id=$1',[recipe]);
const uiOrder=await order(1),dom=new JSDOM('<body data-pos-view="bestellungen"><input id="restaurant"><div id="moduleBody"></div></body>');const doc=dom.window.document;doc.getElementById('restaurant').value=restaurant;
const boardData=async()=>({orders:[{id:uiOrder,status:await status(uiOrder),source:'table',created_at:new Date().toISOString(),items:[{name:'Burger',quantity:1}],total_cents:1000}]});
const uiApi=async(path,options={})=>{const r=await http('/api/v1'+path,options.method||'GET',options.body?JSON.parse(options.body):null);if(r.code>=400)throw Error(r.data.error);if(r.data.pending){await run();const poll=await http('/api/v1/stock-commands/'+r.data.commandId);if(poll.code>=400)throw Error(poll.data.error);return poll.data}return r.data};
const source=fs.readFileSync(new URL('../../apps/web/public/pos/app.js',import.meta.url),'utf8');const board=source.slice(source.indexOf('function isCurrentOrderBoard('),source.indexOf('function updateHeaderClock('));
const render=await new Function('document','api','orderBoardData','prompt',"const $=id=>document.getElementById(id),esc=s=>String(s),euro=c=>String(c/100);let kitchenBoardSignature='';const kitchenActionsInFlight=new Set();"+board+';return renderOrderBoard;')(doc,uiApi,boardData,()=> 'UI Storno');
await render('bestellungen',restaurant);await doc.querySelector('[data-stock-status="kitchen"]').onclick();assert.equal(await status(uiOrder),'kitchen');assert(doc.querySelector('[data-stock-status="preparing"]'));assert.equal(Number((await getStock()).reserved_quantity),0.15);checks++;
await doc.querySelector('[data-stock-status="preparing"]').onclick();assert.equal(await status(uiOrder),'preparing');assert.equal(Number((await getStock()).quantity),1.85);assert(!doc.querySelector('[data-stock-status="preparing"]'));checks++;
await doc.querySelector('[data-stock-status="cancelled"]').onclick();assert.equal(await status(uiOrder),'cancelled');assert.equal(Number((await getStock()).quantity),1.85);dom.window.close();checks++;

// Center payment-pending orders must reserve/consume through the same AI ledger.
await ai.query('UPDATE ai_stock SET quantity=3,reserved_quantity=0 WHERE id=$1',[stock]);
await ai.query('UPDATE ai_recipes SET stock_blocked=false WHERE id=$1',[recipe]);
const centerOrder=(await pos.query("INSERT INTO orders(restaurant_id,source,status) VALUES($1,'center','payment_pending') RETURNING id",[restaurant])).rows[0].id;
await pos.query('INSERT INTO order_items VALUES($1,$2,2)',[centerOrder,product]);await pos.query('INSERT INTO order_items VALUES($1,NULL,24)',[centerOrder]);
const centerDependencies={stockPool:ai,kitchenAction};
async function centerAction(action,statusTarget,rollback=false){const c=await pos.connect();try{await c.query('BEGIN');await applyCenterStock(c,centerOrder,restaurant,action,centerDependencies);await c.query('UPDATE orders SET status=$2 WHERE id=$1',[centerOrder,statusTarget]);await c.query(rollback?'ROLLBACK':'COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
await centerAction('accept','kitchen',true);assert.equal(await status(centerOrder),'payment_pending');assert.equal(Number((await getStock()).reserved_quantity),0.3);checks++;
await centerAction('accept','kitchen');assert.equal(await status(centerOrder),'kitchen');assert.equal(Number((await getStock()).reserved_quantity),0.3);checks++;
await centerAction('start','preparing',true);assert.equal(await status(centerOrder),'kitchen');assert.equal(Number((await getStock()).quantity),2.7);assert.equal(Number((await getStock()).reserved_quantity),0);checks++;
await centerAction('start','preparing');assert.equal(await status(centerOrder),'preparing');assert.equal(Number((await getStock()).quantity),2.7);checks++;
assert.equal((await pos.query("SELECT count(*)::int n FROM pos_stock_commands WHERE order_id=$1 AND state='applied'",[centerOrder])).rows[0].n,2);checks++;

const stockFailure=(await pos.query("INSERT INTO orders(restaurant_id,source,status) VALUES($1,'center','payment_pending') RETURNING id",[restaurant])).rows[0].id;
await pos.query('INSERT INTO order_items VALUES($1,$2,99)',[stockFailure,product]);
const failureClient=await pos.connect();try{await failureClient.query('BEGIN');await assert.rejects(applyCenterStock(failureClient,stockFailure,restaurant,'accept',centerDependencies),/Nicht genügend/);await failureClient.query('ROLLBACK');}finally{failureClient.release();}
assert.equal(await status(stockFailure),'payment_pending');assert.equal((await pos.query('SELECT count(*)::int n FROM pos_stock_commands WHERE order_id=$1',[stockFailure])).rows[0].n,0);assert.equal(Number((await getStock()).quantity),2.7);checks++;
// Historical cash sales remain paid while stock reconciliation recovers a lost acknowledgement.
await pos.query(`CREATE TABLE pos_offline_catalogs(id uuid PRIMARY KEY,company_id uuid);CREATE TABLE pos_offline_sales(id uuid PRIMARY KEY,catalog_id uuid,order_id uuid,stock_state text,stock_error text,stock_attempts int NOT NULL DEFAULT 0,stock_retry_after timestamptz,created_at timestamptz DEFAULT now());`);
const offlineId=crypto.randomUUID(),catalogId=crypto.randomUUID(),offlineOrder=crypto.randomUUID();await pos.query('INSERT INTO pos_offline_catalogs VALUES($1,$2)',[catalogId,company]);
const offlineClient=await pos.connect();try{await offlineClient.query('BEGIN');await offlineClient.query("SELECT set_config('bringness.offline_import','true',true)");await offlineClient.query("INSERT INTO orders(id,restaurant_id,source,status) VALUES($1,$2,'offline','paid')",[offlineOrder,restaurant]);await offlineClient.query('INSERT INTO order_items VALUES($1,$2,2)',[offlineOrder,product]);await offlineClient.query('INSERT INTO order_items VALUES($1,NULL,24)',[offlineOrder]);await offlineClient.query('COMMIT');}finally{offlineClient.release()}
await pos.query("INSERT INTO pos_offline_sales(id,catalog_id,order_id,stock_state) VALUES($1,$2,$3,'pending')",[offlineId,catalogId,offlineOrder]);
const offlineSourceTime=new Date(Date.now()-10*86400000).toISOString();await pos.query('UPDATE orders SET closed_at=$2 WHERE id=$1',[offlineOrder,offlineSourceTime]);
let failAck=true;const failedAck={query:pos.query,connect:async()=>{const c=await pos.connect();return {...c,query:async(sql,args)=>{if(failAck&&sql.startsWith("UPDATE pos_offline_sales SET stock_state='applied'")){failAck=false;throw Error('lost acknowledgement')}return c.query(sql,args)}}}};
await processOfflineStock(failedAck,ai,kitchenAction);const debited=Number((await getStock()).quantity);assert.equal(debited,2.4);assert.equal(await status(offlineOrder),'paid');await pos.query('UPDATE pos_offline_sales SET stock_retry_after=NULL');await processOfflineStock(pos,ai,kitchenAction);assert.equal(Number((await getStock()).quantity),debited);assert.equal((await pos.query('SELECT stock_state FROM pos_offline_sales WHERE id=$1',[offlineId])).rows[0].stock_state,'applied');checks++;
assert.equal(new Date((await ai.query("SELECT occurred_at FROM ai_stock_moves WHERE kind='recipe_consumption' AND reason=$1",['Zubereitung: pos:'+offlineOrder])).rows[0].occurred_at).toISOString(),offlineSourceTime);checks++;
const conflictId=crypto.randomUUID(),conflictOrder=crypto.randomUUID();await pos.query("SELECT set_config('bringness.offline_import','true',false)");await pos.query("INSERT INTO orders(id,restaurant_id,source,status) VALUES($1,$2,'offline','paid')",[conflictOrder,restaurant]);await pos.query("SELECT set_config('bringness.offline_import','false',false)");await pos.query('INSERT INTO order_items VALUES($1,$2,99)',[conflictOrder,product]);await pos.query("INSERT INTO pos_offline_sales(id,catalog_id,order_id,stock_state) VALUES($1,$2,$3,'pending')",[conflictId,catalogId,conflictOrder]);await processOfflineStock(pos,ai,kitchenAction);assert.equal((await pos.query('SELECT stock_state FROM pos_offline_sales WHERE id=$1',[conflictId])).rows[0].stock_state,'conflict');assert.equal(await status(conflictOrder),'paid');assert.equal(Number((await getStock()).quantity),debited);checks++;
console.log(`${checks} POS/AI bridge scenarios passed using separate PostgreSQL engines.`);for(const db of dbs)await db.close();
