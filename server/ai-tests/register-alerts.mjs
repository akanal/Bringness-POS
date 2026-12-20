import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=p=>readFileSync(new URL('../../apps/web/public/'+p,import.meta.url),'utf8');
const w=new JSDOM(read('pos/index.html'),{url:'https://example.test/pos/',runScripts:'outside-only',pretendToBeVisual:true}).window;
const doc=w.document,el=id=>doc.getElementById(id);
const flush=()=>new Promise(resolve=>setImmediate(resolve));
try{
 w.fetch=async()=>({ok:true,json:async()=>({languages:{de:'Deutsch',en:'English',tr:'Türkçe'},dictionary:{Kasse:{de:'Kasse',en:'Register'}},version:9999999999})});
 w.eval(read('shared-language-snapshot.js'));
 w.eval(read('shared-language.js'));
 w.eval(read('pos/language.js'));
 await flush();
 const selector=el('pos-language');
 assert.equal(selector.options.length,12);
 el('categories').innerHTML='<button>Alle</button><button>Bar</button>';
 el('products').innerHTML='<button class="product"><b>Karte</b></button>';
 for(const option of selector.options){
   selector.value=option.value;selector.dispatchEvent(new w.Event('change'));
   el('cart').innerHTML='<p class="muted">Noch keine Artikel.</p>';
   await flush();
   if(option.value!=='de'){
     assert.notEqual(el('pay').textContent,'Zahlung abschließen');
     assert.notEqual(el('cart').textContent,'Noch keine Artikel.');
     assert.notEqual(el('paymentMethod').options[0].textContent,'Bar');
   }
   assert.equal(el('paymentMethod').value,'cash');
   assert.equal(el('categories').lastChild.textContent,'Bar');
   assert.equal(el('products').textContent,'Karte');
 }
 selector.value='de';selector.dispatchEvent(new w.Event('change'));
 assert.equal(el('pay').textContent,'Zahlung abschließen');
 const polls=[];let beeps=0,pending=['old'];
 w.setInterval=fn=>polls.push(fn);
 w.AudioContext=class{state='running';currentTime=1;createGain(){return {connect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}}}createOscillator(){return {frequency:{},connect(){},start(){beeps++},stop(){}}}};
 w.api=async()=>({pending});
 doc.body.dataset.posView='kasse';
 w.localStorage.setItem('bringness-pos-token','fixture');
 el('restaurant').innerHTML='<option value="one">A</option><option value="two">B</option>';
 w.eval(read('pos/delivery-orders.js'));
 doc.dispatchEvent(new w.Event('pointerdown'));
 const tick=async()=>{polls[0]();await flush()};
 await tick();assert.equal(beeps,0);
 pending=['old','new'];await tick();await tick();assert.equal(beeps,1);assert.equal(el('deliveryNewDot').hidden,false);
 pending=['new','later'];await tick();assert.equal(beeps,2);
 el('restaurant').value='two';pending=['other'];await tick();assert.equal(beeps,2);
 w.bnRegisterOrderCount(1,'two');w.bnRegisterOrderCount(2,'two');w.bnRegisterOrderCount(2,'two');
 assert.equal(beeps,3);
 console.log('12 register locales, product isolation, new arrivals, repeated polls and venue switch passed');
}finally{w.close()}
