import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {PGlite} from '@electric-sql/pglite';
import {handleSaveTaste,migrateSaveTaste} from '../save-taste.js';

const db = new PGlite();
const [shop,tenant,otherTenant] = Array.from({length:3},randomUUID);
await db.exec('CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text)');
await db.query("INSERT INTO restaurants VALUES ($1,$2,'Bäckerei')",[shop,tenant]);
await migrateSaveTaste({query:sql=>db.exec(sql)});
await migrateSaveTaste({query:sql=>db.exec(sql)});

async function call(path,body,company = tenant) {
  const request = Readable.from(body ? [JSON.stringify(body)] : []);
  request.headers = {'content-type':'application/json'};
  request.method = body ? 'POST' : 'GET';
  let response;
  await handleSaveTaste(request,{},new URL(path,'http://test'),db,{
    owner:async()=>({company_id:company}),
    json:(res,status,data)=>{response={status,...data};return true;}
  });
  return response;
}
const admin = '/api/v1/pos/save-taste?restaurantId='+shop;
const publicPath = '/api/v1/save-taste';
const list = publicPath+'?postcode=10551';
const offer = {
  action:'publish',title:'Überraschungstüte',details:'Backwaren',address:'Teststraße 1, Berlin',postcode:'10551',
  priceCents:399,quantity:1,start:new Date(Date.now()+3600000).toISOString(),end:new Date(Date.now()+7200000).toISOString()
};
assert.equal((await call(admin,offer,otherTenant)).status,404);
assert.equal((await call(admin,{...offer,end:offer.start})).status,400);
assert.equal((await call(admin,offer)).status,201);
assert.equal((await call(publicPath+'?postcode=20095')).offers.length,0);
assert.equal((await call(publicPath+'?postcode=10553')).offers.length,1);
const [published] = (await call(list)).offers;
assert.equal(published.distanceKm,0);
assert.equal(published.price_cents,399);
const request = {offerId:published.id,requestId:randomUUID()};
const requests = [request,{...request,requestId:randomUUID()}];
const results = await Promise.all(requests.map(body=>call(publicPath,body)));
const winner = results.findIndex(result=>result.status===200);
assert.deepEqual(results.map(result=>result.status).sort(),[200,409]);
const winningRequest = requests[winner];
const {code} = results[winner].reservation;
assert.equal((await call(publicPath,winningRequest)).reservation.code,code);
assert.equal((await call(list)).offers.length,0);
assert.equal((await call(admin,{action:'collect',code},otherTenant)).status,404);
assert.equal((await call(admin,{action:'collect',code})).status,200);
assert.deepEqual((await call(admin)).offers[0].reservations,[{code,collected:true}]);
await call(admin,offer);
const [paused] = (await call(list)).offers;
assert.equal((await call(admin,{action:'pause',offerId:paused.id})).status,200);
assert.equal((await call(list)).offers.length,0);
await call(admin,offer);
await db.query("UPDATE save_taste_offers SET pickup_start=now()-interval '2 hours',pickup_end=now()-interval '1 hour'");
assert.equal((await call(list)).offers.length,0);
await call(admin,offer);
const asset = path => readFileSync(new URL('../../apps/web/public/bestellen/'+path,import.meta.url),'utf8');
const fetchOffers = async (path,options) => {
  const result = await call(path,options?.body && JSON.parse(options.body));
  return {ok:result.status<400,status:result.status,json:async()=>JSON.parse(JSON.stringify(result))};
};
const settle = async predicate => {
  for (let attempt=0;attempt<50 && !predicate();attempt++) await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(predicate());
};
const overview = new JSDOM(asset('index.html'),{
  url:'https://bringness.de/bestellen/?postcode=10551&mode=delivery&category=save-taste',
  runScripts:'outside-only'
}).window;
overview.fetch = fetchOffers;
overview.eval(asset('preview.js'));
overview.eval(asset('language.js'));
await settle(()=>overview.document.querySelector('#restaurants .restaurant-shop-link'));
const listing = overview.document;
const detail = listing.querySelector('#restaurants .restaurant-shop-link').href;
assert.equal(listing.querySelector('[data-save-taste]').getAttribute('aria-current'),'page');
assert.equal(listing.querySelector('#headerDelivery').hidden,true);
assert.equal(listing.querySelector('#discoveryTitle').textContent,'Save & Taste');
assert.equal(listing.querySelector('#restaurantControls').hidden,false);
assert.equal(listing.querySelector('#restaurantEmptyActions'),null);
assert.ok(listing.querySelector('#orderingMenu #saveTasteSource'));
assert.match(listing.querySelector('#discoveryImage').src,/save-taste-cutout\.webp$/);
const card = listing.querySelector('#restaurants article');
assert.match(card.textContent,/Bäckerei/);
const query = listing.querySelector('#restaurantQuery');
query.value = 'unmatched';
query.dispatchEvent(new overview.Event('input'));
assert.equal(card.hidden,true);
query.value = '';
query.dispatchEvent(new overview.Event('input'));
card.querySelector('.restaurant-favorite').click();
listing.querySelector('#showFavorites').click();
assert.equal(card.hidden,false);
overview.close();

