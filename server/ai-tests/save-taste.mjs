import QRCode from 'qrcode';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {PGlite} from '@electric-sql/pglite';
import {handleSaveTaste,migrateSaveTaste} from '../save-taste.js';
import {createSaveTasteTestPayments} from '../save-taste-test-payments.js';

process.env.BRINGNESS_PREVIEW_MODE = 'isolated';
const db = new PGlite();
const [shop,tenant,otherTenant] = Array.from({length:3},randomUUID);
await db.exec('CREATE TABLE restaurants(id uuid PRIMARY KEY,company_id uuid,name text)');
await db.query("INSERT INTO restaurants VALUES ($1,$2,'Bäckerei')",[shop,tenant]);
await migrateSaveTaste({query:sql=>db.exec(sql)});
await migrateSaveTaste({query:sql=>db.exec(sql)});

async function call(path,body,company = tenant,payments) {
  const request = Readable.from(body ? [JSON.stringify(body)] : []);
  request.headers = {'content-type':'application/json'};
  request.method = body ? 'POST' : 'GET';
  let response;
  await handleSaveTaste(request,{},new URL(path,'http://test'),db,{
    owner:async()=>({company_id:company}),payments,
    json:(res,status,data)=>{response={status,...data};return true;}
  });
  return response;
}
const admin = '/api/v1/pos/save-taste?restaurantId='+shop;
const publicPath = '/api/v1/save-taste';
const list = publicPath+'?postcode=10551';
const tomorrow = new Date(Date.now()+86400000).toISOString().slice(0,10);
const offer = {
  action:'publish',title:'Überraschungstüte',details:'Backwaren',address:'Teststraße 1, Berlin',postcode:'10551',
  priceCents:390,retailValueCents:1190,quantity:1,salesEnd:tomorrow+'T15:00:00Z',
  start:tomorrow+'T16:00:00Z',end:tomorrow+'T18:00:00Z'
};
assert.equal((await call(admin,offer,otherTenant)).status,404);
assert.equal((await call(admin,{...offer,end:offer.start})).status,400);
assert.equal((await call(admin,offer)).status,201);
assert.equal((await call(publicPath+'?postcode=20095')).offers.length,0);
assert.equal((await call(publicPath+'?postcode=10553')).offers.length,1);
const [published] = (await call(list)).offers;
assert.equal(published.distanceKm,0);
assert.equal(published.price_cents,390);
assert.equal(published.retail_value_cents,1190);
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
assert.equal((await call(admin,{action:'collect',code})).status,409);
await db.query("UPDATE save_taste_offers SET pickup_start=now()-interval '1 minute',pickup_end=now()+interval '1 hour' WHERE id=$1",[published.id]);
assert.equal((await call(admin,{action:'collect',code})).status,200);
assert.equal((await call(admin,{action:'collect',code})).status,200);
assert.deepEqual((await call(admin)).offers[0].reservations,[{code,collected:true}]);
await call(admin,offer);
const [paused] = (await call(list)).offers;
assert.equal((await call(admin,{action:'pause',offerId:paused.id})).status,200);
assert.equal((await call(list)).offers.length,0);
await call(admin,offer);
await db.query("UPDATE save_taste_offers SET sales_end=now()-interval '1 minute',pickup_start=now()-interval '2 hours',pickup_end=now()-interval '1 hour'");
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
assert.match(document.querySelector('#offers').textContent,/Du sparst 8,00\s*€/);
assert.doesNotMatch(document.querySelector('#offers').textContent,/%/);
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

await db.query("UPDATE save_taste_offers SET pickup_start=now()-interval '1 minute',pickup_end=now()+interval '1 hour' WHERE id=(SELECT offer_id FROM save_taste_reservations WHERE code=$1)",[pickupCode]);
const pos = new JSDOM(`<select id="restaurant"><option value="${shop}">Shop</option></select>
  <div id="settings"><div class="modulecard"><button data-pos-delivery-catalog></button></div></div>`,
  {url:'https://bringness.de/pos/',runScripts:'outside-only'}).window;
