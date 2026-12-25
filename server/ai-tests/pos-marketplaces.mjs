import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

const root = new URL('../../', import.meta.url);
const source = name => readFile(new URL('apps/web/public/pos/'+name, root), 'utf8');
const [groups, marketplaces, delivery, index, setup] = await Promise.all([
  source('settings-groups.js'), source('marketplaces.js'), source('delivery-catalog.js'), source('index.html'), source('marketplace-setup.js')
]);
const dom = new JSDOM('<body data-pos-view="einstellungen"><select id="restaurant"><option value="fixture">Betrieb</option></select><div id="moduleBody"></div></body>', {
  url:'https://pos.example/pos/', runScripts:'outside-only'
});
const {window:w} = dom;
const requests = [];
w.fetch = async (url, options) => {requests.push({url, options}); return {ok:true, json:async()=>({enabled:false})};};
w.eval(groups); w.eval(setup); w.eval(marketplaces); w.eval(delivery);
const area = w.document.getElementById('moduleBody');
w.bnRenderPosDeliveryCatalog(area); w.bnGroupPosSettings(area);
await new Promise(resolve=>setTimeout(resolve,0));
const group = area.querySelector('[data-settings-section="marketplaces"]');
assert.equal(group.querySelector('summary').textContent, 'Marktplätze');
assert.equal(group.open, false);
assert.equal(group.querySelector('[data-pos-delivery-catalog]').textContent, 'Bringness-Liefershop');
assert.equal(group.querySelectorAll('[data-pos-marketplace]').length, 6);
for (const name of ['amazon','otto']) {
  const card = group.querySelector('[data-pos-marketplace="'+name+'"]');
  assert.ok(card.querySelector('[data-setup-open]'));assert.ok(card.querySelector('[data-marketplace-setup]'));
  assert.match(card.textContent, /Status noch nicht geladen/);
  assert.equal(card.querySelector('[data-marketplace-publish]').disabled, true);
  assert.equal(card.querySelector('input').type, 'date', 'only a date; no passwords or bank data gathered');
  assert.match(card.querySelector('a').href, /^https:\/\//);
  assert.equal(card.querySelector('a').rel, 'noopener noreferrer');
  assert.ok(card.querySelector('#'+card.querySelector('[data-marketplace-publish]').getAttribute('aria-describedby')));
}
// Repeated rendering and grouping must not duplicate cards or recreate open groups.
group.open = true;
w.bnRenderPosDeliveryCatalog(area); w.bnRenderPosMarketplaces(area); w.bnGroupPosSettings(area);
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(group.open, true);
assert.equal(area.querySelectorAll('[data-pos-delivery-catalog]').length, 1);
assert.equal(area.querySelectorAll('[data-pos-marketplace]').length, 6);
assert.ok(requests.every(({url,options})=>url==='/api/v1/driver/availability'&&!options?.method));
// Existing delivery entry still uses the original dialog and requires a session.
const deliveryButton = group.querySelector('[data-pos-delivery-catalog]');
deliveryButton.click();
assert.equal(w.document.querySelector('dialog'), null);
w.localStorage.setItem('bringness-pos-token','fixture-session');
w.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
deliveryButton.click();
assert.match(w.document.querySelector('dialog').textContent, /Standort veröffentlichen/);
assert.ok(w.document.querySelector('dialog [name="deliveryRadius"]'));
assert.ok(w.document.querySelector('dialog [name="feeCents"]'));
assert.equal(requests.filter(({options})=>options?.method&&options.method!=='GET').length,0);
assert.ok(index.indexOf('/pos/marketplace-setup.js?')<index.indexOf('/pos/marketplaces.js?'));
assert.ok(index.indexOf('/pos/marketplaces.js?') < index.indexOf('/pos/delivery-catalog.js?'));
dom.window.close();
for (const suffix of ['?desktop=1','?edition=download']) {
  const blocked = new JSDOM('<body data-pos-view="einstellungen"><div id="moduleBody"></div></body>', {url:'https://pos.example/pos/'+suffix,runScripts:'outside-only'});
  blocked.window.eval(groups);
  blocked.window.eval(setup);
  blocked.window.eval(marketplaces);
  assert.equal(blocked.window.bnRenderPosMarketplaceSetup,undefined);
  blocked.window.bnGroupPosSettings(blocked.window.document.getElementById('moduleBody'));
  assert.equal(blocked.window.document.querySelector('[data-settings-section=marketplaces]'),null);
  assert.equal(blocked.window.document.querySelectorAll('.pos-settings-group').length,5);
  assert.equal(blocked.window.bnRenderPosMarketplaces, undefined);
  blocked.window.close();
}
console.log('Marktplatznavigation, unveränderte Liefershopmaske, gesperrte externe Aktionen und Desktopgrenzen geprüft.');
