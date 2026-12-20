import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../apps/web/public/pos/'+p,import.meta.url),'utf8');

function fixture(){
 const events=new Map(),storage=new Map(),els=new Map(),records=[],calls=[];
 const element=()=>({value:'',textContent:'',hidden:false,isConnected:true,setAttribute(){},addEventListener(){},append(){},remove(){this.isConnected=false;},insertBefore(){},focus(){},select(){},closest(){return null;}});
 const restaurant=element();restaurant.value='fixture-restaurant';els.set('restaurant',restaurant);
 for(const id of ['pay','saleMsg','paymentMethod','auth'])els.set(id,element());
 const document={readyState:'complete',body:element(),getElementById:id=>els.get(id)||null,createElement:element};
 els.get('auth').parentNode=element();
 const w={document,navigator:{onLine:true},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},location:{href:'https://pos.test/pos/'},setTimeout,clearTimeout,AbortController,URL,console,
  addEventListener:(name,fn)=>events.set(name,fn),fetch:async(url,opt)=>{calls.push({url,opt});return {ok:false,status:409,json:async()=>({error:'Synthetische Ablehnung'})};}};
 w.window=w;w.bnPosDiagnosticDelivery={enqueue:r=>records.push(r)};
 vm.createContext(w);vm.runInContext(read('diagnostics.js'),w);
 // Evaluate actual shared transport without initializing the unrelated POS UI.
 const app=read('app.js'),end=app.indexOf('function authMode(');assert(end>0);vm.runInContext(app.slice(0,end),w);
 return {w,events,storage,records,calls,els};
}
test('read-only POST diagnostics retain status and fixed operation but not input',async()=>{
 const {w,records,calls}=fixture();
 for(const path of ['/orders/checkout/status','/address-check']){
  await assert.rejects(w.api(path+'?id=private-secret',{method:'POST',body:'private-body'}),e=>e.diagnosticCode==='POS-LOAD-REQUEST'&&e.status===409);
  const rec=records.at(-1);assert.equal(rec.operation,path);assert.equal(rec.httpStatus,409);assert.doesNotMatch(JSON.stringify(rec),/private-secret|private-body/);
 }
 assert.equal(calls.length,2);
});
test('actual writes remain SAVE and private dynamic paths remain excluded',async()=>{
 const {w,records}=fixture();
 await assert.rejects(w.api('/orders/checkout',{method:'POST'}),e=>e.diagnosticCode==='POS-SAVE-REQUEST');
 assert.equal(records.at(-1).operation,'/orders/checkout');assert.equal(records.at(-1).httpStatus,409);
 await assert.rejects(w.api('/products/private-id',{method:'PUT'}),e=>e.diagnosticCode==='POS-SAVE-REQUEST');
 assert.equal(records.at(-1).operation,undefined);assert.equal(records.at(-1).httpStatus,409);
});
test('automatic reconnect only queries the original pending checkout and preserves it on rejection',async()=>{
 const {w,events,storage,records,calls,els}=fixture();
 const key='bringness.checkout.pending.v1:fixture-restaurant';
 const pending=JSON.stringify({body:{restaurantId:'fixture-restaurant',requestKey:'synthetic-key',items:[{productId:'synthetic-product',qty:1}],payments:[{method:'cash',amountCents:100}]},given:100});
 storage.set(key,pending);
 vm.runInContext(read('payment-flow.js'),w);
 assert.equal(calls.length,0);
 events.get('bringness:pos-restored')();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/v1/orders/checkout/status');assert.equal(calls[0].opt.method,'POST');
 assert.equal(calls[0].opt.body,JSON.stringify(JSON.parse(pending).body));assert.equal(storage.get(key),pending);
 assert.equal(records.at(-1).code,'POS-LOAD-REQUEST');assert.match(els.get('saleMsg').textContent,/Zahlungsstatus ungeklärt/);
});
test('transport failures on reads do not imply failed writes, actual writes retain warning',async()=>{
 const {w}=fixture();w.fetch=async()=>{throw Error('offline');};
 await assert.rejects(w.api('/address-check',{method:'POST'}),e=>e.diagnosticCode==='POS-LOAD-NETWORK'&&!e.message.includes('Speicherstatus ist unklar'));
 await assert.rejects(w.api('/orders/checkout',{method:'POST'}),e=>e.diagnosticCode==='POS-SAVE-NETWORK'&&e.message.includes('Speicherstatus ist unklar'));
});
