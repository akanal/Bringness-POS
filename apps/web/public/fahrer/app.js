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
let link=null,authVersion=0,ordersLoad=null,refreshTimer=null,activeQR=null,qrVersion=0,ordersSnapshot=null,currentOrders=[],currentCollections=[],currentHistory=[],currentDriverId='',notificationBaselineDriver='',signedIn=false,signalContext=null;
const preferences=window.BringnessDriverPreferences;
const views=['dashboard','toursView','historyView','locationView','detailView','profileView','signalView','navigationView'];
let tourOrigin=null,manualTourOrder=[],tourOriginAt=0;
let speechQueue=Promise.resolve(),navigationState=null,detailOrderId=null,scheduleLoadVersion=0;
function stopNavigationResources(){
 if(navigationState?.watchId!=null&&navigator.geolocation)navigator.geolocation.clearWatch(navigationState.watchId);
 if(navigationState?.wake?.release)navigationState.wake.release().catch(()=>{});
 navigationState=null;
}
function showView(id,historyMode='push'){if(id!=='navigationView'&&navigationState)stopNavigationResources();for(const v of views)setHidden(v,v!==id);setHidden('login',true);setHidden('activation',true);setHidden('bottomBar',!signedIn);setHidden('bellBtn',!signedIn);document.querySelectorAll('.bottom-bar button').forEach(b=>{const selected=b.dataset.view===id||(id==='detailView'&&b.dataset.view==='toursView')||(id==='navigationView'&&b.dataset.view==='locationView');if(b.classList)b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});const hash={dashboard:'#start',toursView:'#touren',historyView:'#verlauf',locationView:'#standort',detailView:'#detail',profileView:'#profil',signalView:'#signale',navigationView:'#navigation'}[id];if(hash&&location.hash!==hash&&typeof history!=='undefined'){if(historyMode==='push'&&history.pushState)history.pushState(null,'',hash);else if(historyMode==='replace'&&history.replaceState)history.replaceState(null,'',hash);}if(window.scrollTo)window.scrollTo(0,0);if(signedIn&&id==='toursView')void refreshTourLocation(false);if(signedIn&&id==='profileView'){void loadSchedules();void loadPasskeyStatus();}}
function showLogin(){authVersion++;tourOrigin=null;manualTourOrder=[];tourOriginAt=0;setText('profileDriverName','');setText('profileEmail','–');setText('profileBusiness','–');setText('profileActionStatus','');$('driverSchedule')?.replaceChildren();$('driverAttendance')?.replaceChildren();$('passkeyDevices')?.replaceChildren();detailOrderId=null;signedIn=false;pushRegistered=false;currentOrders=[];currentCollections=[];currentHistory=[];ordersSnapshot=null;currentDriverId='';notificationBaselineDriver='';stopRefresh();closeQR();stopNavigationResources();for(const v of views)setHidden(v,true);setHidden('activation',true);setHidden('login',false);setHidden('bottomBar',true);setHidden('bellBtn',true);}
function showActivation(){signedIn=false;stopRefresh();stopNavigationResources();for(const v of views)setHidden(v,true);setHidden('login',true);setHidden('activation',false);setHidden('bottomBar',true);setHidden('bellBtn',true);}
async function request(action,body){const response=await fetch('/api/v1/driver/'+action,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const data=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(Error(data.error||'Fahrerzugang nicht verfügbar.'),{status:response.status,code:data.code});return data;}
function base64UrlToBuffer(value){
 const base=String(value).replace(/-/g,'+').replace(/_/g,'/');
 const padded=base.padEnd(Math.ceil(base.length/4)*4,'=');
 const bytes=Uint8Array.from(atob(padded),character=>character.charCodeAt(0));
 return bytes.buffer;
}
function bufferToBase64Url(value){
 const bytes=new Uint8Array(value);
 let binary='';
 for(const byte of bytes)binary+=String.fromCharCode(byte);
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function preparePublicKeyOptions(options){
 const publicKey={...options,challenge:base64UrlToBuffer(options.challenge)};
 if(publicKey.user?.id)publicKey.user={...publicKey.user,id:base64UrlToBuffer(publicKey.user.id)};
 if(Array.isArray(publicKey.excludeCredentials))publicKey.excludeCredentials=publicKey.excludeCredentials.map(item=>({...item,id:base64UrlToBuffer(item.id)}));
 if(Array.isArray(publicKey.allowCredentials))publicKey.allowCredentials=publicKey.allowCredentials.map(item=>({...item,id:base64UrlToBuffer(item.id)}));
 return publicKey;
}
function registrationResponseJSON(credential){
 const response=credential.response;
 return{id:credential.id,rawId:bufferToBase64Url(credential.rawId),type:credential.type,
  response:{attestationObject:bufferToBase64Url(response.attestationObject),clientDataJSON:bufferToBase64Url(response.clientDataJSON),transports:typeof response.getTransports==='function'?response.getTransports():[]},
  clientExtensionResults:credential.getClientExtensionResults?credential.getClientExtensionResults():{}};
}
function authenticationResponseJSON(credential){
 const response=credential.response;
 return{id:credential.id,rawId:bufferToBase64Url(credential.rawId),type:credential.type,
  response:{authenticatorData:bufferToBase64Url(response.authenticatorData),clientDataJSON:bufferToBase64Url(response.clientDataJSON),signature:bufferToBase64Url(response.signature),userHandle:response.userHandle?bufferToBase64Url(response.userHandle):null},
  clientExtensionResults:credential.getClientExtensionResults?credential.getClientExtensionResults():{}};
}
function parseLink(){const params=new URLSearchParams(location.hash.replace(/^#/,''));const token=params.get('activate')||params.get('login');return token?{kind:params.has('activate')?'activate':'login',token}:null;}
function clearLink(){link=null;if(typeof history!=='undefined'&&history.replaceState)history.replaceState(null,'',location.pathname+(location.search||''));}
const destinationText=d=>{if(Array.isArray(d))return d.filter(Boolean).join(', ');if(d&&typeof d==='object')return [d.recipient,d.street,[d.postcode,d.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');return '';};
const addressText=d=>Array.isArray(d)?[d[1],d[2],d[3]].filter(Boolean).join(', '):d&&typeof d==='object'?[d.street,d.postcode,d.city].filter(Boolean).join(', '):'';
const stateLabel=s=>({available:'Verfügbar',assigned:'Zugewiesen',accepted:'Angenommen',dispatched:'Unterwegs',collected:'Abgeholt',delivered:'Zugestellt',open:'Offen'}[s]||s||'');
const nextAction=o=>o.state==='available'?{label:'Annehmen',action:'claim'}:o.state==='assigned'?{label:'Annehmen',action:'accepted'}:o.state==='accepted'&&o.ready!==false?{label:'Abgeholt – unterwegs',action:'dispatched'}:['dispatched','collected'].includes(o.state)?{label:'Zugestellt',action:'delivered'}:null;
function el(tag,text,className){const n=document.createElement?document.createElement(tag):{append(){},replaceChildren(){}};if(text!=null)n.textContent=text;if(className)n.className=className;return n;}
function mapActions(order){const destination=destinationText(order.destination);const box=el('div',null,'order-actions');if(!destination||!['dispatched','collected'].includes(order.state))return box;const encoded=encodeURIComponent(addressText(order.destination));const route=el('button','🧭 Navigation starten','primary');route.type='button';route.onclick=()=>startNavigation(order);const map=el('a','🗺 Karte','secondary map-link');map.href='https://www.openstreetmap.org/search?query='+encoded;map.target='_blank';map.rel='noopener noreferrer';box.append(route,map);return box;}
async function calculateDriverRoute(order,origin){
 const result=await request('route',{orderId:order.id,origin});
 if(!result.route?.geometry?.coordinates?.length)throw Error('Keine Route zum Ziel gefunden.');
 return result.route;
}
function routeGeometryDistance(point,route){
 let minimum=Infinity;
 for(const coordinate of route.geometry.coordinates){
  minimum=Math.min(minimum,window.BringnessDriverNavigation.haversine(point,{latitude:Number(coordinate[1]),longitude:Number(coordinate[0])}));
 }
 return minimum;
}
function routeRemainingDistance(point,route){
 const coordinates=route?.geometry?.coordinates;
 if(!Array.isArray(coordinates)||coordinates.length<2)return null;
 let nearestIndex=0,nearest=Infinity;
 for(let i=0;i<coordinates.length;i++){
  const distance=window.BringnessDriverNavigation.haversine(point,{latitude:Number(coordinates[i][1]),longitude:Number(coordinates[i][0])});
  if(distance<nearest){nearest=distance;nearestIndex=i;}
 }
 let remaining=nearest;
 for(let i=nearestIndex;i<coordinates.length-1;i++){
  remaining+=window.BringnessDriverNavigation.haversine(
   {latitude:Number(coordinates[i][1]),longitude:Number(coordinates[i][0])},
   {latitude:Number(coordinates[i+1][1]),longitude:Number(coordinates[i+1][0])});
 }
 return remaining;
}
function navigationFallbackUrls(address){
 const encoded=encodeURIComponent(address);
 return{google:'https://www.google.com/maps/dir/?api=1&destination='+encoded+'&travelmode=driving',apple:'https://maps.apple.com/?daddr='+encoded+'&dirflg=d'};
}
function updateNavigationMap(position,target,force=false){
 const map=$('navigationMap'),state=navigationState,nav=window.BringnessDriverNavigation;
 if(!map||!state||!nav.validPoint(target)||!nav.validPoint(position))return;
 const route=state.route,points=(route?.geometry?.coordinates||[]).map(([longitude,latitude])=>({longitude,latitude}));
 const width=Math.max(280,map.clientWidth||320),height=map.clientHeight||320;
 if(force||state.mapRoute!==route||!state.mapFit){
  const fit=nav.fitRoute([position,target,...points],width,height);state.mapFit=fit;state.mapRoute=route;
  map.replaceChildren();
  const tiles=el('div',null,'route-tiles'),n=2**fit.zoom;
  for(let y=Math.max(0,Math.floor(fit.y/256));y<=Math.min(n-1,Math.floor((fit.y+height)/256));y++)for(let x=Math.floor(fit.x/256);x<=Math.floor((fit.x+width)/256);x++){
   const img=el('img');img.alt='';img.draggable=false;img.referrerPolicy='strict-origin-when-cross-origin';img.src='https://tile.openstreetmap.org/'+fit.zoom+'/'+((x%n+n)%n)+'/'+y+'.png';img.style.left=(x*256-fit.x)+'px';img.style.top=(y*256-fit.y)+'px';tiles.append(img);
  }
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 '+width+' '+height);svg.setAttribute('class','route-overlay');svg.setAttribute('aria-hidden','true');
  const pixel=p=>{const q=nav.project(p,fit.zoom);return [q.x-fit.x,q.y-fit.y];};
  if(points.length){const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');line.setAttribute('points',points.map(p=>pixel(p).join(',')).join(' '));line.setAttribute('class','route-line');svg.append(line);}
  for(const [name,point] of [['target',target],['position',position]]){const marker=document.createElementNS('http://www.w3.org/2000/svg','circle');const [x,y]=pixel(point);marker.setAttribute('cx',x);marker.setAttribute('cy',y);marker.setAttribute('r','8');marker.setAttribute('class','route-'+name);svg.append(marker);if(name==='position')state.mapMarker=marker;}
  const attribution=el('a','© OpenStreetMap-Mitwirkende','route-attribution');attribution.href='https://www.openstreetmap.org/copyright';attribution.target='_blank';attribution.rel='noopener noreferrer';
  map.append(tiles,svg,attribution);
 }else if(state.mapMarker){const q=nav.project(position,state.mapFit.zoom);state.mapMarker.setAttribute('cx',q.x-state.mapFit.x);state.mapMarker.setAttribute('cy',q.y-state.mapFit.y);}
}
async function enqueueNavigationSpeech(text){
 const settings=preferences?.readSettings(currentDriverId);
 if(!settings?.navigationSpeechEnabled)return;
 await queueSpeech(text);
}
async function recalculateNavigationRoute(say=true){
 if(!navigationState||!navigationState.current||navigationState.calculating)return;
 const state=navigationState;state.calculating=true;
 try{
  const route=await calculateDriverRoute(state.order,state.current);if(navigationState!==state)return;state.route=route;updateNavigationMap(state.current,state.target);
  navigationState.lastRecalc=Date.now();navigationState.stepIndex=0;
  setText('navigationStatus',say?'Route wird neu berechnet.':'Route aktualisiert.');
  if(say)await enqueueNavigationSpeech('Route wird neu berechnet');
 }catch(error){if(navigationState===state)setText('navigationStatus','Keine Route verfügbar. '+error.message);}
 finally{state.calculating=false;}
}
function stopNavigation(){
 if(navigationState?.watchId!=null&&navigator.geolocation)navigator.geolocation.clearWatch(navigationState.watchId);
 if(navigationState?.wake&&navigationState.wake.release)navigationState.wake.release().catch(()=>{});
 navigationState=null;
 showView('toursView');
}
async function startNavigation(order){
 if(!order)return;
 const destination=destinationText(order.destination);
 if(!destination){setText('message','Für diese Lieferung ist keine Zieladresse hinterlegt.');return;}
 navigationState={order,destination,target:null,current:null,watchId:null,route:null,wake:null,announced:new Set(),lastRecalc:0,rerouteAt:0,stepIndex:0};
 const state=navigationState;setHidden('navigationArrived',true);setText('navigationRemaining','–');setText('navigationEta','–');setText('navigationTarget',destination);setText('navigationInstruction','Route wird berechnet …');setText('navigationStatus','Adresse wird auf der Karte gesucht …');
 showView('navigationView');
 const settings=preferences?.readSettings(currentDriverId);
 if($('navigationSpeechToggle')){$('navigationSpeechToggle').textContent=settings?.navigationSpeechEnabled?'Sprachansage an':'Sprachansage aus';$('navigationSpeechToggle').setAttribute('aria-pressed',String(settings?.navigationSpeechEnabled!==false));}
 try{if(navigator.wakeLock?.request){const wake=await navigator.wakeLock.request('screen').catch(()=>null);if(navigationState!==state){await wake?.release?.();return;}state.wake=wake;}}catch{}
 if(navigationState!==state)return;
 try{
  const target=window.BringnessDriverNavigation.validPoint(order.destinationPoint)?order.destinationPoint:(await request('route',{orderId:order.id})).target;
  if(navigationState!==state)return;
  if(!target){setText('navigationStatus','Zieladresse konnte nicht eindeutig gefunden werden. Nutze die Karten-App.');return;}
  navigationState.target=target;updateNavigationMap(target,target);
  if(!navigator.geolocation){setText('navigationStatus','GPS wird von diesem Browser nicht unterstützt. Nutze die Karten-App.');return;}
  navigationState.watchId=navigator.geolocation.watchPosition(async position=>{
   if(navigationState!==state)return;
   const coords={latitude:Number(position.coords.latitude),longitude:Number(position.coords.longitude)};
   if(!Number.isFinite(coords.latitude)||!Number.isFinite(coords.longitude))return;
   navigationState.current=coords;
   if(!position.coords.accuracy||position.coords.accuracy<=100)setTourOrigin(coords);
   updateNavigationMap(coords,target);
   if(position.coords.accuracy&&position.coords.accuracy>100){setText('navigationStatus','GPS ist ungenau (±'+Math.round(position.coords.accuracy)+' m). Bitte Standort prüfen.');return;}
   if(!navigationState.route){await recalculateNavigationRoute(false);if(navigationState===state&&state.route)await enqueueNavigationSpeech('Navigation startet');}
   if(navigationState!==state)return;const route=navigationState.route;if(!route)return;
   const remainingToTarget=window.BringnessDriverNavigation.haversine(coords,target);
   if(remainingToTarget<=60){
    setText('navigationInstruction','Sie haben Ihr Ziel erreicht');setText('navigationDistance','Am Ziel');setText('navigationRemaining','0 m');$('navigationArrived').hidden=false;
    const key='arrived';
    if(!navigationState.announced.has(key)){navigationState.announced.add(key);await enqueueNavigationSpeech('Sie haben Ihr Ziel erreicht');}
    return;
   }
   const deviation=routeGeometryDistance(coords,route);
   if(window.BringnessDriverNavigation.routeDeviation(deviation)&&Date.now()-navigationState.lastRecalc>15000&&Date.now()>navigationState.rerouteAt){navigationState.rerouteAt=Date.now()+30000;await recalculateNavigationRoute(true);if(navigationState!==state)return;}
   const steps=(route.legs||[]).flatMap(leg=>leg.steps||[]);
   let next=null,nextIndex=-1;
   const startIndex=Math.max(0,Number(navigationState.stepIndex)||0);
   for(let i=startIndex;i<steps.length;i++){
    const location=steps[i]?.maneuver?.location;
    if(!location)continue;
    const distance=window.BringnessDriverNavigation.haversine(coords,{latitude:Number(location[1]),longitude:Number(location[0])});
    if(distance<=35&&i===startIndex){navigationState.stepIndex=i+1;continue;}
    if(distance>35){next=steps[i];nextIndex=i;break;}
   }
   if(!next){setText('navigationInstruction','Weiter zum Ziel');setText('navigationDistance','');}else{
    const location=next.maneuver.location,distance=window.BringnessDriverNavigation.haversine(coords,{latitude:Number(location[1]),longitude:Number(location[0])});
    const direction=window.BringnessDriverNavigation.maneuverDirection(next.maneuver.type,next.maneuver.modifier);
    const street=next.name||next.maneuver?.name||'';
    setText('navigationArrow',window.BringnessDriverNavigation.maneuverArrow(direction));setText('navigationInstruction',window.BringnessDriverNavigation.maneuverSentence(direction,distance,street,false));setText('navigationDistance',window.BringnessDriverNavigation.roundedDistance(distance)+(street?' · '+street:''));
    const sentence=window.BringnessDriverNavigation.maneuverAnnouncement({distanceMeters:distance,direction,street,announcedSteps:navigationState.announced,stepKey:String(nextIndex)+':'+String(next.maneuver.location.join(',')),arrived:false});
    if(sentence)await enqueueNavigationSpeech(sentence);
   }
   const remaining=routeRemainingDistance(coords,route);
   if(remaining!=null)setText('navigationRemaining',window.BringnessDriverNavigation.roundedDistance(Math.max(0,remaining)));
   const eta=new Date(Date.now()+Math.max(0,route.duration)*1000);
   setText('navigationEta',eta.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}));
  },error=>{
   if(!navigationState)return;
   const text=error.code===1?'GPS-Zugriff wurde verweigert. Bitte Standortfreigabe erlauben.':error.code===3?'GPS-Antwort dauert zu lange. Bitte Position prüfen.':'GPS-Position ist nicht verfügbar.';
   setText('navigationStatus',text);
  },{enableHighAccuracy:true,timeout:15000,maximumAge:3000});
 }catch(error){setText('navigationStatus','Navigation konnte nicht gestartet werden: '+error.message);}
}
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
  const section=el('section',null,'card');section.append(el('h2','Bestellung '+order.number+(order.test?' · Test':'')));section.append(el('p',destinationText(order.destination)||(order.state==='available'?'Lieferadresse nach Annahme sichtbar.':'Adresse nicht hinterlegt')));section.append(el('p','Status: '+stateLabel(order.state)));if(order.state!=='available'&&window.BringnessDriverNavigation?.validPoint(tourOrigin)&&window.BringnessDriverNavigation.validPoint(order.destinationPoint))section.append(el('p',window.BringnessDriverNavigation.roundedDistance(window.BringnessDriverNavigation.haversine(tourOrigin,order.destinationPoint))+' Luftlinie','muted'));section.append(el('p',order.test?'✅ Testzahlung – keine Abbuchung, kein Geld kassieren':order.paid?'✅ Bezahlt – kein Geld kassieren':'💶 Zahlung offen – an der Tür kassieren'));if(order.ready===false)section.append(el('p','Noch nicht abholbereit.'));
  const feedback=feedbackControl(order);if(feedback)section.append(feedback);
  if(detail){const dl=el('dl',null,'detail-list');const rows=[['Bestellnummer',String(order.number)],['Status',stateLabel(order.state)],['Adresse',destinationText(order.destination)||'—'],['Bezahlung',order.test?'Bezahlt (Test) – keine Abbuchung':order.paid?'Bezahlt':'Offen']];if(order.delivered_at)rows.push(['Zugestellt am',new Date(order.delivered_at).toLocaleString('de-DE')]);for(const [k,v] of rows){const div=el('div');div.append(el('dt',k),el('dd',v));dl.append(div);}section.append(dl);}section.append(mapActions(order));const actions=el('div',null,'order-actions');if(!detail&&order.state!=='available'){const b=el('button','Detail ansehen','secondary');b.type='button';b.onclick=()=>openDetail(order.id);actions.append(b);}const next=nextAction(order);if(next){const b=el('button',next.label,'primary');  b.type='button';b.onclick=async()=>{b.disabled=true;try{await (next.action==='claim'?request('claim',{orderId:order.id}):request('advance',{orderId:order.id,state:next.action,revision:order.revision}));setText('message',next.action==='delivered'?'Zugestellt – im Verlauf sichtbar.':'Status aktualisiert.');const tourSettings=preferences?.readSettings(currentDriverId);if(tourSettings?.tourTone)void playTone(tourSettings.tourTone,tourSettings.volume);ordersSnapshot=null;await refreshOrdersAfterAction();if(detail)showView('toursView');}catch(e){setText('message',e.message);b.disabled=false;}};actions.append(b);}if(!detail&&order.state!=='available'&&currentOrders.filter(o=>o.state!=='available').length>1){const first=el('button','Als Nächstes liefern','secondary');first.type='button';first.onclick=()=>{manualTourOrder=[order.id,...sortedOrders().filter(o=>o.state!=='available'&&o.id!==order.id).map(o=>o.id)];render();};actions.append(first);}section.append(actions);return section;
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
async function unlockSignalAudio(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return false;
  try{
    if(!signalContext||signalContext.state==='closed')signalContext=new Audio();
    if(signalContext.state==='suspended'&&typeof signalContext.resume==='function')await signalContext.resume();
    if(signalContext.state==='suspended')return false;
    return true;
  }catch{return false;}
}
if(document.addEventListener)document.addEventListener('pointerdown',()=>{if(signedIn)void unlockSignalAudio();},{passive:true});
async function playTone(name,volumeOverride){
  const pattern=preferences?.tones?.[name];
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!pattern||!Audio)return false;
  try{
    if(!signalContext||signalContext.state==='closed')signalContext=new Audio();
    if(signalContext.state==='suspended'&&typeof signalContext.resume==='function')await signalContext.resume();
    if(signalContext.state==='suspended')return false;
    const settings=preferences?.readSettings(currentDriverId)||{};
    const rawVolume=volumeOverride??settings.volume??80;
    const volume=Math.max(0,Math.min(100,Number(rawVolume)||0))/100;
    const context=signalContext,base=context.currentTime;
    for(const note of pattern){
      const start=base+note.delay,oscillator=context.createOscillator(),gain=context.createGain();
      oscillator.type=name==='gong'?'sine':name==='beep'?'square':'triangle';
      oscillator.frequency.setValueAtTime(note.frequency,start);
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(volume>0?.22*volume:.0001,start+.015);
      gain.gain.exponentialRampToValueAtTime(.0001,start+note.duration);
      oscillator.connect(gain);gain.connect(context.destination);
      oscillator.start(start);oscillator.stop(start+note.duration);
    }
    await new Promise(resolve=>setTimeout(resolve,Math.max(...pattern.map(note=>(note.delay+note.duration)*1000))+100));
    return true;
  }catch(error){
    setText('signalFeedback','Ton konnte nicht abgespielt werden: '+(error?.message||'Audiowiedergabe blockiert.'));
    return false;
  }
}
async function speakText(text){
  const utteranceType=window.SpeechSynthesisUtterance,synth=window.speechSynthesis;
  if(!utteranceType||!synth)throw Error('Sprachansage wird von diesem Browser nicht unterstützt.');
  await unlockSignalAudio();
  return await new Promise((resolve,reject)=>{
    try{
      const utterance=new utteranceType(text);
      utterance.lang='de-DE';utterance.rate=.95;utterance.pitch=1;
      if(typeof synth.getVoices==='function'){
        const voices=synth.getVoices()||[],voice=voices.find(v=>/^de(-|_)|^de$/i.test(v.lang))||voices.find(v=>String(v.lang).toLowerCase().startsWith('de'));
        if(voice)utterance.voice=voice;
      }
      utterance.onend=()=>resolve(true);
      utterance.onerror=event=>reject(Error(event?.error==='synthesis-unavailable'?'Sprachansage ist derzeit nicht verfügbar.':'Sprachansage konnte nicht ausgegeben werden.'));
      synth.speak(utterance);
    }catch(error){reject(error);}
  });
}
function queueSpeech(text){
  speechQueue=speechQueue.catch(()=>{}).then(()=>speakText(text)).catch(error=>{
    setText('signalFeedback','Sprachansage konnte nicht ausgegeben werden: '+error.message);
  });
  return speechQueue;
}
async function speakNewOrder(order){
  const number=String(order.number??'').replace(/[^0-9]/g,'').slice(0,8);
  await queueSpeech(number?'Sie haben eine Bestellung. Nummer '+number+'.':'Sie haben eine Bestellung.');
  return true;
}
async function announceNewOrder(order){
  const settings=preferences?.readSettings(currentDriverId);
  if(!settings)return;
  setText('message',order.test?'Neue Testbestellung – keine Abbuchung.':'Neue Lieferbestellung eingegangen.');
  if(settings.soundEnabled){
    const ok=await playTone(settings.tone,settings.volume);
    if(!ok)setText('signalFeedback','Auftragston konnte nicht abgespielt werden; die Sprachansage wird geprüft.');
  }
  if(settings.speechEnabled){
    try{await speakNewOrder(order);}catch(error){setText('signalFeedback','Sprachansage konnte nicht ausgegeben werden: '+error.message);}
  }
}
async function watchNewOrders(orders){
  if(!preferences||!currentDriverId)return;
  if(notificationBaselineDriver!==currentDriverId){
    notificationBaselineDriver=currentDriverId;
  }
  const claim=preferences.claimNewOrdersShared||preferences.claimNewOrders;
  const fresh=await claim.call(preferences,currentDriverId,orders);
  for(const order of fresh||[])await announceNewOrder(order);
}
function loadProfileSettings(driver){
  currentDriverId=String(driver.id||'');
  setText('profileDriverName',driver.display_name||'');
  setText('profileEmail',driver.email||'–');
  setText('profileBusiness',driver.restaurant_id||'–');
  setText('profileActionStatus','');
  if($('driverReportMonth')&&!$('driverReportMonth').value)$('driverReportMonth').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit'}).format(new Date());
  const health=$('driverHealthStatus');
  if(health){
    health.value='gesund';
    try{const saved=localStorage.getItem('bringness-driver-health:'+currentDriverId);if(['gesund','krankschreibung','urlaub'].includes(saved))health.value=saved;}catch{}
  }
  const summary=preferences?.readRatingSummary?.(currentDriverId);
  if(summary)setText('profileRating',summary.total?summary.good+' positive / '+summary.bad+' negative Rückmeldungen':'Noch keine Rückmeldungen.');
  refreshPushStatus();
  if(!preferences||!currentDriverId)return;
  const settings=preferences.readSettings(currentDriverId);
  $('driverTone').value=settings.tone;
  $('driverTourTone').value=settings.tourTone||'ring';
  $('driverSoundEnabled').checked=settings.soundEnabled;
  $('driverSpeechEnabled').checked=settings.speechEnabled;
  if($('navigationSpeechEnabled'))$('navigationSpeechEnabled').checked=settings.navigationSpeechEnabled!==false;
  $('driverVolume').value=String(settings.volume);
  setText('driverVolumeLabel',settings.volume+'%');
}
function saveProfileSettings(){
  if(!preferences||!currentDriverId)return null;
  return preferences.saveSettings(currentDriverId,{
    tone:$('driverTone').value,
    tourTone:$('driverTourTone').value,
    soundEnabled:$('driverSoundEnabled').checked,
    speechEnabled:$('driverSpeechEnabled').checked,
    navigationSpeechEnabled:$('navigationSpeechEnabled')?$('navigationSpeechEnabled').checked:true,
    volume:Number($('driverVolume').value)
  });
}
let pushRegistered=false;
function refreshPushStatus(){
 const status=$('pushStatus');if(!status)return;
 if(typeof Notification==='undefined'){status.textContent='Benachrichtigungen werden von diesem Browser nicht unterstützt.';return;}
 status.textContent=Notification.permission==='granted'?(pushRegistered?'Push aktiv – auch bei gesperrtem Display, sofern das Gerät Benachrichtigungen erlaubt.':'Benachrichtigungen erlaubt – bitte Push aktivieren.'):Notification.permission==='denied'?'Benachrichtigungen sind im Browser blockiert.':'Benachrichtigungen sind noch nicht erlaubt.';
}
async function enableDriverPush(ask=false){
 if(!signedIn||typeof Notification==='undefined'||!navigator.serviceWorker||!window.PushManager){if(ask)setText('pushStatus','Push wird von diesem Gerät nicht unterstützt. Die geöffnete App meldet neue Lieferungen.');return;}
 try{
  if(ask&&Notification.permission==='default')await Notification.requestPermission();
  if(Notification.permission!=='granted'){refreshPushStatus();return;}
  const identity=authVersion;
  const config=await request('push-config');if(!config.publicKey)throw Error('Push auf dem Server nicht verfügbar.');
  const registration=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('App wird noch installiert. Bitte erneut versuchen.')),8000))]);
  if(!registration?.active)throw Error('Bitte die App vollständig laden und erneut versuchen.');
  let sub=await registration.pushManager.getSubscription();
  if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:base64UrlToBuffer(config.publicKey)});
  if(!signedIn||identity!==authVersion)return;
  await request('push-subscribe',{subscription:sub.toJSON()});
  if(!signedIn||identity!==authVersion)return;pushRegistered=true;refreshPushStatus();
 }catch(error){pushRegistered=false;setText('pushStatus','Push nicht aktiv: '+error.message+' Die geöffnete App meldet neue Aufträge weiterhin.');}
}

