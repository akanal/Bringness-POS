import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
class El{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.hidden=false;this.textContent='';this.listeners={}}
 append(...els){this.children.push(...els)}
 replaceChildren(...els){this.children=els}
 removeAttribute(k){delete this[k]}
 querySelectorAll(tag){return this.children.flatMap(e=>[...(e.tagName===tag?[e]:[]),...e.querySelectorAll(tag)])}
}
const els=new Map(),get=id=>{if(!els.has(id))els.set(id,new El());return els.get(id)};
const doc={hidden:false,getElementById:get,createElement:t=>new El(t),querySelectorAll:t=>[...els.values()].flatMap(e=>e.querySelectorAll(t)),listeners:{},addEventListener(n,f){this.listeners[n]=f}};
let status='partial',remaining=2500;
const row=()=>({id:'sale1',state:'issued',title:'Geschenkgutschein',restaurant_name:'Bella',face_value_cents:5000,remaining_cents:remaining,has_logo:true,has_artwork:true,expiry:'2099-01-01',voucher_status:status});
const ctx={document:doc,window:{addEventListener(){}},AbortSignal,crypto:{randomUUID:()=> 'request'},fetch:async(_url,opts)=>({ok:true,json:async()=>opts.method==='GET'?{paymentMode:'test',offers:[],orders:[row()]}:{paymentMode:'test',...row(),sale_id:'sale1',remainingCents:remaining,history:[{amount_cents:2500,remaining_after:2500,created_at:'2026-12-13'}],...(status==='partial'?{code:'BGTEST1-fixture',qr:'data:image/png;base64,AAAA'}:{})}})};
vm.runInNewContext(await readFile(new URL('../../apps/web/public/bestellen/restaurant-gifts-preview.js',import.meta.url),'utf8'),ctx);
const wait=()=>new Promise(r=>setImmediate(r));await wait();
assert.match(get('balanceSummary').textContent,/25,00/);
assert.match(get('orders').querySelectorAll('img')[0].src,/asset=artwork&saleId=sale1/);assert.match(get('orders').querySelectorAll('img')[1].src,/asset=logo&saleId=sale1/);
get('orders').querySelectorAll('button')[0].onclick();await wait();
assert.equal(get('qrPanel').hidden,false);assert.match(get('qr').src,/data:image/);assert.equal(get('history').children.length,1);assert.match(get('detailLogo').children[0].src,/asset=logo&saleId=sale1/);assert.match(get('detailArtwork').children[0].src,/asset=artwork&saleId=sale1/);
doc.hidden=true;doc.listeners.visibilitychange();assert.equal(get('qrPanel').hidden,true);assert.equal(get('qr').src,undefined);assert.equal(get('content').hidden,true);assert.equal(get('detailLogo').children.length,0);assert.equal(get('detailArtwork').children.length,0);
status='redeemed';remaining=0;doc.hidden=false;doc.listeners.visibilitychange();await wait();
get('orders').querySelectorAll('button')[0].onclick();await wait();
assert.equal(get('voucher').hidden,false);assert.equal(get('qrPanel').hidden,true);assert.equal(get('qr').src,undefined);assert.equal(get('voucherState').textContent,'Vollständig eingelöst');
console.log('PASS: customer wallet simulated DOM, fresh balance, QR view, history, visibility clearing, redeemed voucher with no QR');
