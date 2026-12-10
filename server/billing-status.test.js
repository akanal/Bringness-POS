import {test} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {handleBillingStatus} from './billing-status.js';
let features=[],entitlements=[],role='owner';
const original=pg.Pool.prototype.query;
pg.Pool.prototype.query=async function(sql){
 if(sql.includes('FROM sessions')){assert.match(sql,/must_change_password/);return {rows:[{id:'owner',company_id:'company',role}]};}
 if(sql.includes('FROM billing_plans bp'))return {rows:['pos_base_monthly','restaurant_monthly','table_qr_monthly','download_license'].map((code,i)=>({code,amount_cents:[2999,6999,2999,39900][i],currency:'EUR',billing_type:i===3?'one_time':'monthly'}))};
 if(sql.includes('FROM company_features'))return {rows:features};
 if(sql.includes('FROM company_entitlements'))return {rows:entitlements};
 throw Error('Unexpected query');
};
async function status(){let result;await handleBillingStatus({url:'/api/v1/billing/status',method:'GET',headers:{authorization:'Bearer test'}},{writeHead(code){assert.equal(code,200)},end(raw){result=JSON.parse(raw)}});return result}
const feature=code=>({feature_code:code,status:'active'});
test('unpaid default base does not grant access or mark a subscription as bought',async()=>{features=[feature('pos_base')];entitlements=[];const s=await status();assert(!s.features.pos_base);assert(s.plans.find(p=>p.code==='pos_base_monthly').eligible);assert(!s.plans.find(p=>p.code==='restaurant_monthly'))});
test('restaurant enables base without a separate base feature or QR',async()=>{features=[feature('restaurant')];entitlements=[];const s=await status();assert(s.features.pos_base);assert(s.features.restaurant);assert(s.features.table_management);assert(s.features.personnel);assert(s.features.kitchen);assert.equal(s.features.table_qr,false);assert(s.plans.find(p=>p.code==='pos_base_monthly').included);assert.equal(s.plans.find(p=>p.code==='restaurant_monthly').amount,69.99)});
test('download requires tables before QR and costs 399 euros',async()=>{features=[];entitlements=[{code:'download_license',status:'active'}];const s=await status();assert(s.features.pos_base);assert(s.downloadOnly);assert(!s.plans.find(p=>p.code==='restaurant_monthly'));assert.equal(s.plans.find(p=>p.code==='table_qr_monthly').eligible,false);assert.equal(s.plans.find(p=>p.code==='download_license').amount,399)});
test('expired restaurant disables QR even if QR feature remains active',async()=>{features=[{...feature('restaurant'),ends_at:'2020-01-01'},feature('table_qr')];entitlements=[];const s=await status();assert.equal(s.features.table_qr,false);assert.equal(s.plans.find(p=>p.code==='table_qr_monthly').eligible,false)});
test('canceled QR remains available until paid end, then base POS remains',async()=>{features=[{...feature('pos_base'),ends_at:'2099-01-01'},{...feature('table_qr'),payment_status:'canceled',ends_at:'2099-01-01'},feature('table_management')];entitlements=[];let s=await status();assert(s.features.table_qr);assert.equal(s.features.restaurant,false);features[1].ends_at='2020-01-01';s=await status();assert.equal(s.features.table_qr,false);assert(s.features.pos_base)});
test.after(()=>{pg.Pool.prototype.query=original});

test('waiter cannot read private subscription terms',async()=>{role='waiter';let code;try{await handleBillingStatus({url:'/api/v1/billing/status',method:'GET',headers:{authorization:'Bearer fixture'}},{writeHead(s){code=s;},end(){}});assert.equal(code,403);}finally{role='owner';}});
