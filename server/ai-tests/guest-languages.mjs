import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read=file=>readFileSync(new URL('../../apps/web/public/tisch/'+file,import.meta.url),'utf8');
const scripts=['language','app','push','collection','guest-enhancements'].map(name=>read(name+'.js'));
const orderId='ade513d7-8799-4207-8673-ddbe3b119cf7';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const labels={de:'Bestellnummer',en:'Order number',tr:'Sipariş numarası',ar:'رقم الطلب',pl:'Numer zamówienia',ru:'Номер заказа',uk:'Номер замовлення',fr:'Numéro de commande',es:'Número de pedido',it:'Numero ordine',fa:'شماره سفارش',vi:'Mã đơn hàng',el:'Αριθμός παραγγελίας',nl:'Bestelnummer'};
async function page(url,lang) {
  const w=new JSDOM(read('index.html'),{url,runScripts:'outside-only',pretendToBeVisual:true}).window;
  w.localStorage.setItem('bringness-menu-language',lang);
  w.fetch=async (path,options)=>{
    let body={};
    if(path.includes('/menu?'))body={restaurant:'Bringness',table:'1',products:[{id:'p',name:'Cheeseburger Menü',allergens:[{name:'Milch'}],additives:[{name:'mit Farbstoff'}],price_cents:299,deposit_cents:25}]};
    if(path.endsWith('/order-v2'))body={orderId,number:'075'};
    if(path.includes('/collection?'))body={orderId,mode:'pickup',number:'075',depositCents:0};
    if(path.includes('/collection-push?'))body={publicKey:'test'};
    return new Response(JSON.stringify(body));
  };
  for(const script of scripts)w.eval(script);
  await flush();await flush();
  return w;
}
for(const [lang,label] of Object.entries(labels)){
  const w=await page('https://example.test/tisch/?code='+'a'.repeat(48),'de');
  try{
    const get=id=>w.document.getElementById(id);
    w.document.querySelector('[data-add]').click();
    w.document.querySelector('textarea').value='Test';
    w.document.querySelector('textarea').dispatchEvent(new w.Event('input'));
    get('language').value=lang;
    get('language').dispatchEvent(new w.Event('change'));
    await flush();
    assert.equal(w.document.documentElement.lang,lang);
    assert.equal(w.document.querySelector('textarea').value,'Test');
    if(lang!=='de')assert.doesNotMatch(get('guestCheckoutContents').textContent,/Pfand|Deine Bestellung|Extrawunsch|Verbindlich bestellen|Beleg/);
    if(lang==='en'){
      assert.match(get('guestCheckoutContents').textContent,/Your order/);
      assert.match(get('menu').textContent,/Cheeseburger Meal.*Milk.*with colouring/);
    }
    await get('send').onclick();await flush();await flush();
    assert.equal(get('guestNumber').textContent,'075');
    assert.equal(get('guestNumber').closest('[hidden]'),null);
    assert.equal(get('guestNumberCard').firstChild.textContent,label);
    assert.equal(get('guestPushEnable').disabled,false);
    assert.equal(get('guestPushEnable').closest('[hidden]'),null);
    assert.equal(get('send').disabled,true);
    if(lang==='en'){
      assert.equal(get('heading').textContent,'Order received');
      assert.equal(get('guestPushEnable').textContent,'Notify me when ready');
      const restored=await page(w.location.href,lang);
      try{assert.equal(restored.document.getElementById('guestNumber').textContent,'075')}finally{restored.close()}
    }
  }finally{w.close()}
}
console.log('Guest menu, basket, notes, confirmation, consent and restore passed.');
