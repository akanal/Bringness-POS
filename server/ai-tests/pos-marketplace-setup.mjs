import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {PGlite} from '@electric-sql/pglite';
import {createPosMarketplaces,migratePosMarketplaces} from '../pos-marketplaces.js';
import {initialMarketplaceSetup} from '../pos-marketplace-setup.js';
import {hash} from '../pos-marketplace-providers.js';

let pool,query,close,postgres=false;
if(process.env.MARKETPLACE_TEST_DATABASE_URL) {
  const u=new URL(process.env.MARKETPLACE_TEST_DATABASE_URL);assert(['localhost','127.0.0.1','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test'));
  const {default:pg}=await import('pg'),schema='marketplace_setup_test_'+randomBytes(8).toString('hex'),root=new pg.Pool({connectionString:u.href});
  await root.query('CREATE SCHEMA '+schema);pool=new pg.Pool({connectionString:u.href,options:'-c search_path='+schema+',public'});query=(...a)=>pool.query(...a);postgres=true;
  close=async()=>{await pool.end();await root.query('DROP SCHEMA '+schema+' CASCADE');await root.end();};
} else {
  const db=new PGlite();await db.waitReady;query=async(sql,args)=>args===undefined&&sql.includes(';')?(await db.exec(sql),{rows:[]}):db.query(sql,args);
  pool={query,connect:async()=>({query,release(){}})};close=()=>db.close();
}
const id=()=>randomUUID(),[cid,rid,otherCid,otherRid,uid,otherUid]=Array.from({length:6},id);
let connection={id:id(),companyId:cid,restaurantId:rid,provider:'amazon',mode:'sandbox',accountId:'seller-fixture',clientId:'client-fixture',clientSecret:'SECRET_FIXTURE',refreshToken:'REFRESH_FIXTURE',marketplaceIds:['A1PA6795UKMFR9']};
const env={POS_MARKETPLACE_CONNECTIONS_JSON:JSON.stringify([connection])};let fetches=0,denyProvider=false;
const handler=createPosMarketplaces(pool,{env,fetchImpl:async url=>{fetches++;if(denyProvider)return new Response('denied',{status:403});return new Response(JSON.stringify(url.includes('/auth/')?{access_token:'ACCESS_FIXTURE'}:{orders:[]}));}});
async function call({provider='amazon',action='setup',body=null,token='owner',pin='unlock',restaurant=rid,method=body?'PUT':'GET',custom=handler}={}) {
  const req=Object.assign(Readable.from(body?[JSON.stringify(body)]:[]),{url:'/api/v1/pos/marketplaces/'+provider+'/'+action+(method==='GET'?'?restaurantId='+restaurant:''),method,headers:{authorization:token?'Bearer '+token:'','x-personnel-unlock':pin,'content-type':'application/json'}});
  let status,data,headers;assert(await custom(req,{writeHead(s,h){status=s;headers=h;},end(raw){data=JSON.parse(raw);}}));return {status,data,headers};
}
const write=(revision,answers,extra={})=>({restaurantId:rid,requestId:id(),expectedRevision:revision,answers,...extra});
try {
  await query(`CREATE TABLE companies(id uuid PRIMARY KEY);CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid REFERENCES companies(id));
    CREATE TABLE users(id uuid PRIMARY KEY,company_id uuid,role text,status text,must_change_password boolean);
    CREATE TABLE sessions(user_id uuid,token_hash text,expires_at timestamptz);
    CREATE TABLE personnel_unlocks(token_hash text,session_hash text,user_id uuid,expires_at timestamptz);
    CREATE TABLE company_billing_profiles(company_id uuid,company_name text,street text,postal_code text,city text,country text,bank_iban text);
    CREATE TABLE orders(id uuid);CREATE TABLE payments(id uuid);CREATE TABLE stock(id uuid);`);
  await query('INSERT INTO companies VALUES($1),($2)',[cid,otherCid]);
  await query('INSERT INTO restaurants VALUES($1,$2),($3,$4)',[rid,cid,otherRid,otherCid]);
  for(const [u,c,t]of [[uid,cid,'owner'],[otherUid,otherCid,'other']]) {
    await query("INSERT INTO users VALUES($1,$2,'owner','active',false)",[u,c]);await query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[u,hash(t)]);
    await query("INSERT INTO personnel_unlocks VALUES($1,$2,$3,now()+interval '1 hour')",[hash('unlock'),hash(t),u]);
  }
  await query("INSERT INTO company_billing_profiles VALUES($1,'Fixture business','Testweg 1','10115','Berlin','DE','PRIVATE_BANK_FIXTURE'),($2,'OTHER_COMPANY','Other 1','10000','Other','DE','OTHER_BANK')",[cid,otherCid]);
  await migratePosMarketplaces(pool);await migratePosMarketplaces(pool);
  assert.equal((await call({token:''})).status,401);assert.equal((await call({pin:''})).status,403);
  assert.equal((await call({restaurant:otherRid})).status,404);assert.equal((await call({token:'other'})).status,404);
  let r=await call();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.headers['cache-control'],'no-store');
  assert.equal(r.data.revision,0);assert.equal(r.data.progress.nextStep,0);assert.equal(r.data.company.name,'Fixture business');
  assert(!JSON.stringify(r).includes('PRIVATE_BANK_FIXTURE'));assert(!JSON.stringify(r).includes('OTHER_COMPANY'));assert.equal(fetches,0);
  const first=write(0,{...initialMarketplaceSetup(),accountKind:'new'});
  r=await call({body:first});assert.equal(r.status,200);assert.equal(r.data.revision,1);assert.equal(r.data.progress.nextStep,1);
  const before=await query('SELECT count(*)::int n FROM pos_marketplace_setup_requests');
  assert.equal((await call({body:first})).data.revision,1);assert.deepEqual((await query('SELECT count(*)::int n FROM pos_marketplace_setup_requests')).rows,before.rows);
  assert.equal((await call({body:{...first,answers:{...first.answers,businessReady:true}}})).status,409,'same operation cannot acquire a different meaning');
  const prepared={...first.answers,businessReady:true,identityReady:true,criteriaReviewed:true,accountStage:'review'};
  r=await call({body:write(1,prepared)});assert.equal(r.data.progress.nextStep,2);assert.equal(r.data.progress.steps[2].status,'waiting');
  const approved={...prepared,accountStage:'approved'};
  r=await call({body:write(2,approved)});assert.equal(r.data.progress.nextStep,3);
  const complete={...approved,payoutReady:true,shippingReady:true,returnsReady:true};
  r=await call({body:write(3,complete)});assert.equal(r.data.progress.nextStep,4);assert.equal(r.data.progress.preparationReported,true);
  assert.equal(r.data.progress.orderReadVerified,false,'all checkboxes cannot manufacture provider verification');
  assert.equal(r.data.progress.canPublish,false);assert.equal(r.data.progress.canBook,false);assert.equal(fetches,0);
  const replay=await call({body:first});assert.equal(replay.data.acknowledgedRevision,1);assert.equal(replay.data.revision,4);assert.deepEqual(replay.data.answers,complete,'old response replay cannot restore an old checklist');
  assert.equal((await call({body:write(1,complete)})).status,409,'stale writer cannot overwrite');
  for(const bad of [{...complete,businessReady:'true'},{...complete,accessToken:'SECRET'},{...complete,accountStage:'verified_by_provider'},{...complete,accountKind:'invalid'}])assert.equal((await call({body:write(4,bad)})).status,400);
  assert.equal((await call({body:write(4,complete,{proof:{fresh:true}})})).status,400);
  const check=await call({action:'check',method:'POST',body:{restaurantId:rid,requestId:id()}});assert.equal(check.status,200);
  r=await call();assert.equal(r.data.progress.orderReadVerified,true);assert.equal(r.data.connection.proof.mode,'sandbox');assert.equal(r.data.progress.canPublish,false);
  denyProvider=true;assert.equal((await call({action:'check',method:'POST',body:{restaurantId:rid,requestId:id()}})).status,502);
  assert.equal((await call()).data.progress.orderReadVerified,false,'a denied provider access invalidates the previous positive proof');
  denyProvider=false;await call({action:'check',method:'POST',body:{restaurantId:rid,requestId:id()}});
  const calls=fetches;await call({body:first});assert.equal(fetches,calls,'setup replay does not repeat external operations');
  await query("UPDATE pos_marketplace_read_checks SET checked_at=clock_timestamp()-interval '16 minutes'");
  assert.equal((await call()).data.progress.orderReadVerified,false,'an old check is not an everlasting connection claim');
  await call({action:'check',method:'POST',body:{restaurantId:rid,requestId:id()}});
  connection={...connection,clientSecret:'ROTATED_FIXTURE'};env.POS_MARKETPLACE_CONNECTIONS_JSON=JSON.stringify([connection]);
  assert.equal((await call()).data.connection.proof,null,'changing credentials invalidates the prior check');
  env.POS_MARKETPLACE_CONNECTIONS_JSON='[]';r=await call();assert.equal(r.data.progress.responsibility,'bringness');assert.equal(r.data.connection.configured,false);assert.equal(r.data.answers.accountStage,'approved');
  env.POS_MARKETPLACE_CONNECTIONS_JSON='{bad';r=await call();assert.equal(r.status,200);assert.equal(r.data.connection.configurationIssue,true);
  assert.equal((await call({body:write(4,complete)})).status,200,'a host setup error must not prevent saving the merchant preparation');
  env.POS_MARKETPLACE_CONNECTIONS_JSON=JSON.stringify([connection]);
  const current=(await call()).data;
  const broken=createPosMarketplaces({connect:async()=>{const db=await pool.connect();return {query:async(sql,args)=>{if(sql.startsWith('INSERT INTO pos_marketplace_setup_requests'))throw Error('Synthetic durable-ack failure');return db.query(sql,args);},release:()=>db.release()};}},{env});
  assert.equal((await call({body:write(current.revision,{...complete,shippingReady:false}),custom:broken})).status,503);
  assert.deepEqual((await call()).data.answers,current.answers,'ack failure rolls back the state change');
  if(postgres) {
    const version=(await call()).data.revision;
    const competing=await Promise.all([call({body:write(version,{...complete,shippingReady:false})}),call({body:write(version,{...complete,returnsReady:false})})]);
    assert.deepEqual(competing.map(x=>x.status).sort(),[200,409],'actual PostgreSQL serializes competing checklist revisions');
    const same=write((await call()).data.revision,complete),twins=await Promise.all([call({body:same}),call({body:same})]);
    assert(twins.every(r=>r.status===200));assert.equal(twins[0].data.revision,twins[1].data.revision);
    const shared=id(),amazonVersion=(await call()).data.revision;
    const cross=await Promise.all([call({body:write(amazonVersion,complete,{requestId:shared})}),call({provider:'otto',body:write(0,complete,{requestId:shared})})]);
    assert.deepEqual(cross.map(r=>r.status).sort(),[200,409],'same request ID across platforms cannot produce two changes');
  }
  await query("UPDATE personnel_unlocks SET expires_at=now()-interval '1 second' WHERE user_id=$1",[uid]);
  assert.equal((await call({body:first})).status,403,'replay still requires current PIN');
  await query("UPDATE personnel_unlocks SET expires_at=now()+interval '1 hour' WHERE user_id=$1",[uid]);
  await query("UPDATE users SET role='waiter' WHERE id=$1",[uid]);assert.equal((await call()).status,401);
  await query("UPDATE users SET role='owner' WHERE id=$1",[uid]);
  for(const table of ['orders','payments','stock'])assert.equal(Number((await query('SELECT count(*) n FROM '+table)).rows[0].n),0);
  console.log('Marketplace setup passed: persistent guided preparation, strict answers, safe company copy, current scope/PIN, optimistic revisions, replay without stale state, real-read proofs, expiry/rotation, setup blockers and rollback'+(postgres?' plus concurrent PostgreSQL saves.':'.'));
} finally {await close();}
