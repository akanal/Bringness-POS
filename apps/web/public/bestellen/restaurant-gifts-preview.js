(()=>{
const $=id=>document.getElementById(id),url='/api/v1/restaurant-gifts-preview/customer';let busy=false,pending=null,epoch=0,openSale=null;
const euro=n=>(n/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10).split('-').reverse().join('.'):'–';
const labels={reserved:'Reserviert',active:'Einlösbar',partial:'Teilweise eingelöst',redeemed:'Vollständig eingelöst',blocked:'Gesperrt',expired:'Abgelaufen',cancelled:'Abgebrochen'};
const usable=s=>['active','partial'].includes(s);
function msg(s){$('message').textContent=s}
function clear(){openSale=null;$('voucher').hidden=true;$('qrPanel').hidden=true;$('qr').removeAttribute('src');for(const id of ['code','balance','expiry','issuer','voucherState','originalValue'])$(id).textContent='';$('history').replaceChildren();$('detailArtwork').replaceChildren();$('detailLogo').replaceChildren();}
function clearAll(){clear();$('content').hidden=true;$('orders').replaceChildren();$('offers').replaceChildren();$('balanceSummary').textContent=''}
async function call(body){const r=await fetch(url,{method:body?'POST':'GET',headers:{'content-type':'application/json'},cache:'no-store',signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Testvorgang fehlgeschlagen.'),{status:r.status});if(d.paymentMode!=='test')throw Error('Kein Testmodus.');return d}
function node(tag,value,cls){const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;return el}
function button(label,fn){const b=node('button',label);b.type='button';b.onclick=fn;return b}
function imageAsset(kind,record,sale){const image=document.createElement('img');image.alt=kind==='logo'?'Restaurantlogo':'Individuelles Geschenkkartenmotiv';image.className='gift-'+kind;image.loading='lazy';image.onerror=()=>{image.hidden=true};image.src=url+'?asset='+kind+'&'+(sale?'saleId':'offerId')+'='+encodeURIComponent(record.id||record.sale_id);return image}
function art(record,cents,sale){const a=node('div','','gift-art');if(record.has_artwork)a.append(imageAsset('artwork',record,sale));const branding=node('div','','gift-brand');branding.append(node('span','Bringness · Restaurant'));if(record.has_logo)branding.append(imageAsset('logo',record,sale));a.append(branding,node('strong',euro(cents)),node('small',record.restaurant_name));return a}
function render(d){
 if(!Array.isArray(d.offers)||!Array.isArray(d.orders))throw Error('Unvollständige Kontoübersicht.');
 $('content').hidden=false;$('offers').replaceChildren();$('orders').replaceChildren();
 const available=d.orders.filter(o=>usable(o.voucher_status)&&Number.isSafeInteger(o.remaining_cents)).reduce((s,o)=>s+o.remaining_cents,0);
 $('balanceSummary').textContent='Einlösbares Restguthaben in der angezeigten Übersicht: '+euro(available);
 for(const o of d.orders){const li=node('li','');li.append(art(o,Number.isInteger(o.remaining_cents)?o.remaining_cents:o.face_value_cents,true),node('h3',o.title),node('p',o.restaurant_name),node('span',labels[o.voucher_status]||'Nicht verfügbar','tag'+(usable(o.voucher_status)?'':' inactive')));
 if(o.expiry)li.append(node('p','Gültigkeit: '+date(o.expiry)));li.append(node('p','Ursprünglicher Wert: '+euro(o.face_value_cents)));
 if(o.state==='reserved')li.append(button('Testzahlung simulieren',()=>void run({action:'test-pay',saleId:o.id})));if(o.state==='issued')li.append(button(usable(o.voucher_status)?'Gutschein und QR anzeigen':'Gutscheindetails anzeigen',()=>void run({action:'voucher',saleId:o.id})));$('orders').append(li)}
 if(!d.orders.length)$('orders').append(node('li','Du hast noch keine Testgutscheine.'));
 for(const o of d.offers){const li=node('li','');li.append(art(o,o.face_value_cents,false),node('h3',o.title),node('p',o.restaurant_name),node('p',o.message||'Ein Geschenk für einen schönen Restaurantbesuch.'),node('p',o.available+' verfügbar'));
 if(o.available>0)li.append(button('Testgutschein reservieren',()=>{if(busy||pending)return;pending={action:'reserve',offerId:o.id,expectedRevision:o.revision,requestId:crypto.randomUUID()};void run(pending)}));$('offers').append(li)}
 if(!d.offers.length)$('offers').append(node('li','Momentan sind keine Testangebote verfügbar.'));
}
function detail(d){
 if(!Number.isSafeInteger(d.remainingCents)||!Array.isArray(d.history)||typeof d.sale_id!=='string')throw Error('Unvollständige Gutscheindetails.');
 if(d.has_artwork)$('detailArtwork').append(imageAsset('artwork',{id:d.sale_id},true));if(d.has_logo)$('detailLogo').append(imageAsset('logo',{id:d.sale_id},true));
 openSale=d.sale_id;$('issuer').textContent=d.restaurant_name;$('voucherTitle').textContent=d.title;$('voucherState').textContent=labels[d.voucher_status]||'Nicht verfügbar';$('balance').textContent=euro(d.remainingCents);$('expiry').textContent='Gültig bis '+date(d.expiry);$('originalValue').textContent='Ursprünglicher Wert: '+euro(d.face_value_cents);
 $('history').replaceChildren();for(const h of d.history)$('history').append(node('li',date(h.created_at)+' · '+euro(h.amount_cents)+' eingelöst · Rest '+euro(h.remaining_after)));if(!d.history.length)$('history').append(node('li','Noch keine Einlösungen.'));
 if(usable(d.voucher_status)&&typeof d.code==='string'&&/^BGTEST1-/.test(d.code)&&typeof d.qr==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(d.qr)){$('qr').src=d.qr;$('code').textContent=d.code;$('qrPanel').hidden=false;}
 $('voucher').hidden=false;
}
async function run(body){
 if(busy||document.hidden)return;busy=true;const version=++epoch;for(const b of document.querySelectorAll('button'))b.disabled=true;
 try{clear();let result;if(body){result=await call(body);if(version!==epoch)return;pending=null;}const overview=await call();if(version!==epoch)return;render(overview);
 if(body&&['test-pay','voucher'].includes(body.action)){const current=overview.orders.find(o=>o.id===result.sale_id);if(!current)throw Error('Gutschein nicht mehr verfügbar.');if(current.voucher_status!==result.voucher_status||current.remaining_cents!==result.remainingCents)throw Error('Gutscheinstatus geändert. Bitte erneut öffnen.');detail(result);}
 msg(body?'Testvorgang abgeschlossen.':'Testkonto geladen.');
 }catch(e){if(version!==epoch)return;if(e.status&&e.status<500)pending=null;clear();if([401,403,404].includes(e.status))clearAll();msg(pending?'Antwort unklar. Aktualisieren wiederholt dieselbe Reservierung.':e.message)}
 finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;if(pending)for(const b of $('content').querySelectorAll('button'))b.disabled=true;if(version!==epoch&&!document.hidden)void run(pending)}
}
$('reload').onclick=()=>void run(pending);$('closeVoucher').onclick=clear;
document.addEventListener('visibilitychange',()=>{if(document.hidden){epoch++;clearAll()}else if(!busy)void run(pending)});
window.addEventListener('pagehide',()=>{epoch++;clearAll()});window.addEventListener('pageshow',e=>{if(e.persisted&&!busy)void run(pending)});
void run();
})();
