import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const read=name=>readFileSync(new URL('../../apps/web/public/pos/'+name,import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
{
 const w=new JSDOM(read('index.html'),{url:'https://pos.test/pos/',runScripts:'outside-only'}).window;
 try{
  const select=w.document.getElementById('restaurant');select.innerHTML='<option value="shop">Testshop</option>';
  w.document.getElementById('moduleView').innerHTML='<div id="moduleBody"></div>';w.document.body.dataset.posView='einstellungen';let navigation;
  w.showModule=view=>{navigation=view};w.eval(read('business-management.js'));await tick();
  assert(w.document.getElementById('restaurant').closest('[hidden]'),'business controls parked outside normal register');
  w.document.getElementById('businessManagementOpen').click();assert.equal(navigation,'betriebe');
  w.document.body.dataset.posView='betriebe';w.bnRenderBusinessManagement(w.document.getElementById('moduleBody'));
  assert.equal(w.document.getElementById('restaurant'),select);assert.equal(select.value,'shop');assert(!select.closest('[hidden]'));
  w.document.body.dataset.posView='artikel';w.document.dispatchEvent(new w.CustomEvent('bringness:pos-view'));
  w.document.getElementById('moduleBody').replaceChildren();assert.equal(w.document.getElementById('restaurant'),select);assert.equal(select.value,'shop');assert(select.closest('[hidden]'));
 }finally{w.close()}
}
{
 const w=new JSDOM('<select id="restaurant"><option value="shop">Testshop</option></select><div id="moduleView"><h2></h2><div id="moduleBody"></div></div>',{url:'https://pos.test/pos/',runScripts:'outside-only'}).window;
 w.document.body.dataset.posView='lieferbestellungen';w.localStorage.setItem('bringness-pos-token','fixture');const writes=[];let ready=false,finish;
 w.api=async(path,options)=>{
  if(options){writes.push(JSON.parse(options.body));ready=true;return {};}
  if(finish)return new Promise(resolve=>{finish=resolve});
  return {orders:[{id:'00000000-0000-4000-8000-000000000001',mode:'delivery',created_at:'2026-12-16T12:00:00Z',status:'paid',payment_status:'paid',qr_ready_at:ready?'2026-12-16':null,total_cents:1234,postcode:'10115',customer_address:{recipient:'Testkunde',street:'Musterstraße 12–14',city:'Berlin'},items:[{name:'<img data-injected src=x>',quantity:2}]}]};
 };
 try{
  w.eval(read('delivery-orders.js'));const host=w.document.getElementById('moduleBody');await w.bnRenderDeliveryOrders(host);
  assert.equal(host.querySelector('a[href*="lieferapp"]'),null);
  assert.match(host.textContent,/Musterstraße 12–14/);assert.match(host.textContent,/2 × <img/);assert.equal(host.querySelector('[data-injected]'),null);
  const action=[...host.querySelectorAll('button')].find(button=>button.textContent==='Lieferbereit');assert(action);await action.onclick();assert.deepEqual(writes,[{status:'ready'}]);assert.match(host.textContent,/Geliefert/);
  finish=true;const pending=w.bnRenderDeliveryOrders(host);w.document.getElementById('restaurant').innerHTML='<option value="other">Anderer Betrieb</option>';host.textContent='Anderer Betrieb';finish({orders:[]});await pending;assert.equal(host.textContent,'Anderer Betrieb');
 }finally{w.close()}
}
console.log('POS workflows passed: business controls survive navigation, direct delivery inbox, safe customer/item text, fulfilment and stale restaurant isolation.');

for(const role of ['owner','manager','waiter','customer']){
 const w=new JSDOM('<body data-pos-view="einstellungen"><select id="restaurant"><option value="shop">Test</option></select><div id="moduleBody"></div></body>',{url:'https://pos.test/pos/',runScripts:'outside-only'}).window;
 try{
  w.localStorage.setItem('bringness-pos-token','fixture');
  w.fetch=async()=>({ok:role==='owner',json:async()=>({restaurants:[{id:'shop'}]})});
  w.eval(read('settings-groups.js'));w.bnGroupPosSettings(w.document.getElementById('moduleBody'));await tick();
  const group=w.document.querySelector('[data-settings-section=apps]');
  assert.equal(Boolean(group),role==='owner');
  if(group){assert.equal(group.querySelector('summary').textContent,'Apps');assert.match(group.querySelector('a').href,/\/pos\/lieferapp\/index.html$/);w.bnGroupPosSettings(w.document.getElementById('moduleBody'));await tick();assert.equal(w.document.querySelectorAll('[data-settings-section=apps]').length,1);}
 }finally{w.close()}
}

// Invitations use the existing role-specific server routes and never the owner's password.
for(const role of ['driver','waiter']){
 const w=new JSDOM('<body data-pos-view="einstellungen"><select id="restaurant"><option value="shop">Test</option></select><div id="moduleBody"></div></body>',{url:'https://pos.test/pos/',runScripts:'outside-only'}).window;
 try{
  w.localStorage.setItem('bringness-pos-token','fixture');let release;const requests=[];
  w.fetch=async(path,options)=>{
   if(!options?.method)return {ok:true,json:async()=>({restaurants:[{id:'shop'}]})};
   requests.push({path,options});return new Promise(resolve=>release=()=>resolve({ok:true,status:201,json:async()=>({mailStatus:'queued'})}));
  };
  w.eval(read('settings-groups.js'));w.bnGroupPosSettings(w.document.getElementById('moduleBody'));await tick();
  const form=w.document.querySelector('[data-app-invitation="'+role+'"]');assert(form);
  form.elements.email.value='person@example.test';if(role==='driver')form.elements.name.value='Test Fahrer';
  const first=form.onsubmit({preventDefault(){}});await form.onsubmit({preventDefault(){}});assert.equal(requests.length,1);
  assert.equal(requests[0].path,role==='driver'?'/api/v1/driver/invite':'/api/v1/waiters');
  assert.deepEqual(JSON.parse(requests[0].options.body),{restaurantId:'shop',email:'person@example.test',...(role==='driver'?{name:'Test Fahrer'}:{})});
  release();await first;assert.match(form.textContent,/für den E-Mail-Versand gespeichert/);assert.match(form.textContent,/48 Stunden/);assert.equal(form.elements.email.value,'');
  // An unconfirmed write is not automatically repeated or presented as sent.
  w.fetch=async()=>{throw new w.TypeError('offline')};form.elements.email.value='other@example.test';if(role==='driver')form.elements.name.value='Test Fahrer';
  await form.onsubmit({preventDefault(){}});assert.match(form.textContent,/Versandstatus unklar/);assert(form.querySelector('button').disabled);
 }finally{w.close()}
}
{
 const w=new JSDOM('<body data-pos-view="einstellungen"><select id="restaurant"><option value="shop">Test</option><option value="other">Andere</option></select><div id="moduleBody"></div></body>',{url:'https://pos.test/pos/',runScripts:'outside-only'}).window;
 try{
  w.localStorage.setItem('bringness-pos-token','fixture');let release;
  w.fetch=async(path,options)=>options?.method?new Promise(resolve=>release=()=>resolve({ok:true,status:201,json:async()=>({})})):({ok:true,json:async()=>({restaurants:[{id:'shop'},{id:'other'}]})});
  w.eval(read('settings-groups.js'));w.bnGroupPosSettings(w.document.getElementById('moduleBody'));await tick();
  const form=w.document.querySelector('[data-app-invitation=waiter]');form.elements.email.value='person@example.test';const pending=form.onsubmit({preventDefault(){}});
  w.document.getElementById('restaurant').value='other';release();await pending;assert.equal(w.document.querySelector('[data-settings-section=apps]'),null);
 }finally{w.close()}
}
// A direct owner-app entry stays on that page; sign-in offers a fixed return path.
for(const signedIn of [true,false]){
 const w=new JSDOM(read('lieferapp/index.html'),{url:'https://pos.test/pos/lieferapp/index.html',runScripts:'outside-only'}).window;
 try{
  if(signedIn)w.localStorage.setItem('bringness-pos-token','fixture');
  w.fetch=async path=>({ok:true,json:async()=>String(path).endsWith('delivery-push')?{publicKey:null,restaurants:[{id:'shop',name:'Test'}]}:{orders:[]}});
  w.eval(read('lieferapp/app.js'));await tick();await tick();
  assert.equal(w.location.pathname,'/pos/lieferapp/index.html');
  assert.equal(w.document.getElementById('controls').hidden,!signedIn);
  if(signedIn){assert.match(w.document.querySelector('[data-pos-view=kasse]').href,/restaurantId=shop/);assert.equal(w.document.getElementById('enable').disabled,true);}
  else assert.equal(w.document.getElementById('login').getAttribute('href'),'/pos/?returnTo=owner-app');
 }finally{w.close()}
}
console.log('Apps passed: owner page stays open, fixed login return, role-bound email invitations, duplicate guards, queued/uncertain status and stale-business isolation.');
