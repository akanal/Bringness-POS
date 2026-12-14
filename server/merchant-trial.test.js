import test from 'node:test';
import assert from 'node:assert/strict';
import {shopPreview} from './shop-preview-policy.js';
import {trialFeatures} from './merchant-trial.js';
const admin='10000000-0000-0000-0000-000000000001', tenant='10000000-0000-0000-0000-000000000002', paid='10000000-0000-0000-0000-000000000003';
test('profiles preserve incompatible QR choices',()=>{
 assert.deepEqual(trialFeatures('retail'),['pos_base','personnel','ean_scanner','display_control']);
 assert(trialFeatures('restaurant_center').includes('center'));
 assert(!trialFeatures('restaurant_center').includes('table_qr'));
 assert(!trialFeatures('restaurant_table').includes('center'));
 assert.throws(()=>trialFeatures('unknown'),/invalid_trial_profile/);
});

test('active merchant trial is not purchasable through the separate POS-license shop',()=>{
 const args={cart:{'pos-online':1},plans:[{active:true,code:'pos_base_monthly',currency:'EUR',billing_type:'monthly',amount_cents:3499}],profile:{company_name:'Fixture',street:'Street',postal_code:'12345',city:'Berlin',country:'DE'}};
 const active=shopPreview({...args,merchantTrialActive:true});assert(active.issues.includes('already_active'));assert(active.account.hasBaseLicense);
 assert(!shopPreview({...args,merchantTrialActive:false}).issues.includes('already_active'));
});
