'use strict';
// Fahrer-App: Start, Touren, Verlauf, Standort, Profil, Login und Detail.
// Aufträge/Verlauf/Standort bleiben serverseitig; persönliche Signale/Bewertungen sind lokal.
const $=id=>document.getElementById(id);
const setText=(id,text)=>{const n=$(id);if(n)n.textContent=text;};
const setHidden=(id,hidden)=>{const n=$(id);if(n)n.hidden=hidden;};
const on=(id,fn)=>{const n=$(id);if(n)n.onclick=fn;};
const validBusiness=value=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value||'');
const rememberedBusiness=()=>{try{const v=localStorage.getItem('bringness-driver-business')||'';return validBusiness(v)?v:'';}catch{return '';}};
const rememberBusiness=value=>{try{if(validBusiness(value))localStorage.setItem('bringness-driver-business',value);}catch{}};
let link=null,authVersion=0,ordersLoad=null,refreshTimer=null,activeQR=null,qrVersion=0,ordersSnapshot=null,currentOrders=[],currentCollections=[],currentHistory=[],currentDriverId='',notificationBaselineDriver='',signedIn=false;
const preferences=window.BringnessDriverPreferences;
const views=['dashboard','toursView','historyView','locationView','detailView','profileView'];
function showView(id){for(const v of views)setHidden(v,v!==id);setHidden('login',true);setHidden('activation',true);setHidden('bottomBar',!signedIn);setHidden('bellBtn',!signedIn);document.querySelectorAll('.bottom-bar button').forEach(b=>{const selected=b.dataset.view===id||(id==='detailView'&&b.dataset.view==='toursView');if(b.classList)b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});const hash={dashboard:'#start',toursView:'#touren',historyView:'#verlauf',locationView:'#standort',detailView:'#detail',profileView:'#profil'}[id];if(hash&&location.hash!==hash&&typeof history!=='undefined'&&history.replaceState)history.replaceState(null,'',hash);if(window.scrollTo)window.scrollTo(0,0);}
function showLogin(){signedIn=false;currentDriverId='';notificationBaselineDriver='';stopRefresh();closeQR();for(const v of views)setHidden(v,true);setHidden('activation',true);setHidden('login',false);setHidden('bottomBar',true);setHidden('bellBtn',true);}
function showActivation(){signedIn=false;stopRefresh();for(const v of views)setHidden(v,true);setHidden('login',true);setHidden('activation',false);setHidden('bottomBar',true);setHidden('bellBtn',true);}
async function request(action,body){const response=await fetch('/api/v1/driver/'+action,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const data=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(Error(data.error||'Fahrerzugang nicht verfügbar.'),{status:response.status,code:data.code});return data;}
function parseLink(){const params=new URLSearchParams(location.hash.replace(/^#/,''));const token=params.get('activate')||params.get('login');return token?{kind:params.has('activate')?'activate':'login',token}:null;}
function clearLink(){link=null;if(typeof history!=='undefined'&&history.replaceState)history.replaceState(null,'',location.pathname+(location.search||''));}
const destinationText=d=>{if(Array.isArray(d))return d.filter(Boolean).join(', ');if(d&&typeof d==='object')return [d.recipient,d.street,[d.postcode,d.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');return '';};
const stateLabel=s=>({assigned:'Zugewiesen',collected:'Abgeholt',delivered:'Zugestellt',open:'Offen'}[s]||s||'');
const nextAction=o=>o.state==='assigned'?{label:'Abgeholt',action:'collected'}:o.state==='collected'?{label:'Zugestellt',action:'delivered'}:null;
function el(tag,text,className){const n=document.createElement?document.createElement(tag):{append(){},replaceChildren(){}};if(text!=null)n.textContent=text;if(className)n.className=className;return n;}
function mapActions(order){const destination=destinationText(order.destination);const box=el('div',null,'order-actions');if(!destination)return box;const encoded=encodeURIComponent(destination);const route=el('a','🧭 Route starten','map-link');route.href='https://www.google.com/maps/dir/?api=1&destination='+encoded+'&travelmode=driving';route.target='_blank';route.rel='noopener noreferrer';const map=el('a','🗺 Karte','secondary map-link');map.href='https://www.openstreetmap.org/search?query='+encoded;map.target='_blank';map.rel='noopener noreferrer';box.append(route,map);return box;}
function feedbackControl(order){
  if(!preferences||!order.id)return null;
  let selected=preferences.readRating(currentDriverId,order.id);
  const group=el('div',null,'delivery-feedback');
  group.setAttribute('role','group');group.setAttribute('aria-label','Rückmeldung zu Bestellung '+order.number);
  group.append(el('strong','Rückmeldung zur Lieferung'));
  const buttons=el('div',null,'feedback-buttons');
  const status=el('span',selected?'Ausgewählt: '+(selected==='good'?'Gut':'Schlecht'):'Noch nicht bewertet.','feedback-status');
  for(const [rating,label] of [['good','Gut 👍'],['bad','Schlecht 👎']]){
    const button=el('button',label,'feedback-choice'+(selected===rating?' selected '+rating:''));
    button.type='button';button.setAttribute('aria-label','Lieferung als '+(rating==='good'?'gut':'schlecht')+' markieren');button.setAttribute('aria-pressed',String(selected===rating));
    button.onclick=()=>{
      const next=preferences.saveRating(currentDriverId,order.id,selected===rating?null:rating);
      selected=next;
      for(const choice of buttons.querySelectorAll('button')){
        const active=choice===button&&next===rating;
        choice.setAttribute('aria-pressed',String(active));
        choice.classList.toggle('selected',active);
        choice.classList.toggle('good',active&&rating==='good');
        choice.classList.toggle('bad',active&&rating==='bad');
      }
      status.textContent=next?'Ausgewählt: '+(next==='good'?'Gut':'Schlecht'):'Noch nicht bewertet.';
    };
    buttons.append(button);
  }
  group.append(buttons,status);
  return group;
}
function orderCard(order,{detail=false}={}){
  const section=el('section',null,'card');section.append(el('h2','Bestellung '+order.number));section.append(el('p',destinationText(order.destination)||'Adresse nicht hinterlegt'));section.append(el('p','Status: '+stateLabel(order.state)));section.append(el('p',order.paid?'✅ Bezahlt – kein Geld kassieren':'💶 Zahlung offen – an der Tür kassieren'));if(order.ready===false)section.append(el('p','Noch nicht abholbereit.'));
  const feedback=feedbackControl(order);if(feedback)section.append(feedback);
  if(detail){const dl=el('dl',null,'detail-list');const rows=[['Bestellnummer',String(order.number)],['Status',stateLabel(order.state)],['Adresse',destinationText(order.destination)||'—'],['Bezahlung',order.paid?'Bezahlt':'Offen']];if(order.delivered_at)rows.push(['Zugestellt am',new Date(order.delivered_at).toLocaleString('de-DE')]);for(const [k,v] of rows){const div=el('div');div.append(el('dt',k),el('dd',v));dl.append(div);}section.append(dl);}section.append(mapActions(order));const actions=el('div',null,'order-actions');if(!detail){const b=el('button','Detail ansehen','secondary');b.type='button';b.onclick=()=>openDetail(order.id);actions.append(b);}const next=nextAction(order);if(next){const b=el('button',next.label,'primary');b.type='button';b.onclick=async()=>{b.disabled=true;try{await request('advance',{id:order.id,action:next.action,revision:order.revision});setText('message',next.action==='delivered'?'Zugestellt – im Verlauf sichtbar.':'Status aktualisiert.');ordersSnapshot=null;await loadOrders();if(detail)showView('toursView');}catch(e){setText('message',e.message);b.disabled=false;}};actions.append(b);}section.append(actions);return section;
}
function closeQR(){qrVersion++;if(!activeQR)return;clearTimeout(activeQR.check);clearTimeout(activeQR.expiry);if(activeQR.img&&activeQR.img.remove)activeQR.img.remove();if(activeQR.button)activeQR.button.disabled=false;activeQR=null;}
if(document.addEventListener)document.addEventListener('visibilitychange',()=>{if(document.hidden)closeQR();});
if(window.addEventListener)window.addEventListener('pagehide',closeQR);
function collectionButton(item){
  const b=el('button',null,'primary');b.type='button';
  b.textContent='QR-Zahlung · '+(item.cents!=null?(item.cents/100).toFixed(2).replace('.',',')+' € · ':'')+String(item.id).slice(0,8);
  b.onclick=async()=>{
    if(document.hidden)return;
    closeQR();const version=qrVersion;b.disabled=true;
    const img=el('img');img.alt='QR-Code zur Abholung';
    const qr={button:b,img,item:{id:item.id,cents:item.cents},check:null,expiry:null};
    activeQR=qr;
    try{
      const data=await request('qr',{id:item.id});
      if(version!==qrVersion||activeQR!==qr||document.hidden){if(img.remove)img.remove();return;}
      img.src=data.qr||data.image||'';
      if(b.after)b.after(img);else if(b.parentNode)b.parentNode.append(img);
      qr.expiry=setTimeout(()=>{if(activeQR===qr)closeQR();},30000);
      const schedule=()=>{qr.check=setTimeout(async()=>{await loadOrders();if(activeQR===qr)schedule();},4000);};
      schedule();
    }catch(e){if(activeQR===qr)closeQR();setText('message',e.message);}
  };
  return b;
}
function playTone(name){
  const pattern=preferences?.tones?.[name],Audio=window.AudioContext||window.webkitAudioContext;
  if(!pattern||!Audio)return false;
  try{
    const context=new Audio(),base=context.currentTime;
    for(const note of pattern){
      const start=base+note.delay,oscillator=context.createOscillator(),gain=context.createGain();
      oscillator.type=name==='gong'?'sine':name==='beep'?'square':'triangle';
      oscillator.frequency.setValueAtTime(note.frequency,start);
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(.22,start+.015);
      gain.gain.exponentialRampToValueAtTime(.0001,start+note.duration);
      oscillator.connect(gain);gain.connect(context.destination);
      oscillator.start(start);oscillator.stop(start+note.duration);
    }
    if(context.resume)void context.resume().catch(()=>{});
    setTimeout(()=>{if(context.state!=='closed')void context.close().catch(()=>{});},Math.max(...pattern.map(note=>note.delay+note.duration))*1000+250);
    return true;
  }catch{return false;}
}
function speakNewOrder(order){
  const utteranceType=window.SpeechSynthesisUtterance,synth=window.speechSynthesis;
  if(!utteranceType||!synth)return false;
  try{
    const number=String(order.number??'').replace(/[^0-9]/g,'').slice(0,8);
    const utterance=new utteranceType(number?'Neuer Auftrag, Nummer '+number+'.':'Neuer Auftrag.');
    utterance.lang='de-DE';utterance.rate=1;synth.speak(utterance);
    return true;
  }catch{return false;}
}
function announceNewOrder(order){
  const settings=preferences?.readSettings(currentDriverId);
  if(!settings)return;
  if(settings.soundEnabled)playTone(settings.tone);
  if(settings.speechEnabled)speakNewOrder(order);
}
function watchNewOrders(orders){
  if(!preferences||!currentDriverId)return;
  if(notificationBaselineDriver!==currentDriverId){
    preferences.primeOrders(currentDriverId,orders);
    notificationBaselineDriver=currentDriverId;
    return;
  }
  for(const order of preferences.claimNewOrders(currentDriverId,orders))announceNewOrder(order);
}
function loadProfileSettings(driver){
  currentDriverId=String(driver.id||'');
  setText('profileDriverName',driver.display_name||'');
  if(!preferences||!currentDriverId)return;
  const settings=preferences.readSettings(currentDriverId);
  $('driverTone').value=settings.tone;
  $('driverSoundEnabled').checked=settings.soundEnabled;
  $('driverSpeechEnabled').checked=settings.speechEnabled;
}
function saveProfileSettings(){
  if(!preferences||!currentDriverId)return null;
  return preferences.saveSettings(currentDriverId,{
    tone:$('driverTone').value,
    soundEnabled:$('driverSoundEnabled').checked,
    speechEnabled:$('driverSpeechEnabled').checked
  });
}
function render(){
  const orders=currentOrders,collections=currentCollections;
  setText('activeCount',String(orders.length));setText('paidCount',String(orders.filter(o=>o.paid).length));
  setText('historyCount',String(currentHistory.length));setText('historyBadge',String(currentHistory.length));
  setText('navOrderCount',String(orders.length+collections.length));setText('navHistoryCount',String(currentHistory.length));setText('bellCount',String(orders.length+collections.length));
  const start=$('startOrders');
  if(start&&start.append){start.replaceChildren();if(!orders.length)start.append(el('p','Noch keine Lieferungen zugewiesen.','muted'));for(const order of orders.slice(0,3))start.append(orderCard(order));}
  const list=$('orders');
  if(list&&list.append){const scrollTop=list.scrollTop;list.replaceChildren();for(const item of collections)list.append(collectionButton(item));for(const order of orders)list.append(orderCard(order));if(!orders.length&&!collections.length)list.append(el('p','Noch keine Lieferungen zugewiesen.','muted'));list.scrollTop=scrollTop;}
  const historyList=$('historyList');
  if(historyList&&historyList.append){historyList.replaceChildren();setHidden('historyEmpty',currentHistory.length>0);for(const item of currentHistory){const li=el('li');const when=item.delivered_at?new Date(item.delivered_at).toLocaleString('de-DE'):'';li.append(el('strong','Bestellung '+item.number+' · Zugestellt'));li.append(el('div',[destinationText(item.destination),when,item.paid?'Bezahlt':'Zahlung offen'].filter(Boolean).join(' · ')));const b=el('button','Detail ansehen','secondary');b.type='button';b.onclick=()=>openDetail(item.id,true);li.append(b);historyList.append(li);}}
}
function openDetail(id,fromHistory=false){const order=(fromHistory?currentHistory:currentOrders).find(o=>String(o.id)===String(id))||currentOrders.find(o=>String(o.id)===String(id))||currentHistory.find(o=>String(o.id)===String(id));const box=$('orderDetail');if(box&&box.append){box.replaceChildren();box.append(order?orderCard(order,{detail:true}):el('p','Lieferung nicht gefunden. Bitte neu laden.','muted'));}showView('detailView');}
async function loadOrders(){
  if(!signedIn||ordersLoad)return ordersLoad;
  const work=(async()=>{
    const [ordersData,historyData]=await Promise.all([request('orders'),request('history').catch(()=>({history:currentHistory}))]);
    const orders=Array.isArray(ordersData.orders)?ordersData.orders:[];
    const collections=Array.isArray(ordersData.collections)?ordersData.collections:(Array.isArray(ordersData.openRequests)?ordersData.openRequests:[]);
    const historyRows=Array.isArray(historyData.history)?historyData.history:[];
    watchNewOrders(orders);
    if(activeQR){const still=collections.find(c=>String(c.id)===String(activeQR.item.id));if(!still||still.cents!==activeQR.item.cents)closeQR();}
    const snapshot=JSON.stringify({orders,collections,historyRows});
    currentOrders=orders;currentCollections=collections;currentHistory=historyRows;
    if(snapshot!==ordersSnapshot){ordersSnapshot=snapshot;render();}
  })();
  ordersLoad=work;
  try{await work;}catch(e){closeQR();if(e.status===401){showLogin();setText('message','Bitte erneut anmelden.');}else setText('message',e.message);}
  finally{if(ordersLoad===work)ordersLoad=null;}
}
async function loadLocation(){try{const data=await request('location');const loc=data.location;if(loc){setText('locationSaved','Zuletzt gespeichert: '+Number(loc.latitude).toFixed(5)+', '+Number(loc.longitude).toFixed(5)+' · '+new Date(loc.updated_at).toLocaleString('de-DE'));const map=$('locationMap');if(map)map.href='https://www.openstreetmap.org/?mlat='+loc.latitude+'&mlon='+loc.longitude+'#map=16/'+loc.latitude+'/'+loc.longitude;}}catch{}}
function startRefresh(){if(refreshTimer!=null)return;refreshTimer=setInterval(()=>{if(signedIn&&!document.hidden&&!activeQR)void loadOrders();},10000);}
function stopRefresh(){if(refreshTimer!=null){clearInterval(refreshTimer);refreshTimer=null;}}
function showDriver(data){authVersion++;signedIn=true;currentDriverId=String(data.id||'');loadProfileSettings(data);if(validBusiness(data.restaurant_id)){$('signIn').elements.restaurantId.value=data.restaurant_id;rememberBusiness(data.restaurant_id);}if(data.email)$('signIn').elements.email.value=data.email;setText('driverName',data.display_name||'');const fromHash={'#touren':'toursView','#verlauf':'historyView','#standort':'locationView','#profil':'profileView'}[location.hash];showView(fromHash||'dashboard');startRefresh();void loadOrders();void loadLocation();}
async function submitForm(form,run){const button=form.querySelector('button[type=submit]');if(button?.disabled)return;const version=++authVersion;if(button)button.disabled=true;setText('message','Wird geprüft …');try{await run(version);}catch(e){if(version===authVersion)setText('message',e.code?e.code+' '+e.message:e.message);}finally{if(button)button.disabled=false;}}
document.querySelectorAll('.toggle-password').forEach(btn=>btn.addEventListener('click',()=>{const input=$(btn.dataset.target);if(!input)return;const show=input.type==='password';input.type=show?'text':'password';btn.textContent=show?'🙈':'👁';if(btn.setAttribute){btn.setAttribute('aria-pressed',String(show));btn.setAttribute('aria-label',show?'Passwort verbergen':'Passwort anzeigen');}}));
document.querySelectorAll('.bottom-bar button').forEach(btn=>{btn.onclick=()=>{showView(btn.dataset.view);if(btn.dataset.view==='historyView'||btn.dataset.view==='toursView')void loadOrders();if(btn.dataset.view==='locationView')void loadLocation();};});
on('bellBtn',async()=>{try{if(typeof Notification!=='undefined'&&Notification.permission==='default')await Notification.requestPermission();}catch{}showView('toursView');void loadOrders();});
on('detailBack',()=>showView('toursView'));
if($('driverTone'))$('driverTone').onchange=()=>{const settings=saveProfileSettings();if(settings&&!playTone(settings.tone))setText('message','Tonvorschau wird von diesem Gerät nicht unterstützt.');};
on('previewDriverTone','click',()=>{if(!playTone($('driverTone').value))setText('message','Tonvorschau wird von diesem Gerät nicht unterstützt.');});
if($('driverSoundEnabled'))$('driverSoundEnabled').onchange=saveProfileSettings;
if($('driverSpeechEnabled'))$('driverSpeechEnabled').onchange=saveProfileSettings;
on('logout',async()=>{try{await request('logout',{});}catch{}currentOrders=[];currentCollections=[];currentHistory=[];ordersSnapshot=null;showLogin();setText('message','Abgemeldet.');});
$('signIn').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;void submitForm(form,async version=>{const b=Object.fromEntries(new FormData(form));const result=await request('login',{restaurantId:String(b.restaurantId).trim(),email:String(b.email).trim(),password:b.password});if(version!==authVersion)return;const data=await request('session');if(version!==authVersion)return;if(String(data.id)!==String(result.driverId)||String(data.restaurant_id)!==String(result.restaurantId))throw Error('Sitzung nicht verfügbar. Bitte erneut anmelden.');rememberBusiness(result.restaurantId||String(b.restaurantId).trim());showDriver({...data,email:result.email||data.email});setText('message','');});};
on('forgot',async()=>{const form=$('signIn');const restaurantId=form.elements.restaurantId.value.trim(),email=form.elements.email.value.trim();if(!restaurantId||!email){setText('message','Bitte Betriebskennung und E-Mail eintragen, dann Passwort vergessen tippen.');return;}const btn=$('forgot');btn.disabled=true;try{const data=await request('password-reset',{restaurantId,email});setText('message',data.message||'Wenn der Zugang existiert, wurde ein Link zum Passwort-Setzen per E-Mail gesendet.');}catch(e){setText('message',e.message);}finally{btn.disabled=false;}});
$('activate').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;void submitForm(form,async version=>{if(!link)return;const cancel=$('cancelLink');if(cancel)cancel.disabled=true;try{const result=await request('redeem-link',{...link,password:$('newPassword').value});if(version!==authVersion)return;if(result.needsPassword){setText('message',result.message||'Bitte Passwort setzen.');return;}let data;try{data=await request('session');}catch{throw Error('Sitzung nicht verfügbar. Bitte erneut anmelden.');}if(version!==authVersion)return;if(String(data.id)!==String(result.driverId)||String(data.restaurant_id)!==String(result.restaurantId))throw Error('Sitzung nicht verfügbar. Bitte erneut anmelden.');clearLink();showDriver({...data,email:result.email||data.email});setText('message','Passwort gesetzt. Du bist angemeldet.');}finally{if(cancel)cancel.disabled=false;}});};
on('cancelLink',()=>{clearLink();showLogin();setText('message','');});
on('locateBtn',()=>{const status=$('locationStatus');if(!navigator.geolocation){if(status)status.textContent='Standort wird von diesem Gerät/Browser nicht unterstützt.';return;}const btn=$('locateBtn');btn.disabled=true;if(status)status.textContent='Standort wird ermittelt …';navigator.geolocation.getCurrentPosition(async position=>{const {latitude,longitude,accuracy}=position.coords;if(status)status.textContent='Standort: '+latitude.toFixed(5)+', '+longitude.toFixed(5)+(accuracy?' (±'+Math.round(accuracy)+' m)':'');const map=$('locationMap');if(map)map.href='https://www.openstreetmap.org/?mlat='+latitude+'&mlon='+longitude+'#map=16/'+latitude+'/'+longitude;try{const data=await request('location',{latitude,longitude,accuracy});setText('locationSaved','Für den Betrieb gespeichert: '+new Date(data.location.updated_at).toLocaleString('de-DE'));}catch(e){setText('locationSaved','Standort konnte nicht gespeichert werden: '+e.message);}btn.disabled=false;},error=>{if(status)status.textContent='Standort nicht verfügbar (Fehlercode '+error.code+'). Bitte Standortfreigabe prüfen.';btn.disabled=false;},{enableHighAccuracy:true,timeout:10000,maximumAge:60000});});
(async()=>{const remembered=rememberedBusiness();if(remembered)$('signIn').elements.restaurantId.value=remembered;link=parseLink();if(link){showActivation();return;}const version=authVersion;try{const data=await request('session');if(version===authVersion)showDriver(data);}catch{if(version===authVersion)showLogin();}})();
