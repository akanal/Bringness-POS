import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const script=await readFile(new URL('../../apps/web/public/pos/einvoice.js',import.meta.url),'utf8');
const dom=new JSDOM('<body data-pos-view="einstellungen"><select id="restaurant"><option value="business">A</option><option value="other">B</option></select><div id="moduleBody"></div></body>',{url:'https://bringness.de/pos/',runScripts:'outside-only'}),w=dom.window;
w.localStorage.setItem('bringness-pos-token','synthetic');let archived=false,downloads=0,postCount=0,pending;
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.remove();};w.HTMLAnchorElement.prototype.click=function(){};w.URL.createObjectURL=()=>{downloads++;return 'blob:synthetic';};w.URL.revokeObjectURL=()=>{};
w.fetch=async(path,options)=>{
 if(path.includes('/trade/invoices?'))return {ok:true,json:async()=>({invoices:[{id:'receipt',receipt_number:'HR-1'}]})};
 if(path.endsWith('/xml'))return {ok:true,headers:new Map([['content-type','application/xml']]),blob:async()=>new w.Blob(['synthetic xml'])};
 if(options.method==='POST'){postCount++;archived=true;return {ok:true,json:async()=>({receiptId:'receipt',number:'HR-1',archived:true})};}
 if(pending)return await new Promise(resolve=>{pending=()=>resolve({ok:true,json:async()=>({receiptId:'receipt',number:'HR-1',archived:true})});});
 return {ok:true,json:async()=>({receiptId:'receipt',number:'HR-1',archived,defaults:{sellerContact:'Seller',sellerPhone:'+4930123',sellerEmail:'seller@example.test',buyerEmail:'buyer@example.test'}})};
};
w.eval(script);await new Promise(r=>setTimeout(r,5));const card=w.document.getElementById('einvoiceSettings');assert.equal(card.dataset.settingsGroup,'finance');
const host=w.document.createElement('section');card.append(host);await w.bnMountEInvoice(host,'receipt','HR-1');const form=host.querySelector('form');assert(form);assert.equal(form.querySelector('[name=sellerEmail]').readOnly,true);assert.equal(form.querySelector('[name=buyerReference]').required,true);
form.querySelector('[name=buyerReference]').value='BUYER-1';form.querySelector('input[type=checkbox]').checked=true;form.reportValidity=()=>true;await form.onsubmit({preventDefault(){}});assert.equal(postCount,1);assert.equal(host.querySelector('form'),null);await host.querySelector('button').onclick();assert.equal(downloads,1);
pending=true;const stale=w.document.createElement('section');card.append(stale);const work=w.bnMountEInvoice(stale,'receipt','HR-1');await new Promise(r=>setTimeout(r,0));w.document.getElementById('restaurant').value='other';pending();await work;assert.equal(stale.querySelector('button'),null);
w.close();console.log('E-invoice settings UI passed: finance entry, explicit buyer reference/country, immutable source defaults, creation/download and changed-business refusal.');
