import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read=file=>readFileSync(new URL('../../apps/web/public/fahrer/'+file,import.meta.url),'utf8');
async function phone(t){
 const dom=new JSDOM(read('index.html'),{runScripts:'outside-only',pretendToBeVisual:true,url:'https://example.test/fahrer/'});
 const w=dom.window;
 t.after(()=>w.close());
 const timers=new Map();
 let seq=0;
 w.setTimeout=(fn,ms)=>{timers.set(++seq,{fn,ms});return seq};
 w.clearTimeout=id=>timers.delete(id);
 const api={orders:{orders:[],collections:[{id:'one',cents:100},{id:'two',cents:200}]},
  qr:({id})=>({qr:id,cents:id==='one'?100:200})};
 w.fetch=async(path,options)=>({
  ok:!path.endsWith('/session'),
  json:async()=>path.endsWith('/qr')?api.qr(JSON.parse(options.body)):structuredClone(api.orders)
 });
 w.eval(read('app.js')+'\nwindow.showDriver=showDriver;');
 await w.document.getElementById('refreshOrders').onclick();
 return {api,doc:w.document,buttons:w.document.querySelectorAll('#orders button'),
  images:()=>Array.from(w.document.querySelectorAll('#orders img'),img=>img.getAttribute('src')),
  hide:()=>w.dispatchEvent(new w.Event('pagehide')),
  fire(ms){
   const [id,{fn}]=[...timers].find(([,v])=>v.ms===ms);
   timers.delete(id);
   return fn();
  },timers};
}

test('driver closes QR when assignment disappears and preserves the 30 second limit',async t=>{
 const p=await phone(t);
 await p.buttons[0].onclick();
 await p.fire(4000);
 assert.deepEqual(p.images(),['one']);
 p.api.orders.collections.shift();
 await p.fire(4000);
 assert.deepEqual(p.images(),[]);
 assert.equal(p.timers.size,0);
 const q=await phone(t);
 await q.buttons[0].onclick();
 await q.fire(30000);
 assert.deepEqual(q.images(),[]);
 assert.equal(q.timers.size,0);
});

test('a late QR cannot replace the selected order or survive leaving the page',async t=>{
 const p=await phone(t);
 let release;
 const first=new Promise(resolve=>{release=resolve});
 p.api.qr=({id})=>id==='one'?first:{qr:id,cents:200};
 const pending=p.buttons[0].onclick();
 await p.buttons[1].onclick();
 release({qr:'one',cents:100});
 await pending;
 assert.deepEqual(p.images(),['two']);
 p.hide();
 assert.deepEqual(p.images(),[]);
 assert.equal(p.timers.size,0);
});

test('changed amount or failed refresh removes the QR',async t=>{
 for(const fail of [false,true]){
  const p=await phone(t);
  await p.buttons[0].onclick();
  if(fail)Object.defineProperty(p.api,'orders',{get(){throw Error('offline')}});
  else p.api.orders.collections[0].cents++;
  await p.fire(4000);
  assert.deepEqual(p.images(),[]);
  assert.equal(p.timers.size,0);
 }
});

test('driver sees kitchen release without refresh and advances once per tap',async t=>{
 const p=await phone(t);
 const order={id:'a',number:5,state:'accepted',paid:true,ready:false,revision:2};
 p.doc.getElementById('dashboard').hidden=false;
 p.api.orders={orders:[order],collections:[]};
 await p.doc.getElementById('refreshOrders').onclick();
 const action=()=>p.doc.querySelector('#orders section > button');
 assert.equal(action(),null);
 order.ready=true;
 await p.fire(10000);
 assert.equal(action().textContent,'Losfahren');
 const button=action();
 await p.fire(10000);
 assert.equal(action(),button);
 const sent=[];
 const w=p.doc.defaultView,fetch=w.fetch;
 w.fetch=async(path,options)=>{
  if(path.endsWith('/advance')){
   sent.push(JSON.parse(options.body));
   order.state='dispatched';
  }
  return fetch(path,options);
 };
 await Promise.all([button.onclick(),button.onclick()]);
 assert.deepEqual(sent,[{orderId:'a',state:'dispatched',revision:2}]);
 assert.equal(action().textContent,'Zustellung bestätigen');
});

test('active deliveries come first and background checks leave an open QR intact',async t=>{
 const p=await phone(t);
 p.doc.getElementById('dashboard').hidden=false;
 p.api.orders.orders=['accepted','assigned','accepted','dispatched'].map((state,i)=>({state,number:i,paid:true,ready:i!==0}));
 await p.doc.getElementById('refreshOrders').onclick();
 assert.deepEqual(Array.from(p.doc.querySelectorAll('#orders h2'),h=>h.textContent),[3,2,1,0].map(n=>'Bestellung '+n));
 assert.equal(p.doc.querySelectorAll('#orders section > button')[2].textContent,'Annehmen');
 await p.doc.querySelector('#orders > button').onclick();
 await p.fire(10000);
 assert.deepEqual(p.images(),['one']);
});

test('driver menu scopes sound preferences to the current account',async t=>{
 const {doc}=await phone(t);
 const w=doc.defaultView;
 const get=id=>doc.getElementById(id);
 assert.equal(get('more').hidden,true);
 const enter=id=>w.showDriver({id,display_name:id,restaurant_id:'demo'});
 enter('one');
 assert.equal(get('more').hidden,false);
 assert.deepEqual(Array.from(doc.querySelectorAll('.panel summary'),s=>s.textContent),['Mein Zugang','Klingelton & Vibration','Meine Dienstzeiten']);
 get('signalTone').value='bell';
 get('signalTone').onchange();

 enter('two');
 assert.equal(get('signalTone').value,'falling');

 enter('one');
 assert.equal(get('signalTone').value,'bell');

 get('more').open=true;
 doc.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));
 assert.equal(get('more').open,false);
 await get('logout').onclick();
 assert.equal(get('more').hidden,true);
});

