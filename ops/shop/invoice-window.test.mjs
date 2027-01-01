import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {useShopTestClock} from './test-clock.mjs';
import {fixture} from './fixture.mjs';
import {migrateShopDrafts,saveShopDraft} from '../../server/shop-drafts.js';
import {loadShopPreview} from '../../server/shop-account.js';
useShopTestClock('2027-01-01T00:00:00Z');
test('Berlin 2027: real SQL draft creation preserves Windows invoice gate and monthly availability',async()=>{
 const f=await fixture();try{
  await migrateShopDrafts(f.pool);
  const {now}=(await f.db.query('SELECT clock_timestamp() AS now')).rows[0];
  assert.match(new Date(now).toISOString(),/^2027-01-01/);
  const preview=await loadShopPreview(f.pool,f.a,{'pos-download':1});
  assert.deepEqual(preview.issues,['download_invoice_format_not_ready']);
  await assert.rejects(saveShopDraft(f.pool,{token:'owner-a',requestId:crypto.randomUUID(),cart:{'pos-download':1}}),{code:'DRAFT_INELIGIBLE'});
  assert.equal((await f.db.query('SELECT count(*)::int AS n FROM shop_order_drafts')).rows[0].n,0);
  const monthly=await saveShopDraft(f.pool,{token:'owner-a',requestId:crypto.randomUUID(),cart:{'pos-online':1}});
  assert.deepEqual(monthly.snapshot.issues,[]);assert.equal(monthly.canPay,false);assert.equal(monthly.canActivate,false);
 }finally{await f.db.close();}
});
