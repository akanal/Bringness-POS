import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
const root=new URL('../../',import.meta.url),read=path=>fs.readFileSync(new URL(path,root),'utf8');
const source=read('apps/web/public/pos/app.js').split('\n').find(line=>line.startsWith('async function renderLicensing(){'));
const w=new JSDOM('<div id="moduleBody"></div>',{url:'https://bringness.de/pos/',runScripts:'outside-only'}).window;
try{
 const end='2099-01-01T00:00:00Z';
 w.$=id=>w.document.getElementById(id);w.applyBusinessMode=()=>{};w.esc=x=>String(x);w.money=x=>x.toFixed(2)+' €';
 const plan={code:'pos_base_monthly',amount:34.99,active:true};
 w.api=async path=>({'/licensing':{plans:[]},'/billing/status':{features:{pos_base:true},featureRows:[{feature_code:'pos_base',status:'active',payment_status:'trial',ends_at:end}],plans:[plan]},'/billing/invoices':{invoices:[]},'/billing/profile':{profile:{}},'/license/status':{},'/billing/owner-email':{email:'test@example.test',verified:false}}[path]);
 w.eval(source);await w.renderLicensing();
 const card=w.document.querySelector('[data-license-plan="pos_base_monthly"]');assert(card.textContent.includes('90 Tage kostenlos'));assert(card.textContent.includes('0.00 €'));assert(card.textContent.includes('Kostenlos bis'));assert(!card.querySelector('[data-cancel-plan]'));assert(!card.querySelector('[data-buy-plan]'));
}finally{w.close();}
console.log('Free trial licence display uses zero price, end date and no paid subscription cancellation.');