async function loadPasskeyStatus(){
 const status=$('passkeyStatus'),host=$('passkeyDevices');
 if(!signedIn||!status||!host)return;
 const identity=authVersion,driverId=currentDriverId,stillCurrent=()=>signedIn&&identity===authVersion&&driverId===currentDriverId;
 if(!window.PublicKeyCredential){status.textContent='Fingerabdruck/Gesicht wird von diesem Browser nicht unterstützt. Passwort-Anmeldung bleibt verfügbar.';$('setupPasskey').disabled=true;host.replaceChildren();return;}
 try{
  const available=typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable==='function'?await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable():false;
  if(!stillCurrent())return;
  if(!available){status.textContent='Dieses Gerät bietet keinen verifizierbaren Fingerabdruck/Gesichts-Anmeldung. Passwort-Anmeldung bleibt verfügbar.';$('setupPasskey').disabled=true;}
  else status.textContent='Fingerabdruck/Gesicht kann als sichere Geräteanmeldung eingerichtet werden.';
  const data=await request('passkey-status');
  if(!stillCurrent())return;
  host.replaceChildren();
  for(const device of data.devices||[]){
   const row=el('div',null,'passkey-device');
   row.append(el('strong',device.device_name||'Dieses Gerät'));
   const revoke=el('button','Gerät entfernen','secondary');
   revoke.type='button';revoke.onclick=async()=>{revoke.disabled=true;try{await request('passkey-revoke',{credentialId:device.credential_id||device.id});await loadPasskeyStatus();setText('passkeyStatus','Gerät wurde entfernt. Die Passwort-Anmeldung bleibt verfügbar.');}catch(error){setText('passkeyStatus',error.message);revoke.disabled=false;}};
   row.append(revoke);host.append(row);
  }
  if(!(data.devices||[]).length)host.append(el('p','Noch kein Geräte-Passkey eingerichtet.','muted'));
 }catch(error){if(stillCurrent()){status.textContent='Passkey-Status konnte nicht geladen werden: '+error.message;$('setupPasskey').disabled=false;}}
}
async function setupPasskey(){
 const status=$('passkeyStatus');
 if(!window.PublicKeyCredential||!navigator.credentials){if(status)status.textContent='Dieser Browser unterstützt keine sicheren Geräte-Passkeys.';return;}
 try{
  if(typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable==='function'&&!await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())throw Error('Auf diesem Gerät ist kein Fingerabdruck/Gesicht verfügbar.');
  const begin=await request('passkey-register-options',{}),publicKey=preparePublicKeyOptions(begin.options);
  const credential=await navigator.credentials.create({publicKey});
  if(!credential)throw Error('Die Passkey-Einrichtung wurde abgebrochen.');
  await request('passkey-register-verify',{challengeId:begin.challengeId,response:registrationResponseJSON(credential),deviceName:navigator.platform||'Dieses Gerät'});
  await loadPasskeyStatus();if(status)status.textContent='Dieses Gerät ist jetzt als Fingerabdruck/Gesicht eingerichtet.';
 }catch(error){if(status)status.textContent=error.name==='NotAllowedError'?'Die Passkey-Einrichtung wurde abgebrochen oder nicht bestätigt.':error.message||'Passkey konnte nicht eingerichtet werden.';}
}
async function loginWithPasskey(){
 const form=$('signIn'),status=$('message');
 const restaurantId=form?.elements.restaurantId.value.trim(),email=form?.elements.email.value.trim();
 if(!restaurantId||!email){setText('message','Bitte Betriebskennung und E-Mail eintragen.');return;}
 if(!window.PublicKeyCredential||!navigator.credentials){setText('message','Fingerabdruck/Gesicht wird von diesem Browser nicht unterstützt. Bitte mit Passwort anmelden.');return;}
 const btn=$('passkeyLogin');if(btn)btn.disabled=true;
 try{
  const begin=await request('passkey-auth-options',{restaurantId,email});
  const credential=await navigator.credentials.get({publicKey:preparePublicKeyOptions(begin.options)});
  if(!credential)throw Error('Passkey-Anmeldung wurde abgebrochen.');
  const login=await request('passkey-login',{challengeId:begin.challengeId,response:authenticationResponseJSON(credential)});
  const data=await request('session');
  if(String(data.id)!==String(login.driverId)||String(data.restaurant_id)!==String(login.restaurantId))throw Error('Passkey-Sitzung konnte nicht verifiziert werden.');
  rememberBusiness(login.restaurantId||restaurantId);showDriver({...data,email:login.email||data.email});setText('message','');
 }catch(error){setText('message',error.name==='NotAllowedError'?'Passkey-Anmeldung wurde abgebrochen oder nicht bestätigt.':error.message||'Passkey-Anmeldung fehlgeschlagen.');}
 finally{if(btn)btn.disabled=false;}
}
function renderAttendance(data){
 const host=$('driverAttendance');if(!host)return;host.replaceChildren();
 if(!data.personnelLinked||!data.attendance){setText('driverReportStatus','Kein eindeutiges Mitarbeiterprofil im Betrieb verknüpft. Es werden keine Arbeitszeiten angezeigt.');return;}
 const totals=data.attendance.totals?.[0],rows=data.attendance.shifts||[];
 if(!totals||!rows.length){setText('driverReportStatus','Keine erfassten Dienste in diesem Monat.');return;}
 const duration=minutes=>{const m=Math.round(Number(minutes)||0);return Math.floor(m/60)+' Std. '+String(m%60).padStart(2,'0')+' Min.';};
 setText('driverReportStatus','Arbeitszeit: '+duration(totals.workMinutes)+' · Pausen: '+duration(totals.pauseMinutes)+(totals.openShifts?' · '+totals.openShifts+' nicht abgeschlossene Dienste':''));
 const when=value=>new Date(value).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'});
 for(const shift of rows){
  const card=el('article',null,'schedule-card');
  card.append(el('strong',when(shift.start)),el('span',shift.end?when(shift.end):'Offen','schedule-time'),el('span',duration(shift.workMinutes)+(shift.corrected?' · korrigiert':'')+(shift.open?' · offen':''),'schedule-status'));
  host.append(card);
 }
}
async function loadSchedules(){
  const host=$('driverSchedule'),status=$('scheduleStatus');
  if(!signedIn||!host)return;
  const identity=authVersion,driverId=currentDriverId,version=++scheduleLoadVersion;
  const stillCurrent=()=>signedIn&&identity===authVersion&&driverId===currentDriverId&&version===scheduleLoadVersion;
  if(status)status.textContent='Dienstplan wird geladen …';
  host.replaceChildren();
  $('driverAttendance')?.replaceChildren();setText('driverReportStatus','Arbeitszeitnachweis wird geladen …');
  try{
    const month=$('driverReportMonth')?.value;
    const data=await request('schedules'+(month?'?month='+encodeURIComponent(month):''));
    if(!stillCurrent())return;
    renderAttendance(data);

    const shifts=Array.isArray(data.shifts)?data.shifts:[];
    if(!shifts.length){if(status)status.textContent=data.personnelLinked?'Für dich sind derzeit keine Dienste hinterlegt.':'Personalprofil noch nicht verknüpft. Der Betrieb kann es unter Lieferdienst → Fahrer → Personalprofil / Dienste verbinden.';return;}
    if(status)status.textContent=shifts.length+' geplante bzw. beendete Dienste ab heute';
    for(const shift of shifts){
      const card=el('article',null,'schedule-card');
      const start=new Date(shift.starts_at),end=new Date(shift.ends_at);
      card.append(el('strong',start.toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'Europe/Berlin'})));
      card.append(el('span',start.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Berlin'})+' – '+end.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Berlin'}),'schedule-time'));
      const state=shift.coverage_state==='open'?'Offen':shift.status==='past'?'Beendet':'Geplant';
      card.append(el('span',state,'schedule-status '+(state==='Offen'?'open':'')));
      host.append(card);
    }
  }catch(error){
    if(stillCurrent()){if(status)status.textContent='Dienstplan konnte nicht geladen werden: '+error.message;setText('driverReportStatus','Arbeitszeitnachweis konnte nicht geladen werden.');}
  }
}
function sortedOrders(){return window.BringnessDriverNavigation?.sortTours(currentOrders,Date.now()-tourOriginAt<900000?tourOrigin:null,manualTourOrder)||currentOrders;}
function setTourOrigin(point){tourOrigin=point;tourOriginAt=Date.now();if(signedIn&&!$('toursView')?.hidden)render();}
async function refreshTourLocation(ask){
 if(!signedIn||typeof navigator==='undefined'||!navigator.geolocation)return;
 if(!ask){try{if((await navigator.permissions?.query({name:'geolocation'}))?.state!=='granted')return;}catch{return;}}
 const identity=authVersion;navigator.geolocation.getCurrentPosition(p=>{if(identity===authVersion&&p.coords.accuracy<=200)setTourOrigin({latitude:p.coords.latitude,longitude:p.coords.longitude});},()=>{if(identity===authVersion)setText('tourSortStatus','Standort nicht verfügbar. Reihenfolge kann manuell gewählt werden.');},{enableHighAccuracy:true,timeout:10000,maximumAge:30000});
}
function render(){
  const orders=sortedOrders(),collections=currentCollections;
  setText('tourSortStatus',manualTourOrder.length?'Manuelle Reihenfolge':tourOrigin&&Date.now()-tourOriginAt<900000?'Automatisch – nächstes Ziel zuerst (Luftlinie)':'Standort für automatische Reihenfolge freigeben.');
  setText('activeCount',String(orders.length));setText('paidCount',String(orders.filter(o=>o.paid).length));
  setText('historyCount',String(currentHistory.length));setText('historyBadge',String(currentHistory.length));
  setText('navOrderCount',String(orders.length+collections.length));setText('navHistoryCount',String(currentHistory.length));setText('bellCount',String(orders.length+collections.length));
  const start=$('startOrders');
  if(start&&start.append){start.replaceChildren();if(!orders.length)start.append(el('p','Noch keine Lieferungen zugewiesen.','muted'));for(const order of orders.slice(0,3))start.append(orderCard(order));}
  const list=$('orders');
  if(list&&list.append){const scrollTop=list.scrollTop;list.replaceChildren();for(const item of collections)list.append(collectionButton(item));for(const order of orders)list.append(orderCard(order));if(!orders.length&&!collections.length)list.append(el('p','Noch keine Lieferungen zugewiesen.','muted'));list.scrollTop=scrollTop;}
  const historyList=$('historyList');
  if(historyList&&historyList.append){historyList.replaceChildren();setHidden('historyEmpty',currentHistory.length>0);for(const item of currentHistory){const li=el('li');const when=item.delivered_at?new Date(item.delivered_at).toLocaleString('de-DE'):'';li.append(el('strong','Bestellung '+item.number+' · Zugestellt'));li.append(el('div',[destinationText(item.destination),when,item.test?'Testzahlung – keine Abbuchung':item.paid?'Bezahlt':'Zahlung offen'].filter(Boolean).join(' · ')));const b=el('button','Detail ansehen','secondary');b.type='button';b.onclick=()=>openDetail(item.id,true);li.append(b);historyList.append(li);}}
}
function renderDetail(id,fromHistory=false){const order=(fromHistory?currentHistory:currentOrders).find(o=>String(o.id)===String(id))||currentOrders.find(o=>String(o.id)===String(id))||currentHistory.find(o=>String(o.id)===String(id));const box=$('orderDetail');if(box&&box.append){box.replaceChildren();box.append(order?orderCard(order,{detail:true}):el('p','Lieferung nicht mehr verfügbar.','muted'));}}
function openDetail(id,fromHistory=false){detailOrderId=id;renderDetail(id,fromHistory);showView('detailView');}
async function refreshOrdersAfterAction(){if(ordersLoad)try{await ordersLoad;}catch{}return loadOrders();}
async function loadOrders(){
  if(!signedIn||ordersLoad)return ordersLoad;
  const identity=authVersion;const work=(async()=>{
    const [ordersData,historyData]=await Promise.all([request('orders'),request('history').catch(()=>({history:currentHistory}))]);
    if(!signedIn||identity!==authVersion)return;
    const orders=Array.isArray(ordersData.orders)?ordersData.orders:[];
    const collections=Array.isArray(ordersData.collections)?ordersData.collections:(Array.isArray(ordersData.openRequests)?ordersData.openRequests:[]);
    const historyRows=Array.isArray(historyData.history)?historyData.history:[];
    void watchNewOrders(orders);
    const becameReady=orders.some(o=>o.ready&&o.state!=='available'&&currentOrders.some(p=>p.id===o.id&&p.ready===false));
    if(becameReady){setText('message','Eine angenommene Bestellung ist jetzt abholbereit.');const settings=preferences?.readSettings(currentDriverId);if(settings?.soundEnabled)void playTone(settings.tone,settings.volume);}
    if(activeQR){const still=collections.find(c=>String(c.id)===String(activeQR.item.id));if(!still||still.cents!==activeQR.item.cents)closeQR();}
    const snapshot=JSON.stringify({orders,collections,historyRows});
    currentOrders=orders;manualTourOrder=manualTourOrder.filter(id=>orders.some(o=>o.id===id&&o.state!=='available'));currentCollections=collections;currentHistory=historyRows;
    if(snapshot!==ordersSnapshot){ordersSnapshot=snapshot;render();if(detailOrderId&&!$('detailView')?.hidden)renderDetail(detailOrderId);}
  })();
  ordersLoad=work;
  try{await work;}catch(e){if(identity!==authVersion)return;closeQR();if(e.status===401){showLogin();setText('message','Bitte erneut anmelden.');}else setText('message',e.message);}
  finally{if(ordersLoad===work)ordersLoad=null;}
}
async function loadLocation(){try{const data=await request('location');const loc=data.location;if(loc){if(Date.now()-new Date(loc.updated_at).getTime()<900000&&(loc.accuracy==null||Number(loc.accuracy)<=200))setTourOrigin({latitude:Number(loc.latitude),longitude:Number(loc.longitude)});setText('locationSaved','Zuletzt gespeichert: '+Number(loc.latitude).toFixed(5)+', '+Number(loc.longitude).toFixed(5)+' · '+new Date(loc.updated_at).toLocaleString('de-DE'));const map=$('locationMap');if(map)map.href='https://www.openstreetmap.org/?mlat='+loc.latitude+'&mlon='+loc.longitude+'#map=16/'+loc.latitude+'/'+loc.longitude;}}catch{}}
function startRefresh(){if(refreshTimer!=null)return;refreshTimer=setInterval(()=>{if(signedIn&&!document.hidden&&!activeQR)void loadOrders();},5000);}
function stopRefresh(){if(refreshTimer!=null){clearInterval(refreshTimer);refreshTimer=null;}}
function showDriver(data){authVersion++;signedIn=true;currentDriverId=String(data.id||'');loadProfileSettings(data);if(validBusiness(data.restaurant_id)){$('signIn').elements.restaurantId.value=data.restaurant_id;rememberBusiness(data.restaurant_id);}if(data.email)$('signIn').elements.email.value=data.email;setText('driverName',data.display_name||'');const fromHash={'#touren':'toursView','#verlauf':'historyView','#standort':'locationView','#profil':'profileView','#signale':'signalView'}[location.hash];showView(fromHash||'dashboard');startRefresh();void loadOrders();void loadLocation();void enableDriverPush();}
async function submitForm(form,run){const button=form.querySelector('button[type=submit]');if(button?.disabled)return;const version=++authVersion;if(button)button.disabled=true;setText('message','Wird geprüft …');await unlockSignalAudio();try{await run(version);}catch(e){if(version===authVersion)setText('message',e.code?e.code+' '+e.message:e.message);}finally{if(button)button.disabled=false;}}
document.querySelectorAll('.toggle-password').forEach(btn=>btn.addEventListener('click',()=>{const input=$(btn.dataset.target);if(!input)return;const show=input.type==='password';input.type=show?'text':'password';btn.textContent=show?'🙈':'👁';if(btn.setAttribute){btn.setAttribute('aria-pressed',String(show));btn.setAttribute('aria-label',show?'Passwort verbergen':'Passwort anzeigen');}}));
document.querySelectorAll('.bottom-bar button').forEach(btn=>{btn.onclick=()=>{showView(btn.dataset.view);if(btn.dataset.view==='historyView'||btn.dataset.view==='toursView')void loadOrders();if(btn.dataset.view==='locationView')void loadLocation();};});
document.querySelectorAll('.bottom-bar button').forEach(btn=>{const original=btn.onclick;btn.onclick=async()=>{await unlockSignalAudio();if(original)await original();};});
on('bellBtn',async()=>{await unlockSignalAudio();showView('signalView');refreshPushStatus();void loadOrders();});
on('tourLocate',()=>refreshTourLocation(true));
on('tourAuto',()=>{manualTourOrder=[];render();void refreshTourLocation(false);});
on('newOrdersLink',()=>{showView('toursView');void loadOrders();});
on('detailBack',()=>showView('toursView'));
if($('driverTone'))$('driverTone').onchange=saveProfileSettings;
if($('driverTourTone'))$('driverTourTone').onchange=saveProfileSettings;
on('previewDriverTone',async()=>{await unlockSignalAudio();const settings=saveProfileSettings();const ok=await playTone(settings?.tone||$('driverTone').value,settings?.volume||Number($('driverVolume').value));if(!ok)setText('signalFeedback','Auftragston konnte nicht abgespielt werden. Tippe erneut auf „Anhören“.');else setText('signalFeedback','Auftragston wurde abgespielt.');});
on('previewTourTone',async()=>{await unlockSignalAudio();const settings=saveProfileSettings();const ok=await playTone(settings?.tourTone||$('driverTourTone').value,settings?.volume||Number($('driverVolume').value));if(!ok)setText('signalFeedback','Tour-Ton konnte nicht abgespielt werden. Tippe erneut auf „Anhören“.');else setText('signalFeedback','Tour-Ton wurde abgespielt.');});
if($('driverSoundEnabled'))$('driverSoundEnabled').onchange=saveProfileSettings;
if($('driverSpeechEnabled'))$('driverSpeechEnabled').onchange=saveProfileSettings;
if($('navigationSpeechEnabled'))$('navigationSpeechEnabled').onchange=saveProfileSettings;
if($('driverVolume'))$('driverVolume').oninput=()=>{setText('driverVolumeLabel',$('driverVolume').value+'%');saveProfileSettings();};
on('previewSpeech',async()=>{try{await unlockSignalAudio();await speakText('Sie haben eine Bestellung. Nummer 42.');setText('signalFeedback','Deutsche Sprachansage wurde abgespielt.');}catch(error){setText('signalFeedback','Sprachansage konnte nicht abgespielt werden: '+error.message);}});
on('previewNavigationSpeech',async()=>{try{await unlockSignalAudio();await queueSpeech('In 200 Metern links abbiegen');setText('signalFeedback','Deutsche Navigationsansage wurde abgespielt.');}catch(error){setText('signalFeedback','Navigationsansage konnte nicht abgespielt werden: '+error.message);}});
on('navigationBack',()=>{stopNavigation();});
on('navigationStop',()=>{stopNavigation();setText('message','Navigation beendet.');});
on('navigationRecenter',()=>{if(navigationState?.current&&navigationState?.target)updateNavigationMap(navigationState.current,navigationState.target,true);else if(navigationState?.target)updateNavigationMap(navigationState.target,navigationState.target);setText('navigationStatus','Karte neu zentriert.');});
on('navigationFallback',()=>{if(!navigationState)return;const urls=navigationFallbackUrls(addressText(navigationState.order.destination));const apple=/iPad|iPhone|iPod/i.test(navigator.userAgent);window.open(apple?urls.apple:urls.google,'_blank','noopener,noreferrer');});
on('navigationSpeechToggle',()=>{const settings=saveProfileSettings();const enabled=settings?settings.navigationSpeechEnabled:false;preferences.saveSettings(currentDriverId,{...settings,navigationSpeechEnabled:!enabled});const next=preferences.readSettings(currentDriverId).navigationSpeechEnabled;$('navigationSpeechToggle').textContent=next?'Sprachansage an':'Sprachansage aus';$('navigationSpeechToggle').setAttribute('aria-pressed',String(next));});
on('navigationArrived',async()=>{if(!navigationState?.order)return;try{await request('advance',{orderId:navigationState.order.id,state:'delivered',revision:navigationState.order.revision});setText('message','Ziel bestätigt – Lieferung im Verlauf.');stopNavigation();await loadOrders();}catch(error){setText('navigationStatus','Ziel konnte nicht bestätigt werden: '+error.message);}});
on('profileNotificationTest',()=>enableDriverPush(true));
if($('driverReportMonth'))$('driverReportMonth').onchange=()=>void loadSchedules();
if($('driverHealthStatus'))$('driverHealthStatus').onchange=()=>{
 if(!signedIn||!currentDriverId)return;
 try{localStorage.setItem('bringness-driver-health:'+currentDriverId,$('driverHealthStatus').value);setText('driverHealthStatusHint','Auf diesem Gerät gespeichert. Keine Meldung an den Betrieb.');}
 catch{setText('driverHealthStatusHint','Lokaler Status konnte nicht gespeichert werden.');}
};
on('profileResetPassword',async()=>{
 if(!signedIn)return;
 const btn=$('profileResetPassword'),identity=authVersion,driverId=currentDriverId;
 if(btn.disabled)return;btn.disabled=true;setText('profileActionStatus','Anfrage wird gesendet …');
 try{
  const driver=await request('session');
  if(!signedIn||identity!==authVersion||driverId!==currentDriverId||String(driver.id)!==driverId)return;
  if(!driver.email||!validBusiness(driver.restaurant_id))throw Error('E-Mail oder Betriebskennung nicht verfügbar.');
  const result=await request('password-reset',{restaurantId:driver.restaurant_id,email:driver.email});
  if(signedIn&&identity===authVersion&&driverId===currentDriverId)setText('profileActionStatus',result.message||'Anfrage angenommen. Bitte E-Mail prüfen.');
 }catch(error){if(signedIn&&identity===authVersion&&driverId===currentDriverId)setText('profileActionStatus',error.message);}
 finally{btn.disabled=false;}
});
on('profileRefresh',async()=>{
 if(!signedIn)return;
 const identity=authVersion,driverId=currentDriverId,btn=$('profileRefresh');
 if(btn.disabled)return;btn.disabled=true;setText('profileActionStatus','Profil wird aktualisiert …');
 try{
  const driver=await request('session');
  if(!signedIn||identity!==authVersion||driverId!==currentDriverId)return;
  if(String(driver.id)!==driverId){showLogin();setText('message','Bitte erneut anmelden.');return;}
  loadProfileSettings(driver);await Promise.all([loadSchedules(),loadPasskeyStatus()]);
  if(signedIn&&identity===authVersion&&driverId===currentDriverId)setText('profileActionStatus','Profil aktualisiert. Status der Dienste und Geräte siehe oben.');
 }catch(error){if(signedIn&&identity===authVersion&&driverId===currentDriverId){if(error.status===401){showLogin();setText('message','Bitte erneut anmelden.');}else setText('profileActionStatus',error.message);}}
 finally{btn.disabled=false;}
});
on('profileLogout',()=> $('logout')?.onclick());
on('profileInstallApp',()=>{if($('installApp'))$('installApp').click();else setText('message','In deinem Browser-Menü kannst du „Zum Startbildschirm hinzufügen“ wählen.');});
on('passkeyLogin',()=>{void loginWithPasskey();});
on('setupPasskey',()=>{void setupPasskey();});
on('logout',async()=>{try{const registration=await navigator.serviceWorker?.getRegistration('/fahrer/');await (await registration?.pushManager?.getSubscription())?.unsubscribe();}catch{}try{await request('logout',{});}catch{}currentOrders=[];currentCollections=[];currentHistory=[];ordersSnapshot=null;showLogin();setText('message','Abgemeldet.');});
$('signIn').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;void submitForm(form,async version=>{const b=Object.fromEntries(new FormData(form));const result=await request('login',{restaurantId:String(b.restaurantId).trim(),email:String(b.email).trim(),password:b.password});if(version!==authVersion)return;const data=await request('session');if(version!==authVersion)return;if(String(data.id)!==String(result.driverId)||String(data.restaurant_id)!==String(result.restaurantId))throw Error('Sitzung nicht verfügbar. Bitte erneut anmelden.');rememberBusiness(result.restaurantId||String(b.restaurantId).trim());showDriver({...data,email:result.email||data.email});setText('message','');});};
on('forgot',async()=>{const form=$('signIn');const restaurantId=form.elements.restaurantId.value.trim(),email=form.elements.email.value.trim();if(!restaurantId||!email){setText('message','Bitte Betriebskennung und E-Mail eintragen, dann Passwort vergessen tippen.');return;}const btn=$('forgot');btn.disabled=true;try{const data=await request('password-reset',{restaurantId,email});setText('message',data.message||'Wenn der Zugang existiert, wurde ein Link zum Passwort-Setzen per E-Mail gesendet.');}catch(e){setText('message',e.message);}finally{btn.disabled=false;}});
$('activate').onsubmit=e=>{e.preventDefault();const form=e.currentTarget;void submitForm(form,async version=>{if(!link)return;const cancel=$('cancelLink');if(cancel)cancel.disabled=true;try{const result=await request('redeem-link',{...link,password:$('newPassword').value});if(version!==authVersion)return;if(result.needsPassword){setText('message',result.message||'Bitte Passwort setzen.');return;}let data;try{data=await request('session');}catch{throw Error('Sitzung nicht verfügbar. Bitte erneut anmelden.');}if(version!==authVersion)return;if(String(data.id)!==String(result.driverId)||String(data.restaurant_id)!==String(result.restaurantId))throw Error('Sitzung nicht verfügbar. Bitte erneut anmelden.');clearLink();showDriver({...data,email:result.email||data.email});setText('message','Passwort gesetzt. Du bist angemeldet.');}finally{if(cancel)cancel.disabled=false;}});};
on('cancelLink',()=>{clearLink();showLogin();setText('message','');});
if(window.addEventListener)window.addEventListener('popstate',()=>{if(!signedIn)return;const map={'#touren':'toursView','#verlauf':'historyView','#standort':'locationView','#profil':'profileView','#signale':'signalView','#navigation':'navigationView','#start':'dashboard'};const id=map[location.hash]||'dashboard';if(navigationState&&id!=='navigationView'){if(navigationState.watchId!=null&&navigator.geolocation)navigator.geolocation.clearWatch(navigationState.watchId);if(navigationState.wake?.release)navigationState.wake.release().catch(()=>{});navigationState=null;}showView(id,'none');});
on('locateBtn',()=>{const status=$('locationStatus');if(!navigator.geolocation){if(status)status.textContent='Standort wird von diesem Gerät/Browser nicht unterstützt.';return;}const btn=$('locateBtn');btn.disabled=true;if(status)status.textContent='Standort wird ermittelt …';navigator.geolocation.getCurrentPosition(async position=>{const {latitude,longitude,accuracy}=position.coords;if(accuracy<=200)setTourOrigin({latitude,longitude});if(status)status.textContent='Standort: '+latitude.toFixed(5)+', '+longitude.toFixed(5)+(accuracy?' (±'+Math.round(accuracy)+' m)':'');const map=$('locationMap');if(map)map.href='https://www.openstreetmap.org/?mlat='+latitude+'&mlon='+longitude+'#map=16/'+latitude+'/'+longitude;try{const data=await request('location',{latitude,longitude,accuracy});setText('locationSaved','Für den Betrieb gespeichert: '+new Date(data.location.updated_at).toLocaleString('de-DE'));}catch(e){setText('locationSaved','Standort konnte nicht gespeichert werden: '+e.message);}btn.disabled=false;},error=>{if(status)status.textContent='Standort nicht verfügbar (Fehlercode '+error.code+'). Bitte Standortfreigabe prüfen.';btn.disabled=false;},{enableHighAccuracy:true,timeout:10000,maximumAge:60000});});
(async()=>{const supplied=new URLSearchParams(location.search).get('restaurantId');const remembered=validBusiness(supplied)?supplied:rememberedBusiness();if(remembered)$('signIn').elements.restaurantId.value=remembered;link=parseLink();if(link){showActivation();return;}const version=authVersion;try{const data=await request('session');if(version===authVersion)showDriver(data);}catch{if(version===authVersion)showLogin();}})();

if(typeof navigator!=='undefined')navigator.serviceWorker?.addEventListener?.('message',event=>{if(event.data?.type==='bringness-driver-orders'&&signedIn){showView('toursView');void loadOrders();}});
