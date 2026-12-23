import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const root=new URL('../../apps/web/public/service/',import.meta.url),html=await readFile(new URL('index.html',root),'utf8');
const tick=()=>new Promise(r=>setTimeout(r,15));
const w=new JSDOM(html,{url:'https://example.test/service/',runScripts:'outside-only',pretendToBeVisual:true}).window;
try{
 w.setInterval=()=>0;const calls=[];let reply,failed=false;
 w.fetch=async(path,opt={})=>{calls.push({path,body:opt.body&&JSON.parse(opt.body)});if(path==='/api/v1/staff/recovery'){if(reply)await reply;return {ok:!failed,status:failed?503:200,json:async()=>failed?{error:'Bitte später erneut versuchen.'}:{message:'E-Mail ist unterwegs.'}};}if(path==='/api/v1/waiter/bootstrap')return {ok:true,json:async()=>({email:'service@example.test',employee:{stamp_pin_digits:4,duty_state:'off',restaurant_id:'fixture',restaurant_name:'Bistro'},tables:[],products:[]})};return new Promise(()=>{});};
 w.localStorage.setItem('bringness-waiter-token','session');w.eval(await readFile(new URL('app.js',root),'utf8'));await tick();
 w.document.getElementById('serviceMore').open=true;w.document.getElementById('accessSettings').open=true;
 // A stale login form must never choose another account's email.
 w.document.getElementById('email').value='stale@example.test';
 for(const [button,kind]of [['moreForgotPassword','password'],['moreForgotPin','pin']]){
  let release;reply=new Promise(r=>release=r);w.document.getElementById(button).click();assert(w.document.getElementById(button).disabled);release();await tick();reply=null;
  assert.equal(calls.at(-1).body.kind,kind);assert.equal(calls.at(-1).body.email,'service@example.test');assert.match(w.document.getElementById('accessRecoveryMessage').textContent,/E-Mail ist unterwegs/);assert(!w.document.getElementById(button).disabled);
 }
 failed=true;w.document.getElementById('moreForgotPin').click();await tick();assert.match(w.document.getElementById('accessRecoveryMessage').textContent,/später/);assert(!w.document.getElementById('moreForgotPin').disabled);
 assert.equal(w.document.querySelectorAll('[data-home-action=swap]').length,0);assert(!html.includes('Alle ansehen'));assert.equal(w.document.querySelectorAll('#moreForgotPassword').length,1);assert.equal(w.document.querySelectorAll('#moreForgotPin').length,1);
 w.document.getElementById('serviceMore').open=false;w.document.getElementById('accessSettings').open=false;
 w.eval(await readFile(new URL('navigation.js',root),'utf8'));
 const base=w.history.length;w.document.getElementById('serviceMore').open=true;await tick();assert.equal(w.history.length,base+1);w.document.getElementById('accessSettings').open=true;await tick();w.history.back();await tick();await tick();assert(w.document.getElementById('serviceMore').open);assert(!w.document.getElementById('accessSettings').open);w.history.back();await tick();await tick();assert(!w.document.getElementById('serviceMore').open);
 w.document.getElementById('serviceMore').open=true;await tick();w.localStorage.removeItem('bringness-waiter-token');w.history.back();await tick();assert(!w.document.getElementById('serviceMore').open);
 console.log('Service repair: visible password/PIN recovery success and failure, correct account, double-submit guard, unique actions and browser Back with session isolation passed.');
}finally{w.close();}
