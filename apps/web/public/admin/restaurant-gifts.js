(()=>{
const $=id=>document.getElementById(id),token=localStorage.getItem('bringness-pos-token'),base='/api/v1/restaurant-gifts/admin';
let busy=false;
const valid=()=>token&&token===localStorage.getItem('bringness-pos-token');
function clear(){ $('adminGiftWorkspace').hidden=true;$('giftRestaurants').replaceChildren();}
function el(tag,text){const e=document.createElement(tag);e.textContent=text;return e}
async function run(q=''){if(busy||!valid())return;busy=true;$('status').textContent='Betriebe werden geladen …';
try{const r=await fetch(base+'?q='+encodeURIComponent(q),{headers:{authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(20000)});const d=await r.json();
if(!valid()||!r.ok||d.paymentMode!=='test'||!Array.isArray(d.restaurants))throw Error(d.error||'Nicht verfügbar.');
$('giftRestaurants').replaceChildren();for(const row of d.restaurants){if(!/^[0-9a-f-]{36}$/i.test(row.id))continue;const li=el('li','');li.append(el('strong',row.name),el('p',row.help_count+' offene Hilfsanfragen · '+row.draft_count+' Entwürfe'),el('small','Standort: '+row.id.slice(0,8)));const a=el('a','Geschenkkarten verwalten');a.href='/pos/restaurant-gifts.html?restaurantId='+encodeURIComponent(row.id)+'&from=admin';li.append(a);$('giftRestaurants').append(li)}
$('adminGiftWorkspace').hidden=false;$('status').textContent=d.more?'Die ersten 100 Betriebe. Suche bei Bedarf eingrenzen.':d.restaurants.length+' Betriebe gefunden.';
}catch(e){clear();$('status').textContent=e.message}finally{busy=false}}
$('search').addEventListener('submit',e=>{e.preventDefault();void run($('search').elements.query.value)});
window.addEventListener('storage',()=>{if(!valid()){clear();$('status').textContent='Anmeldung geändert. Seite neu öffnen.'}});
if(valid())void run();else $('status').textContent='Bitte zuerst in der Verwaltung anmelden.';
})();
