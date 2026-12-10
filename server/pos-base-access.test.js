import test from 'node:test';
import assert from 'node:assert/strict';
import {hasPosBaseAccess} from './pos-base-access.js';
const now=Date.parse('2026-12-10T00:00:00Z'),future='2027-01-10T00:00:00Z',past='2026-12-09T00:00:00Z';
const base={feature_code:'pos_base',status:'active',payment_status:'ok',ends_at:null};
test('default active row without license is denied',()=>assert.equal(hasPosBaseAccess([base],[],now),false));
test('unpaid default with grace is still denied',()=>assert.equal(hasPosBaseAccess([{...base,grace_until:future}],[],now),false));
test('paid bounded periods, paid cancellation grace, legacy contracts and downloads are preserved',()=>{
 assert(hasPosBaseAccess([{...base,ends_at:future}],[],now));
 assert(hasPosBaseAccess([{...base,ends_at:past,grace_until:future}],[],now));
 assert(hasPosBaseAccess([{...base,feature_code:'restaurant'}],[],now));
 assert(hasPosBaseAccess([],[{code:'download_license',status:'active'}],now));
 assert(hasPosBaseAccess([base],[{code:'online_monthly',status:'active',current_period_end:future}],now));
});
test('expired, inactive and indefinite trials denied; explicit manual access accepted',()=>{
 assert(!hasPosBaseAccess([{...base,ends_at:past}],[],now));
 assert(!hasPosBaseAccess([{...base,status:'inactive',ends_at:future}],[],now));
 assert(!hasPosBaseAccess([{...base,payment_status:'trial'}],[],now));
 assert(hasPosBaseAccess([{...base,payment_status:'trial',ends_at:future}],[],now));
 assert(hasPosBaseAccess([{...base,payment_status:'manual'}],[],now));
});
