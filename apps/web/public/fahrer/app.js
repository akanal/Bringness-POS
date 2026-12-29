'use strict';
// Fahrer-App: echte Ansichten (Start, Touren, Verlauf, Standort, Login, Detail).
// Daten kommen vom Server (/api/v1/driver/*), Verlauf/Standort nicht aus localStorage.
const $=id=>document.getElementById(id);
const validBusiness=value=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value||'');
const rememberedBusiness=()=>{try{const v=localStorage.getItem('bringnessDriverBusiness')||'';return validBusiness(v)?v:'';}catch{return '';}};
const rememberBusiness=value=>{try{if(validBusiness(value))localStorage.setItem('bringnessDriverBusiness',value);}catch{}};
let link=null,authVersion=0,ordersLoad=null,refreshTimer=null,activeQR=null,currentOrders=[],currentCollections=[],currentHistory=[],signedIn=false;
const views=['startView','toursView','historyView','locationView','detailView'];
function showView(id){
  for(const v of views)$(v).hidden=v!==id;
  $('login').hidden=true;$('activation').hidden=true;
  $('bottomBar').hidden=!signedIn;$('bellBtn').hidden=!signedIn;
  document.querySelectorAll('.bottom-bar button').forEach(b=>b.classList.toggle('active',b.dataset.view===id||(id==='detailView'&&b.dataset.view==='toursView')));
  const hash={startView:'#start',toursView:'#touren',historyView:'#verlauf',locationView:'#standort',detailView:'#detail'}[id];
  if(hash&&location.hash!==hash)history.replaceState(null,'',hash);
  window.scrollTo(0,0);
}
function showLogin(){signedIn=false;stopRefresh();closeQR();for(const v of views)$(v).hidden=true;$('activation').hidden=true;$('login').hidden=false;$('bottomBar').hidden=true;$('bellBtn').hidden=true;}
function showActivation(){signedIn=false;stopRefresh();for(const v of views)$(v).hidden=true;$('login').hidden=true;$('activation').hidden=false;$('bottomBar').hidden=true;$('bellBtn').hidden=true;}
async function request(action,body){
  const response=await fetch('/api/v1/driver/'+action,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Object.assign(Error(data.error||'Fahrerzugang nicht verfügbar.'),{status:response.status,code:data.code});
  return data;
}
function parseLink(){
  const params=new URLSearchParams(location.hash.replace(/^#/,''));
  const token=params.get('activate')||params.get('login');
  if(!token)return null;
  return {token};
}
function clearLink(){link=null;history.replaceState(null,'',location.pathname+location.search);}
const destinationText=d=>{
  if(Array.isArray(d))return d.filter(Boolean).join(', ');
  if(d&&typeof d==='object')return [d.recipient,d.street,[d.postcode,d.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return '';
};
const stateLabel=s=>({assigned:'Zugewiesen',collected:'Abgeholt',delivered:'Zugestellt',open:'Offen'}[s]||s||'');
const nextAction=o=>o.state==='assigned'?{label:'Abgeholt',action:'collected'}:o.state==='collected'?{label:'Zugestellt',action:'delivered'}:null;
function el(tag,text,className){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(className)n.className=className;return n;}
function mapActions(order){
  const destination=destinationText(order.destination);const box=el('div',null,'order-actions');
  if(!destination)return box;
  const encoded=encodeURIComponent(destination);
  const route=el('a','🧭 Route starten','map-link');route.href='https://www.google.com/maps/dir/?api=1&destination='+encoded+'&travelmode=driving';route.target='_blank';route.rel='noopener noreferrer';
  const map=el('a','🗺 Karte','secondary map-link');map.href='https://www.openstreetmap.org/search?query='+encoded;map.target='_blank';map.rel='noopener noreferrer';
  box.append(route,map);return box;
}
function orderCard(order,{detail=false}={}){
  const section=el('section',null,'card');
  section.append(el('h2','Bestellung '+order.number));
  section.append(el('p',destinationText(order.destination)||'Adresse nicht hinterlegt'));
  section.append(el('p','Status: '+stateLabel(order.state)));
  section.append(el('p',order.paid?'✅ Bezahlt – kein Geld kassieren':'💶 Zahlung offen – an der Tür kassieren'));
  if(order.ready===false)section.append(el('p','Noch nicht abholbereit.'));
  if(detail){
    const dl=el('dl',null,'detail-list');
    const rows=[['Bestellnummer',String(order.number)],['Status',stateLabel(order.state)],['Adresse',destinationText(order.destination)||'—'],['Bezahlung',order.paid?'Bezahlt':'Offen']];
    if(order.delivered_at)rows.push(['Zugestellt am',new Date(order.delivered_at).toLocaleString('de-DE')]);
    for(const [k,v] of rows){const div=el('div');div.append(el('dt',k),el('dd',v));dl.append(div);}
    section.append(dl);
  }
  section.append(mapActions(order));
  const actions=el('div',null,'order-actions');
  if(!detail){const b=el('button','Detail ansehen','secondary');b.type='button';b.onclick=()=>openDetail(order.id);actions.append(b);}
  const next=nextAction(order);
  if(next){const b=el('button',next.label,'primary');b.type='button';b.onclick=async()=>{b.disabled=true;try{await request('advance',{id:order.id,action:next.action,revision:order.revision});$('message').textContent=next.action==='delivered'?'Zugestellt – im Verlauf sichtbar.':'Status aktualisiert.';await loadAll();if(detail)showView('toursView');}catch(e){$('message').textContent=e.message;b.disabled=false;}};actions.append(b);}
  section.append(actions);return section;
}
function collectionButton(item){
  const section=el('section',null,'card');
  section.append(el('h2','Abholung '+item.number));
  section.append(el('p','Offene Abholung – QR-Code anzeigen und vom Betrieb scannen lassen.'));
  const b=el('button','QR-Code anzeigen','primary');b.type='button';
  b.onclick=async()=>{b.disabled=true;try{const data=await request('qr',{id:item.id});activeQR=item.id;const img=document.createElement('img');img.alt='QR-Code zur Abholung '+item.number;img.src=data.qr||data.image||'';img.width=240;img.height=240;const close=el('button','QR schließen','secondary');close.type='button';close.onclick=()=>{activeQR=null;void loadAll();};section.append(img,close);}catch(e){$('message').textContent=e.message;}finally{b.disabled=false;}};
  section.append(b);return section;
}
function closeQR(){activeQR=null;}
function render(){
  const orders=currentOrders,collections=currentCollections;
  $('activeCount').textContent=String(orders.length);
  $('paidCount').textContent=String(orders.filter(o=>o.paid).length);
  $('historyCount').textContent=String(currentHistory.length);
  $('historyBadge').textContent=String(currentHistory.length);
  $('navOrderCount').textContent=String(orders.length+collections.length);
  $('navHistoryCount').textContent=String(currentHistory.length);
  $('bellCount').textContent=String(orders.length+collections.length);
  const start=$('startOrders');start.replaceChildren();
  if(!orders.length&&!collections.length)start.append(el('p','Noch keine Lieferungen zugewiesen.','muted'));
  for(const item of collections)start.append(collectionButton(item));
  for(const order of orders.slice(0,3))start.append(orderCard(order));
  const list=$('orders');list.replaceChildren();
  if(!orders.length&&!collections.length)list.append(el('p','Noch keine Lieferungen zugewiesen.','muted'));
  for(const item of collections)list.append(collectionButton(item));
  for(const order of orders)list.append(orderCard(order));
  const historyList=$('historyList');historyList.replaceChildren();
  $('historyEmpty').hidden=currentHistory.length>0;
  for(const item of currentHistory){
    const li=el('li');
    const when=item.delivered_at?new Date(item.delivered_at).toLocaleString('de-DE'):'';
    li.append(el('strong','Bestellung '+item.number+' · Zugestellt'));
    li.append(el('div',[destinationText(item.destination),when,item.paid?'Bezahlt':'Zahlung offen'].filter(Boolean).join(' · ')));
    const b=el('button','Detail ansehen','secondary');b.type='button';b.onclick=()=>openDetail(item.id,true);li.append(b);
    historyList.append(li);
  }
}
function openDetail(id,fromHistory=false){
  const order=(fromHistory?currentHistory:currentOrders).find(o=>String(o.id)===String(id))||currentOrders.find(o=>String(o.id)===String(id))||currentHistory.find(o=>String(o.id)===String(id));
  const box=$('orderDetail');box.replaceChildren();
  if(!order){box.append(el('p','Lieferung nicht gefunden. Bitte neu laden.','muted'));}else box.append(orderCard(order,{detail:true}));
  showView('detailView');
}
async function loadAll(){
  if(!signedIn||ordersLoad)return ordersLoad;
  const work=(async()=>{
    const [ordersData,historyData]=await Promise.all([request('orders'),request('history').catch(()=>({history:[]}))]);
    currentOrders=Array.isArray(ordersData.orders)?ordersData.orders:[];
    currentCollections=Array.isArray(ordersData.collections)?ordersData.collections:(Array.isArray(ordersData.openRequests)?ordersData.openRequests:[]);
    currentHistory=Array.isArray(historyData.history)?historyData.history:[];
    render();
  })();
  ordersLoad=work;
  try{await work;}catch(e){if(e.status===401){showLogin();$('message').textContent='Bitte erneut anmelden.';}else $('message').textContent=e.message;}
  finally{if(ordersLoad===work)ordersLoad=null;}
}
async function loadLocation(){
  try{const data=await request('location');const loc=data.location;
    if(loc){$('locationSaved').textContent='Zuletzt gespeichert: '+Number(loc.latitude).toFixed(5)+', '+Number(loc.longitude).toFixed(5)+' · '+new Date(loc.updated_at).toLocaleString('de-DE');$('locationMap').href='https://www.openstreetmap.org/?mlat='+loc.latitude+'&mlon='+loc.longitude+'#map=16/'+loc.latitude+'/'+loc.longitude;}
  }catch{}
}
function startRefresh(){if(refreshTimer!=null)return;refreshTimer=setInterval(()=>{if(signedIn&&!document.hidden&&!activeQR)void loadAll();},10000);}
function stopRefresh(){if(refreshTimer!=null){clearInterval(refreshTimer);refreshTimer=null;}}
function showDriver(data){
  signedIn=true;
  if(validBusiness(data.restaurant_id)){$('signIn').elements.restaurantId.value=data.restaurant_id;rememberBusiness(data.restaurant_id);}
  $('driverName').textContent=data.display_name?('Angemeldet als '+data.display_name):'Angemeldet';
  const fromHash={'#touren':'toursView','#verlauf':'historyView','#standort':'locationView'}[location.hash];
  showView(fromHash||'startView');startRefresh();void loadAll();void loadLocation();
}
async function submitForm(form,run){
  const button=form.querySelector('button[type=submit]');if(button?.disabled)return;
  const version=++authVersion;if(button)button.disabled=true;$('message').textContent='Wird geprüft …';
  try{await run(version);}catch(e){if(version===authVersion)$('message').textContent=e.message;}
  finally{if(button)button.disabled=false;}
}
document.querySelectorAll('.toggle-password').forEach(btn=>btn.addEventListener('click',()=>{const input=$(btn.dataset.target);if(!input)return;const show=input.type==='password';input.type=show?'text':'password';btn.textContent=show?'🙈':'👁';btn.setAttribute('aria-pressed',String(show));btn.setAttribute('aria-label',show?'Passwort verbergen':'Passwort anzeigen');}));
document.querySelectorAll('.bottom-bar button').forEach(btn=>btn.addEventListener('click',()=>{showView(btn.dataset.view);if(btn.dataset.view==='historyView'||btn.dataset.view==='toursView')void loadAll();if(btn.dataset.view==='locationView')void loadLocation();}));
$('bellBtn').addEventListener('click',async()=>{try{if('Notification' in window&&Notification.permission==='default')await Notification.requestPermission();}catch{}showView('toursView');void loadAll();});
$('detailBack').addEventListener('click',()=>showView('toursView'));
$('refresh').addEventListener('click',()=>void loadAll());
$('logout').addEventListener('click',async()=>{try{await request('logout',{});}catch{}currentOrders=[];currentCollections=[];currentHistory=[];showLogin();$('message').textContent='Abgemeldet.';});
$('signIn').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;void submitForm(form,async version=>{
  const b=Object.fromEntries(new FormData(form));
  const result=await request('login',{restaurantId:String(b.restaurantId).trim(),email:String(b.email).trim(),password:b.password});
  if(version!==authVersion)return;
  const data=await request('session');if(version!==authVersion)return;
  rememberBusiness(result.restaurantId||String(b.restaurantId).trim());
  showDriver(data);$('message').textContent='';
});};
$('forgot').addEventListener('click',async()=>{
  const form=$('signIn');const restaurantId=form.elements.restaurantId.value.trim(),email=form.elements.email.value.trim();
  if(!restaurantId||!email){$('message').textContent='Bitte Betriebskennung und E-Mail eintragen, dann Passwort vergessen tippen.';return;}
  $('forgot').disabled=true;
  try{await request('password-reset',{restaurantId,email});$('message').textContent='Wenn der Zugang existiert, wurde ein Link zum Passwort-Setzen per E-Mail gesendet.';}
  catch(e){$('message').textContent=e.message;}
  finally{$('forgot').disabled=false;}
});
$('activate').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;void submitForm(form,async version=>{
  if(!link)return;
  $('cancelLink').disabled=true;
  try{
    const result=await request('redeem-link',{...link,password:$('newPassword').value});
    if(version!==authVersion)return;
    if(result.needsPassword){$('message').textContent=result.message||'Bitte Passwort setzen.';return;}
    clearLink();
    const data=await request('session');if(version!==authVersion)return;
    showDriver(data);$('message').textContent='Passwort gesetzt. Du bist angemeldet.';
  }finally{$('cancelLink').disabled=false;}
});};
$('cancelLink').addEventListener('click',()=>{clearLink();showLogin();$('message').textContent='';});
$('locateBtn').addEventListener('click',()=>{
  const status=$('locationStatus');
  if(!navigator.geolocation){status.textContent='Standort wird von diesem Gerät/Browser nicht unterstützt.';return;}
  $('locateBtn').disabled=true;status.textContent='Standort wird ermittelt …';
  navigator.geolocation.getCurrentPosition(async position=>{
    const {latitude,longitude,accuracy}=position.coords;
    status.textContent='Standort: '+latitude.toFixed(5)+', '+longitude.toFixed(5)+(accuracy?' (±'+Math.round(accuracy)+' m)':'');
    $('locationMap').href='https://www.openstreetmap.org/?mlat='+latitude+'&mlon='+longitude+'#map=16/'+latitude+'/'+longitude;
    try{const data=await request('location',{latitude,longitude,accuracy});$('locationSaved').textContent='Für den Betrieb gespeichert: '+new Date(data.location.updated_at).toLocaleString('de-DE');}
    catch(e){$('locationSaved').textContent='Standort konnte nicht gespeichert werden: '+e.message;}
    $('locateBtn').disabled=false;
  },error=>{status.textContent='Standort nicht verfügbar (Fehlercode '+error.code+'). Bitte Standortfreigabe prüfen.';$('locateBtn').disabled=false;},{enableHighAccuracy:true,timeout:10000,maximumAge:60000});
});
(async()=>{
  const remembered=rememberedBusiness();if(remembered)$('signIn').elements.restaurantId.value=remembered;
  link=parseLink();
  if(link){showActivation();return;}
  try{const data=await request('session');showDriver(data);}
  catch{showLogin();}
})();
