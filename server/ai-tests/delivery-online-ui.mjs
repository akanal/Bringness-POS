import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const source=await readFile(new URL('../../apps/web/public/pos/delivery-online-settings.js',import.meta.url),'utf8');
const restaurant='10000000-0000-4000-8000-000000000001';
function fixture(){
 const dom=new JSDOM('<select id="restaurant"><option value="'+restaurant+'">Restaurant</option><option value="other">Anderer Betrieb</option></select><section id="host"></section>',{url:'https://bringness.de/pos/',runScripts:'outside-only'});
 const w=dom.window;w.localStorage.setItem('bringness-pos-token','fixture');
 let state={active:false,mode:'live',revision:0,configured:true},writes=[],hold=null;
 w.fetch=async(path,options)=>{
  if(path==='/api/v1/pos/delivery/mollie?restaurantId='+restaurant)return {ok:true,json:async()=>({configured:true,status:'verified',profileId:'pfl_fixture'})};
  assert.equal(path,'/api/v1/pos/delivery/online?restaurantId='+restaurant);
  assert.equal(options.headers.Authorization,'Bearer fixture');
  if(options.method==='PUT'){
   const body=JSON.parse(options.body);writes.push(body);assert.equal(body.confirm,true);assert.equal(body.revision,state.revision);
   if(hold)await hold;
   state={...state,active:body.active,mode:body.mode,revision:state.revision+1};
  }
  return {ok:true,json:async()=>({...state})};
 };
 w.ensurePersonnelAccess=async()=>true;w.eval(source);
 const host=w.document.getElementById('host');
 return {w,dom,host,writes,hold:promise=>{hold=promise;},mount:()=>w.bnDeliveryOnlineSettings(host,restaurant)};
}
{
 const f=fixture();try{
  await f.mount();const check=f.host.querySelector('input'),save=f.host.querySelector('button');
  assert.equal(check.checked,false);assert.match(f.host.textContent,/Provision derzeit 0/);
  check.checked=true;await save.onclick();assert.deepEqual(f.writes,[{active:true,revision:0,confirm:true,mode:'live'}]);assert.match(f.host.textContent,/ist für diesen Betrieb freigeschaltet/);
  check.checked=false;await save.onclick();assert.equal(f.writes[1].revision,1);assert.equal(f.writes[1].active,false);
  f.w.ensurePersonnelAccess=async()=>false;check.checked=true;await save.onclick();assert.equal(f.writes.length,2);assert.match(f.host.textContent,/Verwaltungs-PIN/);
 }finally{f.dom.window.close();}
}
{
 const f=fixture();try{
  await f.mount();let release;f.hold(new Promise(resolve=>{release=resolve;}));
  f.host.querySelector('input').checked=true;const save=f.host.querySelector('button');
  const first=save.onclick(),second=save.onclick();await new Promise(resolve=>setImmediate(resolve));
  f.w.document.getElementById('restaurant').value='other';release();await Promise.all([first,second]);
  assert.equal(f.writes.length,1);assert(!f.host.textContent.includes('ist für diesen Betrieb freigeschaltet'));
 }finally{f.dom.window.close();}
}
{
 const f=fixture();try{
  await f.mount();
  const mode=f.host.querySelector('select'),check=f.host.querySelector('input'),save=f.host.querySelector('button');
  assert.equal(mode.value,'live');mode.value='test';check.checked=true;await save.onclick();
  assert.deepEqual(f.writes,[{active:true,revision:0,confirm:true,mode:'test'}]);
  assert.equal(mode.value,'test');assert.match(f.host.textContent,/ist für diesen Betrieb freigeschaltet/);
 }finally{f.dom.window.close();}
}
const app=await readFile(new URL('../../apps/web/public/pos/app.js',import.meta.url),'utf8');
const boardSource=app.slice(app.indexOf('function isTableServiceOrder('),app.indexOf('async function renderOrderBoard('));
const dom=new JSDOM('',{runScripts:'outside-only'});
try{
 dom.window.eval(boardSource);
 const order={id:restaurant,source:'shop_delivery_live',status:'paid',qr_service_mode:'restaurant',created_at:'2026-12-15T12:00:00Z'};
 assert.equal(dom.window.visibleBoardOrders([order],'kueche').length,1);
 assert.equal(dom.window.visibleBoardOrders([{...order,qr_ready_at:'ready'}],'kueche').length,0);
 assert.equal(dom.window.visibleBoardOrders([{...order,qr_ready_at:'ready'}],'bestellungen').length,1);
 assert.equal(dom.window.visibleBoardOrders([{...order,status:'payment_review'}],'kueche').length,1);
}finally{dom.window.close();}
console.log('Delivery online UI passed: explicit unchecked activation, 0% text, revision, PIN, duplicate submit, stale restaurant and paid kitchen visibility.');
for(const [count,more] of [[1,false],[2,false],[1,true],[0,false]]){
 const f=fixture();try{
  const fallback=f.w.fetch,calls=[];
  f.w.fetch=async(path,options)=>{
   if(!path.includes('/delivery/mollie?'))return fallback(path,options);
   const body=JSON.parse(options.body||'{}');calls.push(body);
   return {ok:true,json:async()=>body.action==='profiles'
    ?{more,profiles:Array.from({length:count},(_,i)=>({id:'pfl_'+i,name:'<img src=x>'}))}
    :{configured:true,status:'pending'}};
  };
  await f.mount();
  const field=f.host.querySelector('[aria-label="Mollie-Profil-ID"]');
  assert.equal(field.value,count===1&&!more?'pfl_0':'');
  assert.equal(f.host.querySelector('img'),null);
  assert.deepEqual(calls,[{},{action:'profiles'}]);
  assert.equal(f.writes.length,0);
  if(count===2){
   const select=f.host.querySelector('[aria-label="Verifizierte Mollie-Profile"]');select.selectedIndex=2;select.onchange();
   assert.equal(field.value,'pfl_1');
  }
 }finally{f.dom.window.close()}
}
{
 const f=fixture();try{
  const fallback=f.w.fetch;
  f.w.fetch=async(path,options)=>options.body&&path.includes('/delivery/mollie?')
   ?{ok:true,json:async()=>({canReceiveSettlements:null,canReceivePayments:true,liveCardAvailable:false,onboardingStatus:'in-review'})}
   :fallback(path,options);
  await f.mount();
  await [...f.host.querySelectorAll('button')].find(b=>b.textContent==='Mollie-Status prüfen').onclick();
  assert.match(f.host.textContent,/Auszahlung laut Mollie möglich unbekannt/);
  assert.match(f.host.textContent,/Karten verfügbar nein/);
  assert.equal(f.writes.length,0);
  f.w.ensurePersonnelAccess=async()=>{f.w.document.getElementById('restaurant').value='other';return true};
  await f.host.querySelector('button').onclick();
  assert.equal(f.writes.length,0);
 }finally{f.dom.window.close()}
}
console.log('Profile discovery, selection, read-only readiness and session scope passed.');
