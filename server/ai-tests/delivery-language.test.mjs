import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const root=new URL('../../apps/web/public/bestellen/',import.meta.url);
const html=await readFile(new URL('index.html',root),'utf8');
const script=await readFile(new URL('language.js',root),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
test('twelve languages persist, switch back and use RTL without changing restaurant content',async()=>{
 const dom=new JSDOM(html,{url:'https://delivery.test/bestellen/',runScripts:'outside-only'});
 try {
  const {window:w}=dom;
  w.document.querySelector('#storefrontMenu').textContent='Lieferung';
  w.eval(script);
  const select=w.document.querySelector('#languageSelect');
  assert.equal(select.options.length,12);
  for(const code of ['en','tr','ar','pl','ru','uk','fr','es','it','fa','vi','de']) {
   select.value=code; select.dispatchEvent(new w.Event('change')); await tick();
   assert.equal(w.document.documentElement.lang,code);
   assert.equal(w.document.documentElement.dir,['ar','fa'].includes(code)?'rtl':'ltr');
   assert.equal(w.localStorage.getItem('bringness-delivery-language'),code);
   assert.equal(w.document.querySelector('#storefrontMenu').textContent,'Lieferung');
   const label=w.document.querySelector('#headerDelivery').textContent;
   assert.ok(label);assert.equal(label==='Lieferung',code==='de');
  }
  assert.ok(w.document.querySelector('#languageFlag.flag-de'));
  select.value='en';select.dispatchEvent(new w.Event('change'));await tick();
  assert.equal(w.document.querySelector('#headerDelivery').textContent,'Delivery');
  w.document.querySelector('#menuBasket').textContent='Warenkorb';await tick();
  assert.equal(w.document.querySelector('#menuBasket').textContent,'Basket');
 }finally{dom.window.close()}
});
test('stored preference loads and blocked storage keeps selector usable',()=>{
 for(const blocked of [false,true]) {
  const dom=new JSDOM(html,{url:'https://delivery.test/bestellen/',runScripts:'outside-only'});
  try {
   if(blocked)Object.defineProperty(dom.window,'localStorage',{get(){throw Error('blocked')}});
   else dom.window.localStorage.setItem('bringness-delivery-language','ar');
   dom.window.eval(script);
   assert.equal(dom.window.document.documentElement.lang,blocked?'de':'ar');
   assert.equal(dom.window.document.querySelector('#orderingLanguage').hidden,false);
  }finally{dom.window.close()}
 }
});