test('nearest stop then nearest neighbour, with manual override retained on refresh',async t=>{
 const p=await phone(t);
 p.api.orders={collections:[],orders:[9,2,4].map(number=>({
  id:String(number),number,state:'dispatched',ready:true,paid:true,
  origin:{latitude:52,longitude:13},point:{latitude:52,longitude:13+number/100}
 }))};
 const refresh=()=>p.doc.getElementById('refreshOrders').onclick();
 await refresh();
 const sequence=()=>Array.from(p.doc.querySelectorAll('#orders h2'),e=>e.textContent);
 assert.deepEqual(sequence(),['Bestellung 2','Bestellung 4','Bestellung 9']);
 p.doc.querySelectorAll('.orderOptions button')[4].click();
 await refresh();
 assert.deepEqual(sequence(),['Bestellung 9','Bestellung 4','Bestellung 2']);
});

test('driver rings, waits two seconds, speaks and waits two seconds after speech before ringing again',async t=>{
 const p=await phone(t),w=p.doc.defaultView,events=[];
 let utterance;
 w.AudioContext=class{
  state='running';currentTime=0;
  createOscillator(){return {frequency:{},connect:g=>g,start:()=>events.push('tone'),stop(){}}}
  createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}
 };
 w.SpeechSynthesisUtterance=class{};
 w.speechSynthesis={speak:s=>{utterance=s;events.push('speech')}};
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const done=p.doc.getElementById('notificationsBtn').onclick();
 await p.fire(660);await flush();
 assert.deepEqual(events,['tone','tone','tone']);
 await p.fire(2000);await flush();
 assert.equal(events.at(-1),'speech');
 assert.equal([...p.timers.values()].some(t=>t.ms===2000),false);
 utterance.onend();await flush();
 await p.fire(2000);await flush();
 assert.deepEqual(events.slice(4),['tone','tone','tone']);
 await p.fire(660);await done;
});

test('driver order menu and click to call are scoped to each stop',async t=>{
 const p=await phone(t);
 p.api.orders={collections:[],orders:['+493023125000',null,'javascript:bad'].map((phone,i)=>({
  id:String(i),number:i+1,state:['assigned','accepted','dispatched'][i],point:{latitude:52,longitude:13},ready:true,paid:true,phone
 }))};
 await p.doc.getElementById('refreshOrders').onclick();
 assert.deepEqual([...p.doc.querySelectorAll('#orders a[href^=tel]')].map(link=>link.href),['tel:+493023125000']);
 const menus=p.doc.querySelectorAll('.orderOptions');
 assert.equal(menus.length,3);
 for(const menu of menus){
  assert.ok(menu.querySelector('form'));
  assert.equal(new URL(menu.querySelector('a').href).searchParams.get('destination'),'52,13');
 }
 menus[0].querySelector('summary').click();
 assert.equal(menus[0].open,true);
 assert.equal(menus[0].querySelector('strong').textContent,'Problem melden');
 p.doc.body.click();
 assert.equal(menus[0].open,false);
});

test('duty start and end follow server state, clearing the order list on sign-out',async t=>{
 const p=await phone(t),w=p.doc.defaultView;
 w.showDriver({id:'person',display_name:'Test'});
 const duty={onDuty:false,last:null};
 const requests=[];
 w.fetch=async(path,options)=>{
  if(path.endsWith('/duty')){
   duty.onDuty=JSON.parse(options.body).enabled;
   requests.push(duty.onDuty);
   return {ok:true,json:async()=>duty};
  }
  return {ok:true,json:async()=>({...p.api.orders,duty})};
 };
 const get=id=>p.doc.getElementById(id);
 await get('refreshOrders').onclick();
 assert.equal(get('orders').childElementCount,0);
 assert.equal(get('clock').hidden,false);
 await get('clock').onclick();
 assert.equal(get('orders').childElementCount,2);
 assert.equal(get('endDuty').hidden,false);
 await get('endDuty').onclick();
 assert.equal(get('orders').childElementCount,0);
 assert.deepEqual(requests,[true,false]);
});

test('absent customer blocks confirmation until a separate retry is recorded',async t=>{
 const p=await phone(t),w=p.doc.defaultView;
 const order={id:'42',number:42,revision:3,state:'dispatched',paid:true,ready:true,issue:{reason:'Kunde nicht da'}};
 p.api.orders={orders:[order],collections:[]};
 const fetch=w.fetch;
 const sent=[];
 w.fetch=async(path,options)=>{
  if(path.endsWith('/advance')){
   sent.push(JSON.parse(options.body).state);
   order.issue.retried=true;
   order.revision++;
  }
  return fetch(path,options);
 };
 await p.doc.getElementById('refreshOrders').onclick();
 const action=()=>p.doc.querySelector('#orders section > button');
 assert.equal(action().parentElement.dataset.stage,'problem');
 assert.equal(action().textContent,'Erneut versuchen');
 assert.ok(!p.doc.getElementById('orders').textContent.includes('Zustellung bestätigen'));
 await action().onclick();
 assert.deepEqual(sent,['retry']);
 assert.equal(action().parentElement.dataset.stage,'dispatched');
 assert.equal(action().textContent,'Zustellung bestätigen');
});
