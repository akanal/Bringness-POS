import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../apps/web/public/fahrer/app.js',import.meta.url),'utf8');
function fixture(){
 const timers=new Map(),events=new Map(),elements=new Map();let seq=0,images=[];
 function element(type){
  const node={type,disabled:false,hidden:false,textContent:'',elements:{restaurantId:{value:''}},children:[],
   after(image){images.push(image)},remove(){images=images.filter(i=>i!==node)},append(...children){node.children.push(...children)},
   replaceChildren(){node.children=[];images=[]},querySelector(){return null}};
  return node;
 }
 const get=id=>{if(!elements.has(id))elements.set(id,element(id));return elements.get(id)};
 const api={orders:{orders:[],collections:[{id:'one',cents:100},{id:'two',cents:200}]},qr:({id})=>({qr:id,cents:id==='one'?100:200})};
 const document={hidden:false,getElementById:get,querySelectorAll:()=>[],createElement:element,addEventListener:(name,fn)=>events.set(name,fn)};
 const context={document,window:{addEventListener:(name,fn)=>events.set(name,fn)},URLSearchParams,location:{search:'',hash:'',pathname:'/fahrer/'},localStorage:{getItem:()=>null},setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq},
  clearTimeout:id=>timers.delete(id),fetch:async(path,options)=>({ok:!path.endsWith('/session'),status:path.endsWith('/session')?401:200,json:async()=>path.endsWith('/qr')?api.qr(JSON.parse(options.body)):structuredClone(api.orders)})};
 vm.runInNewContext(source,context);
 return {api,document,get,timers,images:()=>images.map(i=>i.src),event:name=>events.get(name)?.(),load:()=>get('refreshOrders').onclick(),buttons:()=>get('orders').children,async fire(ms){const entry=[...timers].find(([,v])=>v.ms===ms);assert.ok(entry,'timer '+ms);timers.delete(entry[0]);await entry[1].fn();}};
}
test('driver QR closes on missing/changed assignment, network failure or maximum display time',async()=>{
 for(const mode of ['missing','amount','offline','expiry']){
  const p=fixture();await p.load();await p.buttons()[0].onclick();assert.deepEqual(p.images(),['one']);
  if(mode==='missing')p.api.orders.collections.shift();
  if(mode==='amount')p.api.orders.collections[0].cents++;
  if(mode==='offline')Object.defineProperty(p.api,'orders',{get(){throw Error('offline')}});
  await p.fire(mode==='expiry'?30000:4000);
  assert.deepEqual(p.images(),[]);assert.equal(p.timers.size,0);
 }
});
test('driver keeps a current code, safely switches codes and closes on page hide',async()=>{
 const p=fixture();await p.load();await p.buttons()[0].onclick();await p.fire(4000);assert.deepEqual(p.images(),['one']);
 await p.buttons()[1].onclick();assert.deepEqual(p.images(),['two']);
 p.event('pagehide');assert.deepEqual(p.images(),[]);assert.equal(p.timers.size,0);
});
test('late QR cannot replace a different selection or reappear after hiding',async()=>{
 const p=fixture();await p.load();let release;const delayed=new Promise(resolve=>{release=resolve});
 p.api.qr=({id})=>id==='one'?delayed:{qr:'two',cents:200};
 const first=p.buttons()[0].onclick();await p.buttons()[1].onclick();release({qr:'one',cents:100});await first;
 assert.deepEqual(p.images(),['two']);p.document.hidden=true;p.event('visibilitychange');assert.deepEqual(p.images(),[]);assert.equal(p.timers.size,0);
});
