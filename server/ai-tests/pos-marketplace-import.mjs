import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {PGlite} from '@electric-sql/pglite';
import {createPosMarketplaces,migratePosMarketplaces} from '../pos-marketplaces.js';
import {hash} from '../pos-marketplace-providers.js';

let pool,query,close,postgres=false;
if(process.env.MARKETPLACE_TEST_DATABASE_URL) {
  const u=new URL(process.env.MARKETPLACE_TEST_DATABASE_URL);
  assert.ok(['localhost','127.0.0.1','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test'));
  const {default:pg}=await import('pg'),schema='pos_marketplace_test_'+randomBytes(8).toString('hex'),root=new pg.Pool({connectionString:u.href});
  await root.query('CREATE SCHEMA '+schema);pool=new pg.Pool({connectionString:u.href,options:'-c search_path='+schema+',public'});
  query=(...a)=>pool.query(...a);postgres=true;
  close=async()=>{await pool.end();await root.query('DROP SCHEMA '+schema+' CASCADE');await root.end();};
} else {
  const db=new PGlite();await db.waitReady;
  query=async(sql,args)=>args===undefined&&sql.includes(';')?(await db.exec(sql),{rows:[]}):db.query(sql,args);
  pool={query,connect:async()=>({query,release(){}})};close=()=>db.close();
}
const id=()=>randomUUID(),[cid,otherCid,rid,otherRid,uid,connectionId]=Array.from({length:6},id);
const since=new Date(Date.now()-7*86400000).toISOString();
let c={id:connectionId,companyId:cid,restaurantId:rid,provider:'amazon',mode:'sandbox',accountId:'seller-fixture',clientId:'client-fixture',clientSecret:'SECRET_FIXTURE',refreshToken:'REFRESH_FIXTURE',marketplaceIds:['A1PA6795UKMFR9']};
const env={POS_MARKETPLACE_CONNECTIONS_JSON:JSON.stringify([c])};
let fetches=0,mode='first',hold=null,entered=null;
const order=(externalId='order-fixture',updated=since)=>({orderId:externalId,createdTime:since,lastUpdatedTime:updated,salesChannel:{marketplaceId:c.marketplaceIds[0]},orderItems:[],fulfillment:{fulfillmentStatus:'UNSHIPPED'},buyer:{email:'PRIVATE_FIXTURE'}});
async function fetchImpl(url) {
  fetches++;
  if(url.includes('/auth/'))return new Response(JSON.stringify({access_token:'ACCESS_FIXTURE'}));
  entered?.();if(hold)await hold;
  if(mode==='error')return new Response('SECRET_FIXTURE PRIVATE_FIXTURE',{status:403});
  const orders=mode==='invalid'?[order(),{...order('invalid'),orderId:null}]:mode==='old'?[order('order-fixture',new Date(Date.parse(since)-86400000).toISOString())]:[order(),order('order-second')];
  return new Response(JSON.stringify({orders,...(mode==='first'?{pagination:{nextToken:'NEXT_FIXTURE'}}:{})}));
}
const handler=createPosMarketplaces(pool,{env,fetchImpl});
async function call(action='',body=null,{token='owner',unlock='pin-unlock',method=body?'POST':'GET',custom=handler,ridOverride=rid}={}) {
  const req=Object.assign(Readable.from(body===null?[]:[typeof body==='string'?body:JSON.stringify(body)]),{
    url:'/api/v1/pos/marketplaces'+(action?'/amazon/'+action:'?restaurantId='+ridOverride),method,
    headers:{authorization:token?'Bearer '+token:'','x-personnel-unlock':unlock,'content-type':'application/json'}
  });
  let status,data,headers;
  const handled=await custom(req,{writeHead(s,h){status=s;headers=h;},end(raw){data=JSON.parse(raw);}});
  return {status,headers,data,handled};
}
const body=(extra={})=>({restaurantId:rid,requestId:id(),...extra});
const count=async table=>Number((await query('SELECT count(*) n FROM '+table)).rows[0].n);
try {
  await query(`CREATE TABLE companies(id uuid PRIMARY KEY);
    CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid REFERENCES companies(id));
    CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);
    CREATE TABLE sessions(user_id uuid,token_hash text,expires_at timestamptz);
    CREATE TABLE personnel_unlocks(token_hash text,session_hash text,user_id uuid,expires_at timestamptz);
    CREATE TABLE orders(id uuid);CREATE TABLE payments(id uuid);CREATE TABLE stock(id uuid);`);
  await query('INSERT INTO companies VALUES($1),($2)',[cid,otherCid]);
  await query('INSERT INTO restaurants VALUES($1,$2),($3,$4)',[rid,cid,otherRid,otherCid]);
  await query("INSERT INTO users VALUES($1,$2,'owner','active',false)",[uid,cid]);
  await query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[uid,hash('owner')]);
  await query("INSERT INTO personnel_unlocks VALUES($1,$2,$3,now()+interval '1 hour')",[hash('pin-unlock'),hash('owner'),uid]);
  await migratePosMarketplaces(pool);await migratePosMarketplaces(pool);
  assert.equal((await call('',null,{token:''})).status,401);
  assert.equal((await call('',null,{unlock:''})).status,403);
  assert.equal((await call('',null,{ridOverride:otherRid})).status,404);
  for(const role of ['waiter','cashier','driver']) {
    await query('UPDATE users SET role=$1',[role]);assert.equal((await call()).status,401);
  }
  await query("UPDATE users SET role='admin'");
  let r=await call();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.channels[0].configured,true);
  assert.equal(r.data.channels[1].configured,false);assert.equal(r.headers['cache-control'],'no-store');
  assert.equal(fetches,0,'status never calls a provider');
  const noConfig=createPosMarketplaces(pool,{env:{},fetchImpl});
  assert.equal((await call('check',body(),{custom:noConfig})).data.code,'NOT_CONFIGURED');
  assert.equal((await call('check',body({clientSecret:'unsafe'}))).status,400);
  assert.equal((await call('import',body({since:'wrong'}))).status,400);
  assert.equal((await call('import',body({since:new Date(Date.now()+86400000).toISOString()}))).status,400);
  assert.equal((await call('check',body(),{method:'PUT'})).status,405);
  assert.equal((await call('check','{bad')).status,400);
  const check=body();r=await call('check',check);assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.data.access,'orders_read_verified');assert.equal(await count('pos_marketplace_inbox'),0,'connection checks store no orders');
  let calls=fetches;assert.deepEqual((await call('check',check)).data,r.data);assert.equal(fetches,calls);
  const first=body({since});r=await call('import',first);assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.data.received,2);assert.equal(r.data.more,true);assert.equal(await count('pos_marketplace_inbox'),2);
  assert.ok(!JSON.stringify(r).includes('NEXT_FIXTURE'));assert.ok(!JSON.stringify(r).includes('PRIVATE_FIXTURE'));
  calls=fetches;assert.deepEqual((await call('import',first)).data,r.data);assert.equal(fetches,calls,'lost response replays without another upstream request');
  assert.equal((await call('import',{...first,since:new Date(Date.now()-86400000).toISOString()})).status,409);
  const runId=r.data.runId;mode='last';
  const continuation=body({runId});r=await call('import',continuation);assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.data.complete,true);assert.equal(r.data.page,2);assert.equal(await count('pos_marketplace_inbox'),2,'overlapping pages deduplicate by account/order');
  assert.deepEqual((await call('import',continuation)).data,r.data);
  assert.equal((await call('import',body({runId}))).status,409,'completed cursor is not fetched again');
  c={...c,id:id(),clientSecret:'ROTATED_FIXTURE'};env.POS_MARKETPLACE_CONNECTIONS_JSON=JSON.stringify([c]);
  mode='old';r=await call('import',body({since}));assert.equal(r.status,200);
  assert.equal(await count('pos_marketplace_inbox'),2,'credential reconnection cannot duplicate order keys');
  const status=await call();assert.equal(status.data.channels[0].orders.find(o=>o.externalId==='order-fixture').updatedAt,since,'older provider snapshots cannot overwrite a newer Amazon header');
  assert.ok(!JSON.stringify(status).includes('PRIVATE_FIXTURE'));
  for(const secret of ['SECRET_FIXTURE','ACCESS_FIXTURE','REFRESH_FIXTURE','ROTATED_FIXTURE','NEXT_FIXTURE'])assert.ok(!JSON.stringify(status).includes(secret));
  mode='error';r=await call('check',body());assert.equal(r.status,502);assert.equal(r.data.code,'AUTHORIZATION');assert.equal(r.data.responsibility,'connection');
  assert.ok(!JSON.stringify(r).includes('SECRET_FIXTURE'));
  mode='invalid';const beforeRequests=await count('pos_marketplace_requests');
  assert.equal((await call('import',body({since}))).status,502);assert.equal(await count('pos_marketplace_requests'),beforeRequests);
  assert.equal(await count('pos_marketplace_inbox'),2,'invalid page is rolled back completely');
  mode='last';
  const broken=createPosMarketplaces({connect:async()=>{const db=await pool.connect();return {query:async(sql,args)=>{
    if(sql.startsWith('INSERT INTO pos_marketplace_requests'))throw Error('Synthetic commit failure');return db.query(sql,args);
  },release:()=>db.release()};}},{env,fetchImpl});
  const beforeRuns=await count('pos_marketplace_runs');
  assert.equal((await call('import',body({since}),{custom:broken})).status,503);
  assert.equal(await count('pos_marketplace_runs'),beforeRuns,'failed durable acknowledgement rolls back the complete page');
  await query("UPDATE personnel_unlocks SET expires_at=now()-interval '1 second'");
  assert.equal((await call('import',first)).status,403,'replay still requires current PIN');
  await query("UPDATE personnel_unlocks SET expires_at=now()+interval '1 hour'");
  await query("UPDATE sessions SET expires_at=now()-interval '1 second'");
  assert.equal((await call('import',first)).status,401);
  await query("UPDATE sessions SET expires_at=now()+interval '1 hour'");
  env.POS_MARKETPLACE_CONNECTIONS_JSON=JSON.stringify([{...c,companyId:otherCid,restaurantId:otherRid}]);
  assert.equal((await call()).data.channels[0].configured,false,'another tenant configuration is never disclosed');
  env.POS_MARKETPLACE_CONNECTIONS_JSON=JSON.stringify([c]);
  if(postgres) {
    let release;hold=new Promise(resolve=>{release=resolve;});
    const ready=new Promise(resolve=>{entered=resolve;});
    const inFlight=call('import',body({since}));await ready;
    try {assert.equal((await call('import',body({since}))).data.code,'BUSY','parallel provider reads are serialized by the actual PostgreSQL lock');}
    finally {release();hold=null;entered=null;}
    assert.equal((await inFlight).status,200);
    // Let an active PIN expire while waiting on upstream network IO. A row
    // share lock is not a substitute for checking clock_timestamp again.
    await query("UPDATE personnel_unlocks SET expires_at=clock_timestamp()+interval '250 milliseconds'");
    let releaseExpired;hold=new Promise(resolve=>{releaseExpired=resolve;});
    const readyExpired=new Promise(resolve=>{entered=resolve;});
    const expiring=call('import',body({since}));await readyExpired;
    await new Promise(resolve=>setTimeout(resolve,300));releaseExpired();hold=null;entered=null;
    assert.equal((await expiring).status,403,'expired authorization cannot persist or disclose a received provider page');
    await query("UPDATE personnel_unlocks SET expires_at=now()+interval '1 hour'");
  }
  for(const table of ['orders','payments','stock'])assert.equal(await count(table),0,'staging does not write '+table);
  console.log('POS marketplace import passed: real SQL authorization/PIN, tenant isolation, provider read, durable replay, overlap/reconnect deduplication, cursor continuation, stale response, rollback and no sales/stock/payment writes'+(postgres?' plus actual concurrent PostgreSQL lock and in-flight PIN expiry.':'.'));
} finally {await close();}
