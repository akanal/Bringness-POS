'use strict';
const $=id=>document.getElementById(id);
const validBusiness=value=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value||'');
const businessKey='bringness-driver-business';
function rememberBusiness(value){if(validBusiness(value))try{localStorage.setItem(businessKey,value);}catch{}}
let suggested=new URLSearchParams(location.search).get('restaurantId');try{if(!validBusiness(suggested))suggested=localStorage.getItem(businessKey);}catch{}
if(validBusiness(suggested))$('signIn').elements.restaurantId.value=suggested;
let authVersion=0;
function readLink(){const match=/^#(activate|login)=([a-f0-9]{64})$/.exec(location.hash);return match?{kind:match[1],token:match[2]}:null;}
let link=readLink();
if(link){$('activation').hidden=false;$('login').hidden=true;}
function clearLink(){link=null;history.replaceState(null,'',location.pathname);}
async function request(action,body){
 const response=await fetch('/api/v1/driver/'+action,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
 let data;try{data=await response.json();}catch{throw Error('Keine gültige Serverantwort. Bitte Verbindung prüfen und erneut versuchen.');}if(!response.ok)throw Object.assign(Error((data.error||'Fahrerzugang derzeit nicht verfügbar.')+(data.code?' (Fehlercode: '+data.code+')':'')),{status:response.status});return data;
}
let loadVersion=0,ordersLoad=null,ordersSnapshot=null,renderedOrders=new Map(),refreshTimer=null;
let activeQR=null;
function closeQR(){
 if(!activeQR)return;
 clearTimeout(activeQR.check);clearTimeout(activeQR.expiry);
 activeQR.img.remove();activeQR.button.disabled=false;activeQR=null;
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeQR()});
window.addEventListener('pagehide',closeQR);
function collectionButton(item,list,version){
 const b=document.createElement('button');
 b.textContent='QR-Zahlung · '+(item.cents/100).toFixed(2).replace('.',',')+' € · '+item.id.slice(0,8);
 b.onclick=async()=>{
  if(version!==loadVersion||document.hidden)return;
  closeQR();b.disabled=true;
  const qr=activeQR={button:b,img:document.createElement('img')};
  const current=()=>activeQR===qr&&version===loadVersion&&!document.hidden;
  const refresh=()=>{if(!current())return;closeQR();return loadOrders()};
  qr.expiry=setTimeout(refresh,30000);
  async function check(){
   if(!current())return;
   try{
    if(ordersLoad)await ordersLoad;
    if(!current())return;
    const result=await request('orders');
    if(!current())return;
    if(!result.collections?.some(c=>c.id===item.id&&c.cents===item.cents))return refresh();
    qr.check=setTimeout(check,4000);
   }catch{return refresh()}
  }
  try{
   const data=await request('qr',{id:item.id});
   if(!current())return;
   if(data.cents!==item.cents)return refresh();
   qr.img.alt='Mollie-Zahlungslink';qr.img.src=data.qr;b.after(qr.img);
   qr.check=setTimeout(check,4000);
  }catch(e){if(current()){$('message').textContent=e.message;await refresh()}}
 };
 list.append(b);
 return b;
}
function orderRow(order){
 const labels={assigned:'Zugewiesen',accepted:'Angenommen',dispatched:'Unterwegs',delivered:'Zugestellt'},next={assigned:'accepted',accepted:'dispatched',dispatched:'delivered'};
 const row=document.createElement('section'),title=document.createElement('h2'),status=document.createElement('p');
 title.textContent='Bestellung '+(order.number??order.id);status.textContent=[labels[order.state],order.paid?'Online bezahlt':'Testauftrag',...(order.destination||[])].filter(Boolean).join(' · ');
 if(order.paid&&!order.ready)status.textContent+=' · Küche bereitet vor';
 row.append(title,status);
 if(next[order.state]&&!(order.paid&&!order.ready&&order.state==="accepted")){
  const b=document.createElement('button');b.type='button';b.textContent=labels[next[order.state]];
  b.onclick=async()=>{b.disabled=true;try{await request('advance',{orderId:order.id,state:next[order.state],revision:order.revision});await loadOrders();}catch(e){$('message').textContent=e.message;b.disabled=false;}};
  row.append(b);
 }
 return row;
}
function renderOrders(result,list,version){
 const collections=result.collections||[],orders=result.orders||[],signature=JSON.stringify({collections,orders});
 if(signature===ordersSnapshot)return;
 const previousScrollTop=list.scrollTop,desired=[],nextRows=new Map();
 for(const item of collections){
  const key='collection:'+item.id,itemSignature=JSON.stringify(item),old=renderedOrders.get(key);
  const entry=old?.signature===itemSignature?old:{signature:itemSignature,node:collectionButton(item,list,version)};
  nextRows.set(key,entry);desired.push(entry.node);
 }
 for(const order of orders){
  const key='order:'+order.id,orderSignature=JSON.stringify(order),old=renderedOrders.get(key);
  const entry=old?.signature===orderSignature?old:{signature:orderSignature,node:orderRow(order)};
  nextRows.set(key,entry);desired.push(entry.node);
 }
 if(!desired.length){
  list.replaceChildren();list.textContent='Noch keine Lieferungen zugewiesen.';
 }else{
  if(!list.children.length&&list.textContent)list.textContent='';
  for(const entry of renderedOrders.values())if(!desired.includes(entry.node))entry.node.remove();
  desired.forEach((node,index)=>{if(list.children[index]!==node)list.insertBefore(node,list.children[index]||null);});
  for(const node of [...list.children])if(!desired.includes(node))node.remove();
 }
 list.scrollTop=previousScrollTop;renderedOrders=nextRows;ordersSnapshot=signature;
}
function loadOrders(){
 if(ordersLoad)return ordersLoad;
 if(document.hidden||$('dashboard').hidden||activeQR)return Promise.resolve();
 const version=loadVersion,list=$('orders');
 const work=(async()=>{
  try{
   const result=await request('orders');
   if(version!==loadVersion||$('dashboard').hidden||activeQR)return;
   $('message').textContent='';renderOrders(result,list,version);
  }catch(e){if(version!==loadVersion||$('dashboard').hidden)return;if(ordersSnapshot===null)list.textContent=e.message;else $('message').textContent=e.message;}
 })();
 ordersLoad=work;
 return work.finally(()=>{if(ordersLoad===work)ordersLoad=null;});
}
function startOrderRefresh(){
 if(refreshTimer!==null)return;
 refreshTimer=setInterval(()=>{if(!$('dashboard').hidden&&!document.hidden&&!activeQR)return loadOrders();},10000);
}
function stopOrderRefresh(){if(refreshTimer===null)return;clearInterval(refreshTimer);refreshTimer=null;}
function showDriver(data){
 rememberBusiness(data.restaurant_id);if(validBusiness(data.restaurant_id))$('signIn').elements.restaurantId.value=data.restaurant_id;
 $('driverName').textContent=data.display_name;$('dashboard').hidden=false;$('login').hidden=true;$('activation').hidden=true;startOrderRefresh();void loadOrders();
}
function showLogin(){stopOrderRefresh();closeQR();loadVersion++;ordersSnapshot=null;renderedOrders.clear();$('dashboard').hidden=true;$('orders').replaceChildren();$('activation').hidden=true;$('login').hidden=false;}
async function submit(form,run){
 const button=form.querySelector('button[type=submit]');if(button.disabled)return;
 const version=++authVersion;button.disabled=true;$('message').textContent='Wird geprüft …';
 try{await run(version);}catch(e){if(version===authVersion)$('message').textContent=e.message;}finally{button.disabled=false;}
}
$('signIn').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;void submit(form,async version=>{
 const b=Object.fromEntries(new FormData(form));
 const result=await request('login',{restaurantId:b.restaurantId.trim(),email:b.email.trim(),password:b.password});
 if(version!==authVersion)return;const data=await request('session');if(version!==authVersion)return;showDriver(data);$('message').textContent='';
});};
$('activate').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async version=>{
 if(!link)return;
 $('cancelLink').disabled=true;
 try{
  const result=await request('redeem-link',{...link,password:$('newPassword').value});
  if(version!==authVersion)return;
  clearLink();
  try{
   const data=await request('session');
   if(version!==authVersion)return;
   if(data.id!==result.driverId||data.restaurant_id!==result.restaurantId)throw Object.assign(Error('Sitzung nicht verfügbar'),{status:401});
   if(result.email)$('signIn').elements.email.value=result.email;
   showDriver(data);$('message').textContent='';
  }catch(e){if(version===authVersion)showLogin();if(e.status===401)throw Error('Anmeldung bestätigt, aber Sitzung nicht verfügbar. Bitte Cookies für Bringness erlauben und einen neuen Link anfordern.');throw e;}
 }finally{$('cancelLink').disabled=false;}
});};
$('forgot').onclick=async()=>{const f=$('signIn');const restaurantId=f.elements.restaurantId.value.trim(),email=f.elements.email.value.trim();if(!restaurantId||!email){$('message').textContent='Bitte zuerst Betriebskennung und E-Mail eintragen.';return;}$('forgot').disabled=true;try{const r=await request('password-reset',{restaurantId,email});$('message').textContent=r.message;}catch(e){$('message').textContent=e.message;}finally{$('forgot').disabled=false;}};
$('cancelLink').onclick=()=>{if($('cancelLink').disabled)return;++authVersion;clearLink();showLogin();$('message').textContent='Melde dich mit deinem Passwort an oder fordere über Passwort vergessen einen neuen Link an.';};
$('logout').onclick=async()=>{stopOrderRefresh();closeQR();authVersion++;try{await request('logout',{});showLogin();$('message').textContent='Abgemeldet.';}catch(e){$('message').textContent=e.message;if(!$('dashboard').hidden)startOrderRefresh();}};
function checkSession(){const version=authVersion;request('session').then(data=>{if(version===authVersion)showDriver(data);}).catch(e=>{if(version===authVersion&&e.status!==401)$('message').textContent=e.message;});}
if(!link)checkSession();
window.addEventListener('hashchange',()=>{
 const next=readLink();if(!next||$('cancelLink').disabled)return;
 authVersion++;link=next;showLogin();$('login').hidden=true;$('activation').hidden=false;$('message').textContent='';
});

