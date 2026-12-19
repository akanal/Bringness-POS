import test from 'node:test';
import assert from 'node:assert/strict';
import {accountantHandler} from './accountant-access.js';
const rid='11111111-1111-4111-8111-111111111111',company='22222222-2222-4222-8222-222222222222';
function database({role='owner',tenant=true,grant=false}={}){
 const calls=[];
 const db={calls,async connect(){return this;},release(){},async query(sql,args){
  calls.push({sql,args});
  if(sql.includes('SELECT u.id'))return {rows:grant?[]:[{id:'owner',company_id:company,role}]};
  if(sql.includes('FROM accountant_grants'))return {rows:grant?[{id:'grant',company_id:company,restaurant_id:rid,from_day:'2026-12-19',to_day:'2026-12-19'}]:[]};
  if(sql.includes('FROM users WHERE')||sql.includes('FROM sessions WHERE'))return {rowCount:1,rows:[{}]};
  if(sql.includes('FROM restaurants WHERE'))return {rowCount:tenant?1:0,rows:tenant?[{}]:[]};
  if(sql.includes('to_regclass'))return {rows:[{present:true}]};
  if(sql.includes('SELECT cs.id'))return {rows:[{id:'cash-session',closed_at:'2026-12-19T20:00:00Z',report:{countedCents:100}}]};
  if(sql.includes('SELECT rc.id'))return {rows:[{id:'receipt'}]};
  return {rows:[],rowCount:0};
 }};return db;
}
async function call(db,{path='status',query='restaurantId='+rid+'&from=2026-12-19&to=2026-12-19',method='GET',auth=true}={}){
 let status,headers,body;const handled=await accountantHandler(db)({url:'/api/v1/accountant/dsfinvk/'+path+'?'+query,method,headers:auth?{authorization:'Bearer synthetic'}:{}},{writeHead(s,h){status=s;headers=h;},end(raw){body=JSON.parse(raw);}});return {handled,status,headers,body};
}
test('unauthenticated requests are denied before any source read',async()=>{const db=database();const r=await call(db,{auth:false});assert.equal(r.status,401);assert.equal(db.calls.length,0);});
test('cashier cannot read fiscal export',async()=>{const db=database({role:'cashier'});const r=await call(db);assert.equal(r.status,401);assert(!db.calls.some(c=>c.sql.includes('SELECT cs.id')));});
test('owner status describes missing fiscal snapshots without manufacturing an archive',async()=>{const r=await call(database());assert.equal(r.status,200);assert.equal(r.body.ready,false);assert(r.body.blockers.some(b=>b.code==='FISCAL_SNAPSHOT_MISSING'));assert.equal(r.headers['cache-control'],'no-store');});
test('download rechecks the source and refuses incomplete data',async()=>{const r=await call(database(),{path:'export'});assert.equal(r.status,409);assert.equal(r.body.ready,false);});
test('cross-tenant access fails before any source read',async()=>{const db=database({tenant:false});assert.equal((await call(db)).status,403);assert(!db.calls.some(c=>c.sql.includes('SELECT cs.id')));});
test('scoped accountant can only read granted business and period',async()=>{
 assert.equal((await call(database({grant:true}),{query:''})).status,200);
 assert.equal((await call(database({grant:true}),{query:'restaurantId=33333333-3333-4333-8333-333333333333'})).status,403);
 assert.equal((await call(database({grant:true}),{query:'from=2026-12-18'})).status,403);
});
test('rejects invalid dates, duplicate parameters, pages and excessive ranges',async()=>{
 for(const query of ['restaurantId='+rid+'&from=2026-02-30&to=2026-12-19','restaurantId='+rid+'&from=2026-12-19&from=2026-12-19&to=2026-12-19','restaurantId='+rid+'&from=2020-01-01&to=2026-12-19','restaurantId='+rid+'&from=2026-12-19&to=2026-12-19&cursor=x'])assert.equal((await call(database(),{query})).status,400);
});
test('fiscal routes are read-only',async()=>{const db=database();assert.equal((await call(db,{method:'POST'})).status,405);assert(!db.calls.some(c=>c.sql.includes('SELECT cs.id')));});