pos.localStorage.setItem('bringness-pos-token','test');
pos.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
const qr = QRCode.create(pickupCode);
const pixelScale = 6;
const frameSize = (qr.modules.size + 8) * pixelScale;
const pixels = new Uint8ClampedArray(frameSize * frameSize * 4).fill(255);
for (let y = 0; y < frameSize; y++) {
  for (let x = 0; x < frameSize; x++) {
    const row = Math.floor(y / pixelScale) - 4;
    const column = Math.floor(x / pixelScale) - 4;
    if (row >= 0 && column >= 0 && row < qr.modules.size && column < qr.modules.size && qr.modules.get(row,column)) {
      const offset = (y * frameSize + x) * 4;
      pixels.fill(0,offset,offset + 3);
    }
  }
}
let cameraStops = 0;
Object.defineProperty(pos.navigator,'mediaDevices',{value:{
  getUserMedia: async () => ({getTracks:() => [{stop:() => cameraStops++}]})
}});
pos.HTMLCanvasElement.prototype.getContext = () => ({drawImage(){},getImageData:() => ({data:pixels})});
pos.HTMLMediaElement.prototype.play = async () => {};
const appendToHead = pos.document.head.append.bind(pos.document.head);
pos.document.head.append = script => {
  appendToHead(script);
  pos.eval(readFileSync(new URL('../../apps/web/public/pos/vendor/jsQR-1.4.0.js',import.meta.url),'utf8'));
  script.onload();
};
pos.fetch = fetchOffers;
pos.eval(readFileSync(new URL('../../apps/web/public/pos/save-taste.js',import.meta.url),'utf8'));
pos.bnRenderSaveTaste(pos.document.getElementById('settings'));
pos.document.querySelector('[data-pos-save-taste] button').click();
const priceForm = pos.document.querySelector('.pos-save-taste-dialog form');
const {retailValue,price} = priceForm.elements;
function selectAmount(field,value) {
  field.value = value;
  field.dispatchEvent(new pos.Event('change',{bubbles:true}));
}
selectAmount(retailValue,'1190');
assert.equal(price.value,'390');
assert.match(priceForm.querySelector('[data-fee-preview]').textContent,/3,80/);
selectAmount(price,'590');
assert.equal(retailValue.value,'1790');
assert.equal(retailValue.querySelector('option[value="890"]'),null);
selectAmount(retailValue,'5000');
assert.equal(price.value,'1650');
selectAmount(retailValue,'1190');
selectAmount(price,'1650');
assert.equal(retailValue.value,'5000');
selectAmount(price,'');
assert.equal(retailValue.value,'');
assert.equal(priceForm.checkValidity(),false);
const scan = pos.document.querySelector('[data-pickup-scan]');
const video = scan.querySelector('video');
Object.defineProperties(video,{
  readyState:{value:2},videoWidth:{value:frameSize},videoHeight:{value:frameSize}
});
await scan.querySelector('[data-pickup-camera]').onclick();
assert.equal(scan.elements.code.value,pickupCode);
assert.equal(cameraStops,1);
assert.ok(video.hidden);
assert.ok((await call(admin)).offers.some(entry=>entry.reservations.some(r=>r.code === pickupCode && !r.collected)));

scan.requestSubmit();
await settle(()=>scan.elements.code.value === '');
assert.match(scan.querySelector('[data-scan-status]').textContent,/Abholung bestätigt/);
assert.ok((await call(admin)).offers.some(entry=>entry.reservations.some(r=>r.code === pickupCode && r.collected)));
pos.close();

