'use strict';
const $=id=>document.getElementById(id);
const validBusiness=value=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value||'');
const businessKey='bringness-driver-business';
function rememberBusiness(value){if(validBusiness(value))try{localStorage.setItem(businessKey,value);}catch{}}
let suggested=new URLSearchParams(location.search).get('restaurantId');try{if(!validBusiness(suggested))suggested=localStorage.getItem(businessKey);}catch{}
if(validBusiness(suggested))$('signIn').elements.restaurantId.value=suggested;
let authVersion=0;
function resetPassword(form){const input=form.elements.password;input.value='';input.type='password';const toggle=form.querySelector('[data-password-toggle]');if(toggle){toggle.dataset.visible='false';toggle.setAttribute('aria-label','Passwort anzeigen');}}
for(const toggle of document.querySelectorAll('[data-password-toggle]'))toggle.onclick=()=>{const input=$(toggle.dataset.passwordToggle),visible=input.type==='password';input.type=visible?'text':'password';toggle.dataset.visible=String(visible);toggle.setAttribute('aria-label',visible?'Passwort ausblenden':'Passwort anzeigen');};
let invite=/^#activate=([a-f0-9]{64})$/.exec(location.hash)?.[1];
if(invite){history.replaceState(null,'',location.pathname);$('activation').hidden=false;$('login').hidden=true;}
async function request(action,body){
 const response=await fetch('/api/v1/driver/'+action,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
 let data;try{data=await response.json();}catch{throw Error('Keine gültige Serverantwort. Bitte Verbindung prüfen und erneut versuchen.');}if(!response.ok)throw Object.assign(Error((data.error||'Fahrerzugang derzeit nicht verfügbar.')+(data.code?' (Fehlercode: '+data.code+')':'')),{status:response.status});return data;
}
let loadVersion=0;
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
  const refresh=()=>{if(current())return loadOrders()};
  qr.expiry=setTimeout(refresh,30000);
  async function check(){
   if(!current())return;
   try{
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
}
async function loadOrders(){closeQR();const version=++loadVersion,list=$('orders');list.replaceChildren();try{const result=await request('orders');const labels={assigned:'Zugewiesen',accepted:'Angenommen',dispatched:'Unterwegs',delivered:'Zugestellt'},next={assigned:'accepted',accepted:'dispatched',dispatched:'delivered'};if(version!==loadVersion)return;for(const item of result.collections||[])collectionButton(item,list,version);if(!result.orders.length&&!result.collections?.length)list.textContent='Noch keine Lieferungen zugewiesen.';for(const order of result.orders){const row=document.createElement('section'),title=document.createElement('h2'),status=document.createElement('p');title.textContent='Bestellung '+(order.number??order.id);status.textContent=[labels[order.state],order.paid?'Online bezahlt':'Testauftrag',...(order.destination||[])].filter(Boolean).join(' · ');if(order.paid&&!order.ready)status.textContent+=' · Küche bereitet vor';row.append(title,status);if(next[order.state]&&!(order.paid&&!order.ready&&order.state==="accepted")){const b=document.createElement('button');b.type='button';b.textContent=labels[next[order.state]];b.onclick=async()=>{b.disabled=true;try{await request('advance',{orderId:order.id,state:next[order.state],revision:order.revision});await loadOrders();}catch(e){$('message').textContent=e.message;b.disabled=false;}};row.append(b);}list.append(row);}}catch(e){list.textContent=e.message;}}
$('refreshOrders').onclick=loadOrders;
function showDriver(data){$('driverName').textContent=data.display_name;$('dashboard').hidden=false;$('login').hidden=true;$('activation').hidden=true;void loadOrders();}
async function submit(form,run){const button=form.querySelector('button[type=submit]');if(button.disabled)return;authVersion++;button.disabled=true;$('message').textContent='Wird geprüft …';try{await run(Object.fromEntries(new FormData(form)));}catch(e){$('message').textContent=e.message;}finally{button.disabled=false;resetPassword(form);}}
$('activate').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{const r=await request('activate',{token:invite,password:b.password});invite=null;$('activation').hidden=true;$('login').hidden=false;$('signIn').elements.restaurantId.value=r.restaurantId;if(r.email)$('signIn').elements.email.value=r.email;rememberBusiness(r.restaurantId);$('message').textContent='Zugang aktiviert. Melde dich jetzt mit deinem neuen Passwort an.';$('signIn').elements.password.focus();});};
$('signIn').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{b.restaurantId=b.restaurantId.trim();b.email=b.email.trim();await request('login',b);rememberBusiness(b.restaurantId);try{showDriver(await request('session'));}catch(e){if(e.status===401)throw Error('Anmeldung bestätigt, aber Sitzung nicht verfügbar. Bitte Cookies für Bringness erlauben und erneut anmelden.');throw e;}$('message').textContent='';});};
$('logout').onclick=async()=>{closeQR();authVersion++;try{await request('logout',{});loadVersion++;$('dashboard').hidden=true;$('orders').replaceChildren();$('login').hidden=false;$('message').textContent='Abgemeldet.';}catch(e){$('message').textContent=e.message;}};
if(!invite){const version=authVersion;request('session').then(data=>{if(version===authVersion)showDriver(data);}).catch(e=>{if(version===authVersion&&e.status!==401)$('message').textContent=e.message;});}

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
