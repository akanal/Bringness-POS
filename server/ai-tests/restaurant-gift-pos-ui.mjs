import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const id='12345678-abcd-1234-abcd-123456789abc',rid=randomUUID();
class Element{
 constructor(tag='DIV'){this.tagName=tag;this.elements=[];this.children=[];this.value='';this.hidden=false;this.disabled=false;this.listeners={};}
 addEventListener(name,fn){this.listeners[name]=fn}
 replaceChildren(...children){this.children=children;this.value=''}
 append(...children){this.children.push(...children)}
 add(o){this.children.push(o)}
 querySelectorAll(){return []}
 reportValidity(){return true}
 removeAttribute(){}
 reset(){if(this.elements.mode)this.elements.mode.value='order';for(const el of this.elements)if(el!==this.elements.mode)el.value=''}
}
const els=new Map(),get=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id)};
function form(id,names){const el=get(id);for(const n of names){const field=new Element('INPUT');el.elements.push(field);el.elements[n]=field}return el}
form('draft',['title','message','amount','quantity']);
form('helpForm',['message']);
const f=form('giftRedeem',['code','amount']);
f.elements.mode=get('redeemMode');f.elements.mode.value='order';f.elements.orderId=get('redeemOrder');
for(const k of ['redeemMode','redeemOrder','orderRefresh','redeemSubmit'])f.elements.push(get(k));
let allocated=0,requests=0;
const env={document:{getElementById:get,createElement:()=>new Element()},window:{addEventListener(){}},localStorage:{getItem:()=> 'fixture'},location:{search:'?restaurantId='+rid},URLSearchParams,crypto:{randomUUID},Option:class{constructor(text,value){this.textContent=text;this.value=value}},AbortSignal,console,fetch:async(url,opts)=>{
 if(url.includes('/redeem')){
 if(opts.method==='POST'){const p=JSON.parse(opts.body);assert.equal(p.orderId,id);assert.equal(p.amountCents,1000);requests++;allocated+=1000;return {ok:true,json:async()=>({paymentMode:'test',accountingMode:'test-allocation',orderId:id,remainingCents:2000})}}
 return {ok:true,json:async()=>({paymentMode:'test',orders:[{id,total_cents:1500,allocated_cents:allocated,available_cents:1500-allocated}]})}
 }
 return {ok:true,json:async()=>({restaurant:{id:rid,name:'Testbetrieb'},mayApprove:true,offers:[],support:[]})}
}};
const script=await readFile(new URL('../../apps/web/public/pos/restaurant-gifts.js',import.meta.url),'utf8');
vm.runInNewContext(script,env);
const settle=()=>new Promise(r=>setImmediate(r));await settle();
assert.equal(get('redeemOrder').children.length,2);
assert.equal(get('redeemSubmit').disabled,true);
get('redeemOrder').value=id;get('redeemOrder').listeners.change();
assert.match(get('orderAvailable').textContent,/15,00/);
assert.equal(get('redeemSubmit').disabled,false);
f.elements.code.value='BGTEST1-test';f.elements.amount.value='10';
await f.listeners.submit({preventDefault(){}});
assert.equal(requests,1);assert.match(get('redeemStatus').textContent,/zugeordnet/);
assert.match(get('redeemOrder').children[1].textContent,/5,00/);
get('redeemMode').value='standalone';get('redeemMode').listeners.change();
assert.equal(get('orderPick').hidden,true);assert.equal(get('redeemSubmit').disabled,false);
console.log('PASS: POS view with simulated DOM, order selection, amount display, linked submit, balance refresh and standalone mode');
