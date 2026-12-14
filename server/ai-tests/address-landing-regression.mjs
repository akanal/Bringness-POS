import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
const root=new URL('../../',import.meta.url);
const html=fs.readFileSync(new URL('apps/web/public/bestellen/index.html',root),'utf8');
const script=fs.readFileSync(new URL('apps/web/public/bestellen/address-search.js',root),'utf8');
for(const [url,restored,expected] of [
 ['https://bringness.de/bestellen/','10551',''],
 ['https://bringness.de/bestellen/?postcode=10551','10551',''],
 ['https://bringness.de/bestellen/?postcode=10551&mode=delivery','10551','10551'],
 ['https://bringness.de/bestellen/?postcode=10551&category=save-taste','10551','10551']
]){
 const w=new JSDOM(html,{url,runScripts:'outside-only'}).window;
 try{
  const form=w.document.getElementById('search');form.elements.postcode.value=restored;
  w.eval(script);assert.equal(w.document.getElementById('addressSearch').value,expected);
  const input=w.document.getElementById('addressSearch');input.value='10115';input.dispatchEvent(new w.Event('input'));
  assert.equal(form.elements.postcode.value,'10115');
 }finally{w.close();}
}
console.log('Landing does not inherit a stale postcode; explicit results and typed postal codes are retained.');
