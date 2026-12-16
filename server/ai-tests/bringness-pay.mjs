import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const read=file=>readFile(new URL('../../apps/web/public/'+file,import.meta.url),'utf8');
const home=new JSDOM(await read('index.html'));
assert.equal(home.window.document.querySelectorAll('a[href="/bringness-pay.html"]').length,2);
assert.equal(home.window.document.querySelectorAll('#site-nav a').length,5);
const {window}=new JSDOM(await read('bringness-pay.html'));
const {document}=window;
const location={href:''};
vm.runInNewContext(await read('bringness-pay.js'),{window,document,location,encodeURIComponent});
const qty=document.querySelector('#units'),submit=document.querySelector('[type=submit]');
const options=document.querySelectorAll('[name=way]');
assert.equal(options.length,5);
for(const value of ['0','1.5','1000','']){
 qty.value=value;submit.click();assert.equal(location.href,'');
}
qty.value='7';
for(const opt of options){
 opt.click();submit.click();
 const mail=new URL(location.href);
 assert.equal(mail.protocol,'mailto:');assert.equal(mail.pathname,'info@bringness.de');
 assert.ok(mail.searchParams.get('body').includes('Einsatz: '+opt.value));
 assert.ok(mail.searchParams.get('body').includes('Anzahl: 7'));
 assert.ok(mail.searchParams.get('subject').includes(opt.value));
}
console.log('Bringness Pay: five optional inquiry paths, recipient, invalid quantities and navigation passed.');