let authorized = false;
let captures = 0;
const connectionId = randomUUID();
const fakePayments = {
  async loadConnection(company) {
    assert.equal(company,tenant);
    return {status:'verified',mode:'test',connectionId};
  },
  async authorize(order) {
    assert.equal(order.priceCents,780);
    assert.equal(order.feeCents,20);
    assert.equal(order.connectionId,connectionId);
    return {paymentId:'tr_test',checkoutUrl:'https://checkout.mollie.com/test'};
  },
  async status() {
    return {status:authorized ? 'authorized' : 'open',authorizedUntil:authorized ? tomorrow+'T20:00:00Z' : null};
  },
  async capture(order,paymentId) {
    assert.equal(order.feeCents,20);
    assert.equal(paymentId,'tr_test');
    captures++;
  }
};
assert.equal((await call(admin,{...offer,title:'Große Tüte',retailValueCents:2380,priceCents:780})).status,201);
const testOffer = (await call(list)).offers.find(entry=>entry.title === 'Große Tüte');
const testRequest = {offerId:testOffer.id,requestId:randomUUID()};
const checkout = await call(publicPath,testRequest,tenant,fakePayments);
assert.equal(checkout.checkoutUrl,'https://checkout.mollie.com/test');
assert.equal(checkout.reservation,undefined);
assert.equal((await call(publicPath,{...testRequest,action:'status'},tenant,fakePayments)).status,202);
authorized = true;
const confirmed = await call(publicPath,{...testRequest,action:'status'},tenant,fakePayments);
assert.match(confirmed.reservation.pickupQr,/^data:image\/png;base64,/);
assert.equal(captures,0);
const scanRequest = {action:'collect',code:confirmed.reservation.code};
assert.equal((await call(admin,scanRequest,tenant,fakePayments)).status,409);
await db.query("UPDATE save_taste_offers SET pickup_start=now()-interval '1 minute',pickup_end=now()+interval '1 hour' WHERE id=$1",[testOffer.id]);
assert.equal((await call(admin,scanRequest,tenant,fakePayments)).testPayment,true);
assert.equal((await call(admin,scanRequest,tenant,fakePayments)).testPayment,true);
assert.equal(captures,1);
assert.equal((await call(admin,{...offer,title:'Livebereit',retailValueCents:2380,priceCents:780})).status,201);
const liveOffer = (await call(list)).offers.find(entry=>entry.title === 'Livebereit');
assert.ok(liveOffer);
const liveRequest = {offerId:liveOffer.id,requestId:randomUUID()};
const livePayments = {...fakePayments,modeForRestaurant:()=> 'live',async authorize(order) {
  assert.equal(order.mode,'live');
  return {paymentId:'tr_live',checkoutUrl:'https://checkout.mollie.com/live'};
}};
assert.equal((await call(publicPath,liveRequest,tenant,livePayments)).status,409);
assert.equal((await call(publicPath,{...liveRequest,paymentMode:'live'},tenant,livePayments)).status,200);
assert.equal((await call(publicPath,{...liveRequest,action:'status'},tenant,fakePayments)).reservation.paymentMode,'live');

const calls = [];
let providerMode = 'live';
let cardAvailable = true;
let paid = false;
const validUntil = new Date(Date.now()+3600000).toISOString();
const adapter = createSaveTasteTestPayments({
  publicOrigin:'https://bringness.de',liveRestaurantId:shop,
  loadConnection:async()=>({kind:'mollie-oauth',mode:'test',status:'verified',connectionId,
    sellerCompanyId:tenant,profileId:'pfl_fixture',merchantId:'org_fixture'}),
  withAccessToken:async(_seller,_id,operation)=>operation('fixture'),
  async fetcher(url,options) {
    const target = new URL(url);
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({path:target.pathname,body,testmode:target.searchParams.get('testmode')});
    if (target.pathname === '/v2/organizations/me') return Response.json({id:'org_fixture'});
    if (target.pathname === '/v2/methods') return Response.json({_embedded:{methods:cardAvailable ? [{id:'creditcard'}] : []}});
    if (target.pathname.endsWith('/captures')) {
      paid = true;
      return Response.json({});
    }
    const amount = {currency:'EUR',value:'7.80'};
    return Response.json({id:'tr_fixture',resource:'payment',mode:providerMode,profileId:'pfl_fixture',method:'creditcard',
      status:paid ? 'paid' : 'authorized',captureBefore:validUntil,amount,amountCaptured:paid ? amount : undefined,
      metadata:{saveTasteReservationId:liveRequest.requestId},applicationFee:{amount:{currency:'EUR',value:'0.20'}},
      _links:{checkout:{href:'https://checkout.mollie.com/fixture'}}});
  }
});
const liveOrder = {id:liveRequest.requestId,offerId:liveOffer.id,restaurantId:shop,sellerCompanyId:tenant,connectionId,
  postcode:'10551',mode:'live',priceCents:780,feeCents:20,pickupEnd:validUntil};
cardAvailable = false;
await assert.rejects(adapter.authorize(liveOrder),/LIVE_CARD_UNAVAILABLE/);
assert.equal(calls.some(call=>call.body),false);
cardAvailable = true;
await adapter.authorize(liveOrder);
assert.equal(calls.find(call=>call.path === '/v2/payments').body.testmode,false);
assert.equal(calls.find(call=>call.path === '/v2/payments').body.captureMode,'manual');
providerMode = 'test';
await assert.rejects(adapter.capture(liveOrder,'tr_fixture'),/PAYMENT_MISMATCH/);
providerMode = 'live';
assert.deepEqual(await adapter.capture(liveOrder,'tr_fixture'),{paymentId:'tr_fixture',priceCents:780,bringnessCents:20,merchantCents:760});
await adapter.capture(liveOrder,'tr_fixture');
assert.equal(calls.filter(call=>call.path.endsWith('/captures')).length,1);
assert.equal(calls.find(call=>call.path.endsWith('/captures')).body.testmode,false);
await db.close();
console.log('Save & Taste: nearby shops, pickup windows, stock, retry, tenant isolation and collection passed.');
