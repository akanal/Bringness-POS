import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {deliveryCommissionCents,deliveryCommissionPath,handleDeliveryCommission,migrateDeliveryCommission} from './delivery-commission.js';
function fixture(){
 let state={rate_bps:0,revision:0,updated_at:'2026-12-15T00:00:00Z'},audit=[],queries=[],allowed=true;
 const db={query:async(sql)=>{queries.push(sql);return {rows:[]}},connect:async()=>({
  query:async(sql,args=[])=>{
   queries.push(sql);
   if(sql.includes('FROM sessions'))return {rows:allowed?[{id:'admin'}]:[]};
   if(sql.startsWith('SELECT rate_bps'))return {rows:[{...state}]};
   if(sql.startsWith('UPDATE delivery_commission_setting')){state={...state,rate_bps:args[0],revision:state.revision+1};return {rows:[{...state}]};}
   if(sql.startsWith('INSERT INTO delivery_commission_audit')){audit.push(args);return {rows:[]};}
   if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return {rows:[]};
   throw Error('Unexpected query: '+sql);
  },release(){queries.push('RELEASE')}
 })};
 async function request(method='GET',input={},authorization='Bearer authorized',url=deliveryCommissionPath){
  const req=Readable.from([JSON.stringify(input)]);Object.assign(req,{url,method,headers:{authorization}});
  const result={};const res={writeHead(status,headers){result.status=status;result.headers=headers},end(data){result.data=JSON.parse(data)}};
  result.handled=await handleDeliveryCommission(req,res,db);return result;
 }
 return {db,request,queries,audit,deny:()=>{allowed=false}};
}
test('default is 0%; setting a later rate never activates collection',async()=>{
 const f=fixture();
 let r=await f.request();assert.equal(r.status,200);assert.equal(r.data.rateBps,0);assert.equal(r.data.activeRateBps,0);assert.equal(r.data.collectionEnabled,false);
 r=await f.request('PUT',{rateBps:500,revision:0});assert.equal(r.status,200);assert.equal(r.data.rateBps,500);assert.equal(r.data.revision,1);assert.equal(r.data.activeRateBps,0);assert.equal(r.data.collectionEnabled,false);
 assert.deepEqual(f.audit,[[1,0,500,'admin']]);
 r=await f.request('PUT',{rateBps:0,revision:0});assert.equal(r.status,409);
 r=await f.request('PUT',{rateBps:500,revision:1});assert.equal(r.status,200);assert.equal(f.audit.length,1);
 r=await f.request('PUT',{rateBps:0,revision:1});assert.equal(r.status,200);assert.equal(r.data.rateBps,0);assert.equal(f.audit.length,2);
});
test('only authorized admins may read or edit; strict range and input',async()=>{
 const f=fixture();
 assert.equal((await f.request('GET',{},'')).status,401);
 assert.equal((await f.request('POST')).status,405);
 for(const rate of [-1,10001,1.3,'500',null])assert.equal((await f.request('PUT',{rateBps:rate,revision:0})).status,400);
 assert.equal((await f.request('PUT',{rateBps:500,revision:0,collectionEnabled:true})).status,400);
 f.deny();assert.equal((await f.request()).status,403);assert.equal((await f.request('PUT',{rateBps:500,revision:0})).status,403);assert.equal(f.audit.length,0);
 assert.equal((await f.request('GET',{},'Bearer authorized','/api/v1/platform/control/marketplace')).handled,false);
});
test('exact cents, zero rate, and safe inputs; idempotent isolated schema',async()=>{
 assert.equal(deliveryCommissionCents(10000,0),0);assert.equal(deliveryCommissionCents(10000,500),500);assert.equal(deliveryCommissionCents(99,500),5);
 assert.throws(()=>deliveryCommissionCents(-1,500));assert.throws(()=>deliveryCommissionCents(100,1.5));assert.throws(()=>deliveryCommissionCents(Number.MAX_SAFE_INTEGER+1,500));
 const f=fixture();await migrateDeliveryCommission(f.db);await migrateDeliveryCommission(f.db);
 assert.equal(f.queries.filter(x=>x.includes('ON CONFLICT DO NOTHING')).length,2);
 assert.ok(f.queries.every(x=>x.includes('delivery_commission_')));
});