// Karte, Standort und Route je Lieferung
function addMapActions(article){if(!article.querySelector)return;
  if(article.querySelector('.map-actions'))return;
  const destination=(article.querySelector('p')?.textContent||'').trim();
  if(!destination||destination==='Keine Lieferadresse hinterlegt')return;
  const encoded=encodeURIComponent(destination);
  const routeUrl='https://www.google.com/maps/dir/?api=1&destination='+encoded+'&travelmode=driving';
  const box=document.createElement('div');box.className='map-actions';
  const route=document.createElement('a');route.className='map-link';route.textContent='🧭 Route starten';route.href=routeUrl;route.target='_blank';route.rel='noopener';
  const mapButton=document.createElement('button');mapButton.type='button';mapButton.className='secondary map-button';mapButton.textContent='🗺️ Karte anzeigen';
  const locationButton=document.createElement('button');locationButton.type='button';locationButton.className='secondary map-button';locationButton.textContent='📍 Mein Standort & Route';
  const status=document.createElement('p');status.className='map-status';status.setAttribute('aria-live','polite');
  let frame=null;
  mapButton.onclick=()=>{
    if(frame){frame.remove();frame=null;mapButton.textContent='🗺️ Karte anzeigen';return;}
    frame=document.createElement('iframe');frame.className='map-frame';frame.title='Karte: '+destination;frame.loading='lazy';frame.referrerPolicy='no-referrer-when-downgrade';frame.src='https://www.google.com/maps?q='+encoded+'&output=embed';
    box.after(frame);mapButton.textContent='🗺️ Karte ausblenden';
  };
  locationButton.onclick=()=>{
    const tab=window.open('about:blank','_blank');
    const openRoute=url=>{if(tab&&!tab.closed)tab.location.href=url;else window.open(url,'_blank','noopener');};
    if(!navigator.geolocation){status.textContent='Standort nicht verfügbar (Fehlercode: nicht unterstützt). Route ohne Standort geöffnet.';openRoute(routeUrl);return;}
    locationButton.disabled=true;status.textContent='Standort wird ermittelt …';
    navigator.geolocation.getCurrentPosition(position=>{
      locationButton.disabled=false;
      const origin=position.coords.latitude+','+position.coords.longitude;
      status.textContent='Standort ermittelt. Route wird geöffnet.';
      openRoute('https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(origin)+'&destination='+encoded+'&travelmode=driving');
    },error=>{
      locationButton.disabled=false;
      status.textContent='Standort nicht verfügbar (Fehlercode '+error.code+'). Route ohne Standort geöffnet.';
      openRoute(routeUrl);
    },{enableHighAccuracy:true,timeout:10000,maximumAge:60000});
  };
  box.append(route,mapButton,locationButton,status);
  article.append(box);
}
function enhanceOrders(){document.querySelectorAll('#orders article').forEach(addMapActions);}
(typeof MutationObserver==='undefined'?{observe(){}}:new MutationObserver(enhanceOrders)).observe($('orders'),{childList:true,subtree:true});
enhanceOrders();

// Korrektur: Lieferungen sind Abschnitte, Adresse steht in der Überschrift
function addMapActionsToSection(section){if(!section.querySelector)return;
  if(section.querySelector('.map-actions'))return;
  const parts=(section.querySelector('h2')?.textContent||'').split(' · ').map(part=>part.trim()).filter(Boolean);
  if(parts.length<2)return;
  parts.shift();
  if(parts[0]==='Testauftrag')parts.shift();
  const destination=parts.join(', ');
  if(!destination)return;
  const encoded=encodeURIComponent(destination);
  const routeUrl='https://www.google.com/maps/dir/?api=1&destination='+encoded+'&travelmode=driving';
  const box=document.createElement('div');box.className='map-actions';
  const route=document.createElement('a');route.className='map-link';route.textContent='🧭 Route starten';route.href=routeUrl;route.target='_blank';route.rel='noopener';
  const mapButton=document.createElement('button');mapButton.type='button';mapButton.className='secondary map-button';mapButton.textContent='🗺️ Karte anzeigen';
  const locationButton=document.createElement('button');locationButton.type='button';locationButton.className='secondary map-button';locationButton.textContent='📍 Mein Standort & Route';
  const status=document.createElement('p');status.className='map-status';status.setAttribute('aria-live','polite');
  let frame=null;
  mapButton.onclick=()=>{
    if(frame){frame.remove();frame=null;mapButton.textContent='🗺️ Karte anzeigen';return;}
    frame=document.createElement('iframe');frame.className='map-frame';frame.title='Karte: '+destination;frame.loading='lazy';frame.referrerPolicy='no-referrer-when-downgrade';frame.src='https://www.google.com/maps?q='+encoded+'&output=embed';
    box.after(frame);mapButton.textContent='🗺️ Karte ausblenden';
  };
  locationButton.onclick=()=>{
    const tab=window.open('about:blank','_blank');
    const openRoute=url=>{if(tab&&!tab.closed)tab.location.href=url;else window.open(url,'_blank','noopener');};
    if(!navigator.geolocation){status.textContent='Standort nicht verfügbar (Fehlercode: nicht unterstützt). Route ohne Standort geöffnet.';openRoute(routeUrl);return;}
    locationButton.disabled=true;status.textContent='Standort wird ermittelt …';
    navigator.geolocation.getCurrentPosition(position=>{
      locationButton.disabled=false;
      const origin=position.coords.latitude+','+position.coords.longitude;
      status.textContent='Standort ermittelt. Route wird geöffnet.';
      openRoute('https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(origin)+'&destination='+encoded+'&travelmode=driving');
    },error=>{
      locationButton.disabled=false;
      status.textContent='Standort nicht verfügbar (Fehlercode '+error.code+'). Route ohne Standort geöffnet.';
      openRoute(routeUrl);
    },{enableHighAccuracy:true,timeout:10000,maximumAge:60000});
  };
  box.append(route,mapButton,locationButton,status);
  section.append(box);
}
function enhanceOrderSections(){document.querySelectorAll('#orders > section').forEach(addMapActionsToSection);}
(typeof MutationObserver==='undefined'?{observe(){}}:new MutationObserver(enhanceOrderSections)).observe($('orders'),{childList:true,subtree:true});
enhanceOrderSections();

// Passwort-Auge (Anmeldung + Passwort setzen)
document.querySelectorAll('.toggle-password').forEach(btn=>{btn.addEventListener('click',()=>{const input=document.getElementById(btn.dataset.target);if(!input)return;const show=input.type==='password';input.type=show?'text':'password';btn.textContent=show?'🙈':'👁️';btn.setAttribute('aria-pressed',String(show));btn.setAttribute('aria-label',show?'Passwort verbergen':'Passwort anzeigen');input.focus();});});
// Standort, Karte und Route: auch ohne Lieferung nutzbar (Dashboard ist nie leer)
(()=>{const btn=$('locateBtn'),status=$('locationStatus'),map=$('locationMap');if(!btn||!status||typeof btn.addEventListener!=='function')return;btn.addEventListener('click',()=>{if(!navigator.geolocation){status.textContent='Standort wird von diesem Gerät/Browser nicht unterstützt. Du kannst die Karte trotzdem öffnen.';return;}btn.disabled=true;status.textContent='Standort wird ermittelt …';navigator.geolocation.getCurrentPosition(pos=>{btn.disabled=false;const lat=pos.coords.latitude,lng=pos.coords.longitude,acc=Math.round(pos.coords.accuracy||0);status.textContent='📍 Standort gefunden: '+lat.toFixed(5)+', '+lng.toFixed(5)+(acc?' (±'+acc+' m)':'')+'. Karte zeigt deine Position; bei einer Lieferung startet „Route öffnen“ die Navigation zum Ziel.';if(map){map.href='https://www.openstreetmap.org/?mlat='+encodeURIComponent(lat)+'&mlon='+encodeURIComponent(lng)+'#map=16/'+encodeURIComponent(lat)+'/'+encodeURIComponent(lng);map.textContent='🗺️ Meine Karte öffnen';}},err=>{btn.disabled=false;status.textContent=err&&err.code===1?'Standortfreigabe abgelehnt. Erlaube den Standort im Browser, dann klappen Karte und Route genauer.':'Standort konnte nicht ermittelt werden. Bitte GPS/Verbindung prüfen und erneut tippen.';},{enableHighAccuracy:true,timeout:12000,maximumAge:60000});});})();

// Alle Ansichten: Glocke, untere Leiste, Kundentelefon, bezahlt, Verlauf-Anzahl, Fingerabdruck (keine Registrierung)
(()=>{try{
const setText=(id,v)=>{const el=$(id);if(el)el.textContent=String(v);};
const loadHistory=()=>{try{return JSON.parse(localStorage.getItem('bringnessDriverHistory')||'[]');}catch{return[];}};
const renderHistory=()=>{const h=loadHistory();setText('historyCount',h.length);setText('historyBadge',h.length);setText('navHistoryCount',h.length);const list=$('historyList'),empty=$('historyEmpty');if(list&&typeof list.replaceChildren==='function'){list.replaceChildren(...h.slice(-20).reverse().map(x=>{const li=document.createElement('li');li.textContent=x;return li;}));}if(empty)empty.hidden=h.length>0;return h;};
const enhance=()=>{let active=0,paid=0;document.querySelectorAll('#orders > section').forEach(sec=>{if(!sec||sec.classList?.contains('empty-card'))return;const text=sec.textContent||'';if(!text.trim())return;active++;const isPaid=/bezahlt/i.test(text)&&!/nicht bezahlt|zahlung offen|offen/i.test(text);if(isPaid)paid++;if(sec.querySelector&&!sec.querySelector('.driver-extra')){const box=document.createElement('div');box.className='driver-extra';const badge=document.createElement('span');badge.className='paid-badge '+(isPaid?'paid':'open');badge.textContent=isPaid?'✓ Bezahlt – kein Geld kassieren':'💶 Zahlung offen – Betrag prüfen';box.append(badge);const phone=(text.match(/(?:\+49|0049|0)[\d\s\/-]{6,}\d/)||[])[0];if(phone){const a=document.createElement('a');a.className='phone-link';a.href='tel:'+phone.replace(/[^+\d]/g,'');a.textContent='📞 Kundentelefon '+phone.trim();box.append(a);}sec.append(box);}});setText('activeCount',active);setText('paidCount',paid);setText('bellCount',active);setText('navOrderCount',active);renderHistory();};
const orders=$('orders');if(orders&&typeof MutationObserver!=='undefined')new MutationObserver(()=>enhance()).observe(orders,{childList:true,subtree:true});enhance();
const bell=$('bellBtn');if(bell&&typeof bell.addEventListener==='function')bell.addEventListener('click',async()=>{try{if('Notification' in window&&Notification.permission==='default')await Notification.requestPermission();}catch{}const o=$('orders');if(o&&o.scrollIntoView)o.scrollIntoView({behavior:'smooth'});const m=$('message');if(m)m.textContent='🔔 Neue Lieferungen erscheinen hier automatisch. Glocke zeigt die Anzahl aktiver Touren.';});
document.querySelectorAll('.bottom-bar button').forEach(btn=>{if(typeof btn.addEventListener!=='function')return;btn.addEventListener('click',()=>{document.querySelectorAll('.bottom-bar button').forEach(b=>b.classList?.remove('active'));btn.classList?.add('active');const target=$(btn.dataset.view);if(target&&target.scrollIntoView)target.scrollIntoView({behavior:'smooth',block:'start'});else window.scrollTo({top:0,behavior:'smooth'});});});
document.addEventListener('click',e=>{const t=e.target;if(!t||!/geliefert|abgeschlossen|zugestellt/i.test(t.textContent||''))return;const sec=t.closest?t.closest('section'):null;const title=(sec?.querySelector?.('h2')?.textContent||'Lieferung').trim();const h=loadHistory();h.push(new Date().toLocaleString('de-DE')+' · '+title);try{localStorage.setItem('bringnessDriverHistory',JSON.stringify(h.slice(-100)));}catch{}setTimeout(renderHistory,300);});
const fp=$('fingerprintBtn');if(fp&&typeof fp.addEventListener==='function')fp.addEventListener('click',async()=>{const m=$('message');const say=s=>{if(m)m.textContent=s;};if(!window.PublicKeyCredential||!navigator.credentials){say('👆 Fingerabdruck wird auf diesem Gerät/Browser nicht unterstützt. Bitte mit Passwort anmelden – keine Registrierung nötig.');return;}try{say('👆 Fingerabdruck/Passkey wird geprüft …');await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rpId:location.hostname,userVerification:'preferred',timeout:60000}});say('✓ Fingerabdruck erkannt. Aus Sicherheitsgründen bitte noch Passwort eingeben und anmelden – keine Registrierung.');$('password')?.focus?.();}catch{say('👆 Kein Fingerabdruck/Passkey für Bringness gefunden oder abgebrochen. Bitte mit Passwort anmelden – keine Registrierung nötig.');}});
}catch{}})();