const {window} = new JSDOM(asset('save-taste.html'),{url:detail,runScripts:'outside-only'});
window.fetch = fetchOffers;
window.HTMLElement.prototype.scrollIntoView = () => {};
window.eval(asset('save-taste.js'));
const document = window.document;
await settle(()=>document.querySelector('#offers button'));
assert.match(document.querySelector('#offers').textContent,/Überraschungstüte/);
assert.equal(document.querySelector('h1').textContent,'Bäckerei');
assert.match(document.querySelector('#offers dl').textContent,/Abholadresse.*Abholzeit/);
assert.match(document.querySelector('#shops').href,/category=save-taste/);
assert.equal(document.querySelector('input[name=postcode]'),null);
document.querySelector('#offers button').click();
await settle(()=>!document.querySelector('#confirmation').hidden);
assert.match(document.querySelector('#confirmation').textContent,/Abholcode [0-9A-F]{12}/);
assert.match(document.querySelector('#confirmation').textContent,/Reservierungsnummer ST-[0-9A-F]{12}/);
assert.equal(document.getElementById('pickup-shop').hidden,true);
assert.match(document.querySelector('#confirmation img').src,/^data:image\/png;base64,/);
assert.equal(document.querySelectorAll('#offers article').length,0);
document.querySelector('#language').click();
assert.equal(document.querySelector('#pickup').textContent,'Pickup only');
assert.match(document.querySelector('#confirmation').textContent,/Pickup code/);
const pickupCode = document.querySelector('#confirmation strong').textContent.split(' ').pop();
window.close();

const pos = new JSDOM(`<select id="restaurant"><option value="${shop}">Shop</option></select>
  <div id="settings"><div class="modulecard"><button data-pos-delivery-catalog></button></div></div>`,
  {url:'https://bringness.de/pos/',runScripts:'outside-only'}).window;
pos.localStorage.setItem('bringness-pos-token','test');
pos.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
pos.fetch = fetchOffers;
pos.eval(readFileSync(new URL('../../apps/web/public/pos/save-taste.js',import.meta.url),'utf8'));
pos.bnRenderSaveTaste(pos.document.getElementById('settings'));
pos.document.querySelector('[data-pos-save-taste] button').click();
const scan = pos.document.querySelector('[data-pickup-scan]');
scan.elements.code.value = pickupCode;
scan.requestSubmit();
await settle(()=>scan.elements.code.value === '');
assert.match(scan.querySelector('[data-scan-status]').textContent,/Abholung bestätigt/);
assert.ok((await call(admin)).offers.some(entry=>entry.reservations.some(r=>r.code === pickupCode && r.collected)));
pos.close();
await db.close();
console.log('Save & Taste: nearby shops, pickup windows, stock, retry, tenant isolation and collection passed.');
