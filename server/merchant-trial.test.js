import test from 'node:test';
import assert from 'node:assert/strict';
import {trialFeatures} from './merchant-trial.js';
const admin='10000000-0000-0000-0000-000000000001', tenant='10000000-0000-0000-0000-000000000002', paid='10000000-0000-0000-0000-000000000003';
test('profiles preserve incompatible QR choices',()=>{
 assert.deepEqual(trialFeatures('retail'),['pos_base','personnel','ean_scanner','display_control']);
 assert(trialFeatures('restaurant_center').includes('center'));
 assert(!trialFeatures('restaurant_center').includes('table_qr'));
 assert(!trialFeatures('restaurant_table').includes('center'));
 assert.throws(()=>trialFeatures('unknown'),/invalid_trial_profile/);
});
