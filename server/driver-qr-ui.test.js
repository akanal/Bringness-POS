import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../apps/web/public/fahrer/app.js',import.meta.url),'utf8');
function fixture(){
 const timers=new Map(),intervals=new Map(),events=new Map(),elements=new Map();let seq=0,intervalId=0,images=[],orderRequests=0,ordersGate=null;
 function element(type){
  const node={type,disabled:false,hidden:false,textContent:'',elements:{restaurantId:{value:''}},children:[],scrollTop:0,
   after(image){images.push(image)},remove(){images=images.filter(i=>i!==node);for(const parent of elements.values())parent.children=parent.children.filter(child=>child!==node);},
   append(...children){node.children.push(...children)},insertBefore(child,before){node.children=node.children.filter(item=>item!==child);const index=node.children.indexOf(before);node.children.splice(index<0?node.children.length:index,0,child);},
   replaceChildren(...children){node.children=[...children];node.textContent='';images=[]},querySelector(){return null}};
  return node;
 }
 const get=id=>{if(!elements.has(id))elements.set(id,element(id));return elements.get(id)};
 const api={orders:{orders:[],collections:[{id:'one',cents:100},{id:'two',cents:200}]},qr:({id})=>({qr:id,cents:id==='one'?100:200})};
 const document={hidden:false,getElementById:get,querySelectorAll:()=>[],createElement:element,addEventListener:(name,fn)=>events.set(name,fn)};
 const context={document,window:{addEventListener:(name,fn)=>events.set(name,fn)},URLSearchParams,location:{search:'',hash:'',pathname:'/fahrer/'},localStorage:{getItem:()=>null},setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq},
  clearTimeout:id=>timers.delete(id),setInterval:(fn,ms)=>{intervals.set(++intervalId,{fn,ms});return intervalId;},clearInterval:id=>intervals.delete(id),
  fetch:async(path,options)=>{if(path.endsWith('/orders')){orderRequests++;if(ordersGate)await ordersGate;}return {ok:!path.endsWith('/session'),status:path.endsWith('/session')?401:200,json:async()=>path.endsWith('/qr')?api.qr(JSON.parse(options.body)):structuredClone(api.orders)}}};
 vm.runInNewContext(source,context);
 return {api,document,get,timers,intervals,images:()=>images.map(i=>i.src),event:name=>events.get(name)?.(),load:()=>context.loadOrders(),showDriver:()=>context.showDriver({restaurant_id:'12345678-1234-1234-1234-123456789abc',display_name:'Testfahrer'}),holdOrders:gate=>{ordersGate=gate;},buttons:()=>get('orders').children,orderRequests:()=>orderRequests,async fire(ms){const entry=[...timers].find(([,v])=>v.ms===ms);assert.ok(entry,'timer '+ms);timers.delete(entry[0]);await entry[1].fn();},async fireInterval(){const entry=[...intervals.values()][0];assert.ok(entry,'10s refresh interval');assert.equal(entry.ms,10000);await entry.fn();}};
}
test('driver QR closes on missing/changed assignment, network failure or maximum display time',async()=>{
 for(const mode of ['missing','amount','offline','expiry']){
  const p=fixture();p.showDriver();await p.load();await p.buttons()[0].onclick();assert.deepEqual(p.images(),['one']);
  if(mode==='missing')p.api.orders.collections.shift();
  if(mode==='amount')p.api.orders.collections[0].cents++;
  if(mode==='offline')Object.defineProperty(p.api,'orders',{get(){throw Error('offline')}});
  await p.fire(mode==='expiry'?30000:4000);
  assert.deepEqual(p.images(),[]);assert.equal(p.timers.size,0);
 }
});
test('driver keeps a current code, safely switches codes and closes on page hide',async()=>{
 const p=fixture();p.showDriver();await p.load();await p.buttons()[0].onclick();await p.fire(4000);assert.deepEqual(p.images(),['one']);
 await p.buttons()[1].onclick();assert.deepEqual(p.images(),['two']);
 p.event('pagehide');assert.deepEqual(p.images(),[]);assert.equal(p.timers.size,0);
});
test('late QR cannot replace a different selection or reappear after hiding',async()=>{
 const p=fixture();p.showDriver();await p.load();let release;const delayed=new Promise(resolve=>{release=resolve});
 p.api.qr=({id})=>id==='one'?delayed:{qr:'two',cents:200};
 const first=p.buttons()[0].onclick();await p.buttons()[1].onclick();release({qr:'one',cents:100});await first;
 assert.deepEqual(p.images(),['two']);p.document.hidden=true;p.event('visibilitychange');assert.deepEqual(p.images(),[]);assert.equal(p.timers.size,0);
});
test('automatic refresh keeps unchanged cards and an open QR untouched',async()=>{
 const p=fixture();p.showDriver();await p.load();const card=p.buttons()[0],ordersBefore=p.orderRequests();
 p.get('orders').scrollTop=37;await p.fireInterval();assert.equal(p.orderRequests(),ordersBefore+1);assert.equal(p.buttons()[0],card);assert.equal(p.get('orders').scrollTop,37);
 await card.onclick();assert.deepEqual(p.images(),['one']);const whileQR=p.orderRequests();
 await p.fireInterval();assert.equal(p.orderRequests(),whileQR);assert.deepEqual(p.images(),['one']);
});
test('concurrent list loads share one request',async()=>{
 const p=fixture();let release;const gate=new Promise(resolve=>{release=resolve;});p.holdOrders(gate);
 p.showDriver();const first=p.load();const second=p.load();assert.equal(p.orderRequests(),1);release();await Promise.all([first,second]);assert.equal(p.orderRequests(),1);
});
