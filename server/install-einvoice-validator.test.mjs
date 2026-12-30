import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fetchPinned} from './install-einvoice-validator.mjs';
const bytes=Buffer.from('synthetic pinned artifact'),sha=createHash('sha256').update(bytes).digest('hex');
const url='https://repo1.maven.org/maven2/org/kosit/validator/1.6.3/validator-1.6.3-standalone.jar';
test('official Maven fallback preserves exact checksum',async()=>{
 const seen=[];
 const actual=await fetchPinned(url,sha,100,async source=>{
  seen.push(source);return seen.length===1?new Response(null,{status:503}):new Response(bytes);
 });
 assert.deepEqual(actual,bytes);assert.deepEqual(seen,[url,url.replace('repo1.maven.org','repo.maven.apache.org')]);
});
test('checksum mismatch and oversized artifact do not trigger fallback',async()=>{
 for(const [response,error] of [[new Response('wrong'),/integrity mismatch/],[new Response(bytes,{headers:{'content-length':'101'}}),/too large/]]){
  let count=0;await assert.rejects(fetchPinned(url,sha,100,async()=>{count++;return response}),error);assert.equal(count,1);
 }
});
test('transient config download retries without changing source',async()=>{
 const config='https://github.com/itplr-kosit/validator-configuration-xrechnung/releases/download/v2026-08-31/xrechnung-3.0.2-validator-configuration-2026-08-31.zip';
 const seen=[];assert.deepEqual(await fetchPinned(config,sha,100,async source=>{seen.push(source);return seen.length===1?new Response(null,{status:502}):new Response(bytes)}),bytes);
 assert.deepEqual(seen,[config,config]);
});
