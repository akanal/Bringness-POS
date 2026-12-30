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
let tourOrigin=null,manualTourOrder=[],tourOriginAt=0,homeBusiness=null,homeConnection=null;
let speechQueue=Promise.resolve(),navigationState=null,detailOrderId=null,scheduleLoadVersion=0;
function stopNavigationResources(){
 if(navigationState?.watchId!=null&&navigator.geolocation)navigator.geolocation.clearWatch(navigationState.watchId);
 if(navigationState?.timer!=null)clearInterval(navigationState.timer);
 if(navigationState?.wake?.release)navigationState.wake.release().catch(()=>{});
 navigationState=null;
}
function showView(id,historyMode='push'){if(id!=='navigationView'&&navigationState)stopNavigationResources();for(const v of views)setHidden(v,v!==id);setHidden('login',true);setHidden('activation',true);setHidden('bottomBar',!signedIn);setHidden('bellBtn',!signedIn);document.querySelectorAll('.bottom-bar button').forEach(b=>{const selected=b.dataset.view===id||(id==='detailView'&&b.dataset.view==='toursView')||(id==='navigationView'&&b.dataset.view==='locationView');if(b.classList)b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});const hash={dashboard:'#start',toursView:'#touren',historyView:'#verlauf',locationView:'#standort',detailView:'#detail',profileView:'#profil',signalView:'#signale',navigationView:'#navigation'}[id];if(hash&&location.hash!==hash&&typeof history!=='undefined'){if(historyMode==='push'&&history.pushState)history.pushState(null,'',hash);else if(historyMode==='replace'&&history.replaceState)history.replaceState(null,'',hash);}if(window.scrollTo)window.scrollTo(0,0);if(signedIn&&id==='toursView')void refreshTourLocation(false);if(signedIn&&id==='profileView'){void loadSchedules();void loadPasskeyStatus();}}
function showLogin(){authVersion++;homeBusiness=null;homeConnection=null;pushTestId=null;setHidden('driverPushSetup',true);tourOrigin=null;manualTourOrder=[];tourOriginAt=0;setText('profileDriverName','');setText('profileEmail','–');setText('profileBusiness','–');setText('profileActionStatus','');$('driverSchedule')?.replaceChildren();$('driverAttendance')?.replaceChildren();$('passkeyDevices')?.replaceChildren();detailOrderId=null;signedIn=false;pushRegistered=false;currentOrders=[];currentCollections=[];currentHistory=[];ordersSnapshot=null;currentDriverId='';notificationBaselineDriver='';stopRefresh();closeQR();stopNavigationResources();for(const v of views)setHidden(v,true);setHidden('activation',true);setHidden('login',false);setHidden('bottomBar',true);setHidden('bellBtn',true);}
function showActivation(){signedIn=false;setHidden('driverPushSetup',true);stopRefresh();stopNavigationResources();for(const v of views)setHidden(v,true);setHidden('login',true);setHidden('activation',false);setHidden('bottomBar',true);setHidden('bellBtn',true);}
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
function mapActions(order){const box=el('div',null,'order-actions');if(!destinationText(order.destination)||!(order.state==='dispatched'||order.state==='accepted'&&order.ready))return box;const route=el('button','Tourenplan öffnen','secondary');route.type='button';route.onclick=()=>startNavigation();box.append(route);return box;}
function updateNavigationMap(position,target,force=false){
 const map=$('navigationMap'),state=navigationState,nav=window.BringnessDriverNavigation;
 if(!map||!state||!nav.validPoint(target)||!nav.validPoint(position))return;
 const route=state.route,points=(route?.geometry?.coordinates||[]).map(([longitude,latitude])=>({longitude,latitude}));
 const width=Math.max(280,map.clientWidth||320),height=map.clientHeight||320;
 if(force||state.mapRoute!==route||!state.mapFit){
  const fit=nav.fitRoute([position,target,...points,...(state.stops||[]).map(s=>s.target),...(state.home?[state.home]:[])],width,height);state.mapFit=fit;state.mapRoute=route;
  map.replaceChildren();
  const tiles=el('div',null,'route-tiles'),n=2**fit.zoom;
  for(let y=Math.max(0,Math.floor(fit.y/256));y<=Math.min(n-1,Math.floor((fit.y+height)/256));y++)for(let x=Math.floor(fit.x/256);x<=Math.floor((fit.x+width)/256);x++){
   const img=el('img');img.alt='';img.draggable=false;img.referrerPolicy='strict-origin-when-cross-origin';img.src='https://tile.openstreetmap.org/'+fit.zoom+'/'+((x%n+n)%n)+'/'+y+'.png';img.style.left=(x*256-fit.x)+'px';img.style.top=(y*256-fit.y)+'px';tiles.append(img);
  }
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 '+width+' '+height);svg.setAttribute('class','route-overlay');svg.setAttribute('aria-hidden','true');
  const pixel=p=>{const q=nav.project(p,fit.zoom);return [q.x-fit.x,q.y-fit.y];};
  if(points.length){const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');line.setAttribute('points',points.map(p=>pixel(p).join(',')).join(' '));line.setAttribute('class','route-line');svg.append(line);}
  const markers=[...(state.stops||[]).map((s,i)=>({point:s.target,label:String(i+1),name:'target'})),...(state.home?[{point:state.home,label:'H',name:'home'}]:[]),{point:position,name:'position'}];
  for(const {point,label,name} of markers){const marker=document.createElementNS('http://www.w3.org/2000/svg','circle');const [x,y]=pixel(point);marker.setAttribute('cx',x);marker.setAttribute('cy',y);marker.setAttribute('r',label?'13':'8');marker.setAttribute('class','route-'+name);svg.append(marker);if(name==='position')state.mapMarker=marker;if(label){const t=document.createElementNS('http://www.w3.org/2000/svg','text');t.setAttribute('x',x);t.setAttribute('y',y);t.setAttribute('class','route-marker-label');t.textContent=label;svg.append(t);}}
  const attribution=el('a','© OpenStreetMap-Mitwirkende','route-attribution');attribution.href='https://www.openstreetmap.org/copyright';attribution.target='_blank';attribution.rel='noopener noreferrer';
  map.append(tiles,svg,attribution);
 }else if(state.mapMarker){const q=nav.project(position,state.mapFit.zoom);state.mapMarker.setAttribute('cx',q.x-state.mapFit.x);state.mapMarker.setAttribute('cy',q.y-state.mapFit.y);}
}
async function enqueueNavigationSpeech(text){
 const settings=preferences?.readSettings(currentDriverId);
 if(!settings?.navigationSpeechEnabled)return;
 await queueSpeech(text);
}
function stopNavigation(){stopNavigationResources();showView('toursView');}
function renderTourStops(state){
 const list=$('navigationStops');if(!list)return;list.replaceChildren();
 for(const [i,stop] of state.stops.entries()){
  const row=el('div',null,'tour-stop'),title=el('strong',(i+1)+'. Bestellung '+stop.number);
  row.append(title,el('small',destinationText(stop.destination)));
  if(stop.etaSeconds!=null)row.append(el('small','Ca. '+Math.max(1,Math.ceil(stop.etaSeconds/60))+' Min. Fahrt'));
  if(i>0){const up=el('button','Vorziehen','secondary');up.type='button';up.onclick=()=>{const ids=state.stops.map(x=>x.id);[ids[i-1],ids[i]]=[ids[i],ids[i-1]];manualTourOrder=ids;void recalculateNavigationRoute(true);};row.append(up);}list.append(row);
 }
 if(state.home){const row=el('div',null,'tour-stop home-stop');row.append(el('strong','H · Betrieb (Home)'),el('small','Rückfahrt nach der letzten Lieferung'));list.append(row);}
 const feedback=$('navigationFeedback');if(feedback&&state.feedbackKey!==state.stops[0]?.id+':'+state.stops[0]?.state){state.feedbackKey=state.stops[0]?.id+':'+state.stops[0]?.state;feedback.replaceChildren();const order=currentOrders.find(o=>o.id===state.stops[0]?.id);const control=order&&feedbackControl(order);if(control)feedback.append(control);}
}
async function recalculateNavigationRoute(force=false){
 const state=navigationState;if(!state?.current||document.hidden||Date.now()-state.positionAt>60000)return;if(state.calculating){if(force)state.pending=true;return;}if(!force&&Date.now()-state.lastRecalc<45000)return;
 state.calculating=true;state.lastRecalc=Date.now();
 try{
  const result=await request('tour',{origin:state.current,orderIds:manualTourOrder,share:true});if(navigationState!==state)return;
  state.stops=result.stops;state.home=result.home;state.stepIndex=0;state.route=result.route;state.target=result.stops[0]?.target||result.home||state.current;state.order=result.stops[0]||null;
  const first=result.stops[0],leg=result.route?.legs?.[0];
  setText('navigationTarget',first?'Nächstes Ziel · Bestellung '+first.number:result.home?'Rückfahrt zum Betrieb':'Keine offene Tour');
  setText('navigationInstruction',first?destinationText(first.destination):result.home?'Zum Betrieb zurückfahren':'Keine Lieferziele verfügbar');
  setText('navigationRemaining',leg?window.BringnessDriverNavigation.roundedDistance(leg.distance):'–');
  setText('navigationEta',leg?new Date(Date.now()+leg.duration*1000).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}):'–');
  setText('navigationDistance',leg?'Ca. '+Math.max(1,Math.ceil(leg.duration/60))+' Min. Fahrt':'');
  setText('navigationStatus',[result.route?'Route und Standort aktualisiert.':result.stops.length||result.home?'Keine befahrbare Route verfügbar. Die Ziele bleiben auf der Karte sichtbar.':'Keine Route erforderlich.',!result.home?'Betriebsstandort nicht hinterlegt.':'',result.missing?result.missing+' Lieferadresse(n) nicht eindeutig gefunden.':'',result.remaining?result.remaining+' weitere Aufträge nach dieser Tour.':''].filter(Boolean).join(' '));
  updateNavigationMap(state.current,state.target,true);renderTourStops(state);updateTourArrival(state);
 }catch(e){if(navigationState===state){setText('navigationStatus','Tour konnte nicht aktualisiert werden: '+e.message);}}
 finally{state.calculating=false;if(state.pending&&navigationState===state){state.pending=false;void recalculateNavigationRoute(true);}}
}
function updateTourArrival(state){
 const first=state.stops?.[0],target=state.target;if(!target||!state.current||!first&&!state.home)return;
 const distance=window.BringnessDriverNavigation.haversine(state.current,target);
 const arrived=distance<=60&&state.current.accuracy<=100;
 setHidden('navigationArrived',!arrived||first?.state!=='dispatched');
 if(!arrived){const nav=window.BringnessDriverNavigation,steps=state.route?.legs?.[0]?.steps||[];for(let i=state.stepIndex||0;i<steps.length;i++){const step=steps[i],location=step.maneuver.location,d=nav.haversine(state.current,{latitude:location[1],longitude:location[0]});if(d<=35){state.stepIndex=i+1;continue;}const direction=nav.maneuverDirection(step.maneuver.type,step.maneuver.modifier),sentence=nav.maneuverAnnouncement({distanceMeters:d,direction,street:step.name,announcedSteps:state.announced,stepKey:location.join(','),arrived:false});if(sentence)void enqueueNavigationSpeech(sentence);break;}}
 if(arrived){setText('navigationDistance',first?'In Zielnähe · Übergabe prüfen':'Betrieb erreicht');const key=first?.id||'home';if(!state.announced.has(key)){state.announced.add(key);void enqueueNavigationSpeech(first?'Du bist in Zielnähe.':'Du hast den Betrieb erreicht.');}}
}
async function startNavigation(){
 stopNavigationResources();
 const state={current:null,target:null,stops:[],home:null,route:null,watchId:null,wake:null,lastRecalc:0,announced:new Set(),calculating:false};
 navigationState=state;setHidden('navigationArrived',true);setText('navigationRemaining','–');setText('navigationEta','–');setText('navigationTarget','');setText('navigationInstruction','Standort wird ermittelt …');setText('navigationStatus','Die Position wird während dieser Tour mit dem Betrieb und für die eigene Lieferung geteilt.');
 $('navigationMap')?.replaceChildren();$('navigationStops')?.replaceChildren();$('navigationFeedback')?.replaceChildren();showView('navigationView');
 const settings=preferences?.readSettings(currentDriverId);
 if($('navigationSpeechToggle')){$('navigationSpeechToggle').textContent=settings?.navigationSpeechEnabled?'Sprachansage an':'Sprachansage aus';$('navigationSpeechToggle').setAttribute('aria-pressed',String(settings?.navigationSpeechEnabled!==false));}
 if(!navigator.geolocation){setText('navigationStatus','GPS wird von diesem Gerät nicht unterstützt.');return;}
 try{if(navigator.wakeLock?.request){const wake=await navigator.wakeLock.request('screen').catch(()=>null);if(navigationState!==state){await wake?.release?.();return;}state.wake=wake;}}catch{}
 if(navigationState!==state)return;
 state.watchId=navigator.geolocation.watchPosition(position=>{
  if(navigationState!==state||document.hidden)return;
  const {latitude,longitude,accuracy}=position.coords;
  if(!Number.isFinite(accuracy)||accuracy>200){setText('navigationStatus','GPS zu ungenau. Bitte Standort prüfen.');return;}
  state.current={latitude,longitude,accuracy};state.positionAt=Date.now();setTourOrigin(state.current);
  if(state.target){updateNavigationMap(state.current,state.target);updateTourArrival(state);}
  void recalculateNavigationRoute(false);
 },()=>{if(navigationState===state)setText('navigationStatus','Standort nicht verfügbar. Bitte GPS-Freigabe prüfen.');},{enableHighAccuracy:true,timeout:15000,maximumAge:3000});
 state.timer=setInterval(()=>{if(navigationState===state)void recalculateNavigationRoute(false);},45000);
}
function feedbackControl(order){
 if(!order.id||!['dispatched','delivered'].includes(order.state))return null;
 const group=el('div',null,'delivery-feedback');group.append(el('strong','Rückmeldung zur Übergabe'));
 const select=(label,options,value)=>{const l=el('label',label),s=el('select');s.setAttribute('aria-label',label);for(const [v,t] of options){const o=el('option',t);o.value=v;s.append(o);}s.value=value||'';l.append(s);group.append(l);return s;};
 const outcome=select('Kunde / Übergabe',[['','Bitte wählen'],['present','Kunde angetroffen'],['absent','Kunde nicht angetroffen'],['unreachable','Kunde nicht erreichbar'],['agreed_handover','Vereinbarte Ablage / Übergabe']],order.contact_outcome);
 const tone=select('Kontakt (optional)',[['','Keine Angabe'],['friendly','Freundlich'],['neutral','Neutral'],['difficult','Schwierige Übergabe']],order.contact_tone);
 const status=el('p',order.contact_outcome?'Rückmeldung gespeichert.':'Nur für den Betrieb.','muted');
 const save=el('button','Rückmeldung speichern','secondary');save.type='button';save.onclick=async()=>{if(!outcome.value){status.textContent='Bitte Übergabe auswählen.';return;}save.disabled=true;try{const result=await request('feedback',{orderId:order.id,outcome:outcome.value,tone:tone.value});Object.assign(order,result);status.textContent='Rückmeldung gespeichert.';}catch(e){status.textContent=e.message;}finally{save.disabled=false;}};group.append(save,status);return group;
}
function orderCard(order,{detail=false}={}){
  const section=el('section',null,'card');section.append(el('h2','Bestellung '+order.number+(order.test?' · Test':'')));section.append(el('p',destinationText(order.destination)||(order.state==='available'?'Lieferadresse nach Annahme sichtbar.':'Adresse nicht hinterlegt')));section.append(el('p','Status: '+stateLabel(order.state)));if(order.state!=='available'&&window.BringnessDriverNavigation?.validPoint(tourOrigin)&&window.BringnessDriverNavigation.validPoint(order.destinationPoint))section.append(el('p',window.BringnessDriverNavigation.roundedDistance(window.BringnessDriverNavigation.haversine(tourOrigin,order.destinationPoint))+' Luftlinie','muted'));section.append(el('p',order.test?'✅ Testzahlung – keine Abbuchung, kein Geld kassieren':order.paid?'✅ Bezahlt – kein Geld kassieren':'💶 Zahlung offen – an der Tür kassieren'));if(order.ready===false)section.append(el('p','Noch nicht abholbereit.'));
  const feedback=feedbackControl(order);if(feedback)section.append(feedback);
  if(detail){const dl=el('dl',null,'detail-list');const rows=[['Bestellnummer',String(order.number)],['Status',stateLabel(order.state)],['Adresse',destinationText(order.destination)||'—'],['Bezahlung',order.test?'Bezahlt (Test) – keine Abbuchung':order.paid?'Bezahlt':'Offen']];if(order.delivered_at)rows.push(['Zugestellt am',new Date(order.delivered_at).toLocaleString('de-DE')]);for(const [k,v] of rows){const div=el('div');div.append(el('dt',k),el('dd',v));dl.append(div);}section.append(dl);}section.append(mapActions(order));const actions=el('div',null,'order-actions');if(!detail&&order.state!=='available'){const b=el('button','Detail ansehen','secondary');b.type='button';b.onclick=()=>openDetail(order.id);actions.append(b);}const next=nextAction(order);if(next){const b=el('button',next.label,'primary');  b.type='button';b.onclick=async()=>{b.disabled=true;try{await (next.action==='claim'?request('claim',{orderId:order.id}):request('advance',{orderId:order.id,state:next.action,revision:order.revision}));setText('message',next.action==='delivered'?'Zugestellt – im Verlauf sichtbar.':'Status aktualisiert.');const tourSettings=preferences?.readSettings(currentDriverId);if(tourSettings?.tourTone)void playTone(tourSettings.tourTone,tourSettings.volume);ordersSnapshot=null;await refreshOrdersAfterAction();if(detail)showView('toursView');}catch(e){setText('message',e.message);b.disabled=false;}};actions.append(b);}if(!detail&&order.state!=='available'&&currentOrders.filter(o=>o.state!=='available').length>1){const first=el('button','Als Nächstes liefern','secondary');first.type='button';first.onclick=()=>{manualTourOrder=[order.id,...sortedOrders().filter(o=>o.state!=='available'&&o.id!==order.id).map(o=>o.id)];render();};actions.append(first);}section.append(actions);return section;
}
function closeQR(){qrVersion++;if(!activeQR)return;clearTimeout(activeQR.check);clearTimeout(activeQR.expiry);if(activeQR.img&&activeQR.img.remove)activeQR.img.remove();if(activeQR.button)activeQR.button.disabled=false;activeQR=null;}
if(document.addEventListener)document.addEventListener('visibilitychange',()=>{if(document.hidden)closeQR();else{renderHomeConnection();resumePush();}});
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
  const summary=null;
  setText('profileRating','Rückmeldungen sind bei den jeweiligen Lieferungen gespeichert.');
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
let pushRegistered=false,pushTask=null,pushLastAttempt=0,pushTestId=null,pushTestPoll=false,pushSetupDismissed=false;
function refreshPushStatus(error=''){
 const supported=typeof Notification!=='undefined'&&!!navigator.serviceWorker&&!!window.PushManager;
 const permission=supported?Notification.permission:'unsupported';
 const message=error||(!supported?'Benachrichtigungen werden von diesem Browser nicht unterstützt.':permission==='granted'?(pushRegistered?'Push aktiv – für Lieferungen auch bei gesperrtem Display, sofern Android Benachrichtigungen zulässt.':'Benachrichtigungen erlaubt – Verbindung zum Push-Dienst wird geprüft.'):permission==='denied'?'Benachrichtigungen sind blockiert. Bitte in den Geräte- und Website-Einstellungen erlauben.':'Erlaube Benachrichtigungen, damit neue Lieferungen auch bei gesperrtem Display gemeldet werden.');
 setText('pushStatus',message);setText('homePushStatus',message);
 setHidden('driverPushSetup',!signedIn||pushSetupDismissed||pushRegistered&&permission==='granted');
 setHidden('homePushEnable',permission==='denied'||!supported);
 setText('homePushEnable',permission==='granted'?'Push aktivieren':'Benachrichtigungen erlauben');
}
function equalPushKey(actual,wanted){if(!actual)return true;const a=new Uint8Array(actual),b=new Uint8Array(wanted);return a.length===b.length&&a.every((v,i)=>v===b[i]);}
async function enableDriverPush(ask=false,renew=false){
 if(!signedIn||typeof Notification==='undefined'||!navigator.serviceWorker||!window.PushManager){refreshPushStatus();return null;}
 if(pushTask)return pushTask;
 const identity=authVersion;
 const run=(async()=>{
  try{
   // Android/Chrome only permits the native prompt in a direct user gesture.
   if(ask&&Notification.permission==='default')await Notification.requestPermission();
   if(!signedIn||identity!==authVersion)return null;
   if(Notification.permission!=='granted'){pushRegistered=false;refreshPushStatus();return null;}
   pushLastAttempt=Date.now();
   const config=await request('push-config');if(!config.publicKey)throw Error('Push auf dem Server nicht verfügbar.');
   const registration=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('App wird noch installiert. Bitte erneut versuchen.')),8000))]);
   if(!registration?.active)throw Error('Bitte die App vollständig laden und erneut versuchen.');
   if(!signedIn||identity!==authVersion)return null;
   const key=base64UrlToBuffer(config.publicKey);
   let sub=await registration.pushManager.getSubscription();
   if(sub&&(renew||!equalPushKey(sub.options?.applicationServerKey,key))){await sub.unsubscribe();sub=null;}
   if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   if(!signedIn||identity!==authVersion)return null;
   try{await request('push-subscribe',{subscription:sub.toJSON()});}
   catch(e){if(e.status!==409||!ask)throw e;await sub.unsubscribe();sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});if(!signedIn||identity!==authVersion)return null;await request('push-subscribe',{subscription:sub.toJSON()});}
   if(!signedIn||identity!==authVersion)return null;
   pushRegistered=true;refreshPushStatus();return sub;
  }catch(error){if(signedIn&&identity===authVersion){pushRegistered=false;refreshPushStatus('Push nicht aktiv: '+error.message+' Die geöffnete App meldet neue Aufträge weiterhin.');}return null;}
 })();
 pushTask=run;try{return await run;}finally{if(pushTask===run)pushTask=null;}
}
function pushTestKey(){return 'bringness-driver-push-test:'+currentDriverId;}
async function refreshPushTest(){
 if(!signedIn||!pushTestId||pushTestPoll||document.hidden)return;
 const identity=authVersion,id=pushTestId;pushTestPoll=true;
 try{
  const result=await request('push-test-status',{id});if(identity!==authVersion||id!==pushTestId)return;
  const time=t=>new Date(t).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  if(result.received_at){setText('pushLockStatus','Testsignal auf dem Gerät angezeigt: '+time(result.received_at)+(result.sent_at?' · Serverversand '+time(result.sent_at):'')+'. Bitte prüfe, ob es bei ausgeschaltetem Display geklingelt hat.');pushTestId=null;try{localStorage.removeItem(pushTestKey());}catch{}}
  else if(result.state==='failed'){setText('pushLockStatus','Der Push-Dienst konnte das Testsignal nicht versenden. Bitte Push erneut aktivieren.');pushTestId=null;try{localStorage.removeItem(pushTestKey());}catch{}}
  else if(result.state==='sent'){setText('pushLockStatus','Push-Dienst hat das Signal um '+time(result.sent_at)+' angenommen. Empfang am Gerät noch nicht bestätigt.'+(Date.now()-Date.parse(result.sent_at)>60000?' Bitte Akku- und Benachrichtigungseinstellungen prüfen.':''));}
  else setText('pushLockStatus','Testsignal eingeplant für '+time(result.due_at)+'. Jetzt Display sperren und mindestens 60 Sekunden warten.');
 }catch(e){if(identity===authVersion&&id===pushTestId&&e.status===404){setText('pushLockStatus','Dieser Test ist nicht mehr verfügbar. Bitte einen neuen Test starten.');pushTestId=null;try{localStorage.removeItem(pushTestKey());}catch{}}}
 finally{pushTestPoll=false;}
}
async function startPushTest(){
 const button=$('pushLockTest');if(!button||button.disabled)return;button.disabled=true;const identity=authVersion;
 try{
  const sub=await enableDriverPush(true);if(!sub||identity!==authVersion){setText('pushLockStatus','Bitte Benachrichtigungen auf diesem Gerät zuerst erlauben.');return;}
  const result=await request('push-test',{endpoint:sub.endpoint});if(identity!==authVersion)return;pushTestId=result.id;try{localStorage.setItem(pushTestKey(),pushTestId);}catch{}
  setText('pushLockStatus','Testsignal in ca. 20 Sekunden. Jetzt Display ausschalten und mindestens 60 Sekunden warten.');void refreshPushTest();
 }catch(e){if(identity===authVersion)setText('pushLockStatus',e.message);}
 finally{button.disabled=false;}
}
function resumePush(){
 if(!signedIn||document.hidden)return;
 if(typeof Notification!=='undefined'&&Notification.permission!=='granted'){pushRegistered=false;refreshPushStatus();}
 else if(!pushRegistered||Date.now()-pushLastAttempt>60000)void enableDriverPush();
 void refreshPushTest();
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
function renderHomeConnection(){
 const text=typeof navigator!=='undefined'&&navigator.onLine===false?'Offline':homeConnection===false?'Verbindung gestört':homeConnection===true?'Online':'Verbindung wird geprüft';
 setText('homeOnline',text);const pill=$('homeOnline');if(pill?.classList)pill.classList.toggle('connected',text==='Online');
}
async function loadDriverHome(){
 const identity=authVersion;
 try{const data=await request('home');if(signedIn&&identity===authVersion){homeBusiness=data;setText('homeBusinessName',data.name||'Dein Betrieb');renderHome(sortedOrders());}}catch{}
}
function homeOrderCard(order){
 const card=el('article',null,'home-order'),mark=el('div',null,'home-order-mark');
 if(typeof homeBusiness?.logo==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(homeBusiness.logo)){const image=el('img');image.src=homeBusiness.logo;image.alt='';mark.append(image);}else mark.append(el('span','Lieferung'),el('strong','#'+(order.number??'–')));
 const details=el('div',null,'home-order-details');
 details.append(el('span',order.test?'TEST · '+stateLabel(order.state):stateLabel(order.state),'home-order-state'),el('strong',homeBusiness?.name||'Dein Betrieb'));
 if(order.state==='available'||order.state==='assigned')details.append(el('p',homeBusiness?.address?'Abholung: '+homeBusiness.address:'Abholung beim Betrieb','home-order-address'));
 else details.append(el('p',destinationText(order.destination)||'Lieferadresse im Detail','home-order-address'));
 details.append(el('small','Bestellung '+(order.number??'–')+' · '+(order.test?'Test – nicht kassieren':order.paid?'Bezahlt – nicht kassieren':'Zahlung offen')+(order.ready===false?' · Noch nicht abholbereit':'')));
 const button=el('button',order.state==='available'||order.state==='assigned'?'Annehmen':'Details','home-order-action');button.type='button';
 button.onclick=async()=>{if(!['available','assigned'].includes(order.state)){openDetail(order.id);return;}button.disabled=true;const identity=authVersion;try{await (order.state==='available'?request('claim',{orderId:order.id}):request('advance',{orderId:order.id,state:'accepted',revision:order.revision}));if(identity!==authVersion)return;setText('message','Lieferung angenommen.');ordersSnapshot=null;await refreshOrdersAfterAction();}catch(e){if(identity===authVersion)setText('message',e.message);}finally{button.disabled=false;}};
 card.append(mark,details,button);return card;
}
function renderHome(orders){
 const available=orders.filter(o=>['available','assigned'].includes(o.state)),active=orders.filter(o=>!['available','assigned'].includes(o.state));
 const today=new Date().toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'});
 const delivered=currentHistory.filter(o=>o.delivered_at&&new Date(o.delivered_at).toLocaleDateString('de-DE',{timeZone:'Europe/Berlin'})===today).length;
 setText('activeCount',String(available.length));setText('homeAssignedCount',String(active.filter(o=>o.state==='accepted').length));setText('homeDrivingCount',String(active.filter(o=>['dispatched','collected'].includes(o.state)).length));setText('historyCount',delivered>=50?'50+':String(delivered));
 const start=$('startOrders');if(start?.append){start.replaceChildren();if(!available.length)start.append(el('p','Keine neuen Lieferungen verfügbar.','home-empty'));for(const order of available.slice(0,5))start.append(homeOrderCard(order));}
 const host=$('homeCurrentOrders');if(host?.append){host.replaceChildren();for(const order of active.slice(0,5))host.append(homeOrderCard(order));}
 setHidden('homeCurrentSection',!active.length);
}
function render(){
  const orders=sortedOrders(),collections=currentCollections;
  setText('tourSortStatus',manualTourOrder.length?'Manuelle Reihenfolge':tourOrigin&&Date.now()-tourOriginAt<900000?'Automatisch – nächstes Ziel zuerst (Luftlinie)':'Standort für automatische Reihenfolge freigeben.');
  renderHome(orders);setText('historyBadge',String(currentHistory.length));
  setText('navOrderCount',String(orders.length+collections.length));setText('navHistoryCount',String(currentHistory.length));setText('bellCount',String(orders.length+collections.length));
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
    if(!signedIn||identity!==authVersion)return;homeConnection=true;renderHomeConnection();
    const orders=Array.isArray(ordersData.orders)?ordersData.orders:[];
    const collections=Array.isArray(ordersData.collections)?ordersData.collections:(Array.isArray(ordersData.openRequests)?ordersData.openRequests:[]);
    const historyRows=Array.isArray(historyData.history)?historyData.history:[];
    void watchNewOrders(orders);
    const becameReady=orders.some(o=>o.ready&&o.state!=='available'&&currentOrders.some(p=>p.id===o.id&&p.ready===false));
    if(becameReady){setText('message','Eine angenommene Bestellung ist jetzt abholbereit.');const settings=preferences?.readSettings(currentDriverId);if(settings?.soundEnabled)void playTone(settings.tone,settings.volume);}
    if(activeQR){const still=collections.find(c=>String(c.id)===String(activeQR.item.id));if(!still||still.cents!==activeQR.item.cents)closeQR();}
    const snapshot=JSON.stringify({orders,collections,historyRows});
    currentOrders=orders;manualTourOrder=manualTourOrder.filter(id=>orders.some(o=>o.id===id&&o.state!=='available'));currentCollections=collections;currentHistory=historyRows;
    if(snapshot!==ordersSnapshot){ordersSnapshot=snapshot;render();if(navigationState?.current){const ids=orders.filter(o=>o.destination&&(o.state==='dispatched'||o.state==='accepted'&&o.ready)).map(o=>o.id).sort().join(',');const key=navigationState.eligibleKey;if(key!==ids){navigationState.eligibleKey=ids;void recalculateNavigationRoute(true);}}if(detailOrderId&&!$('detailView')?.hidden)renderDetail(detailOrderId);}
  })();
  ordersLoad=work;
  try{await work;}catch(e){if(identity!==authVersion)return;closeQR();if(e.status===401){showLogin();setText('message','Bitte erneut anmelden.');}else{homeConnection=false;renderHomeConnection();setText('message',e.message);}}
  finally{if(ordersLoad===work)ordersLoad=null;}
}
async function loadLocation(){try{const data=await request('location');const loc=data.location;if(loc){if(Date.now()-new Date(loc.updated_at).getTime()<900000&&(loc.accuracy==null||Number(loc.accuracy)<=200))setTourOrigin({latitude:Number(loc.latitude),longitude:Number(loc.longitude)});setText('locationSaved','Zuletzt gespeichert: '+Number(loc.latitude).toFixed(5)+', '+Number(loc.longitude).toFixed(5)+' · '+new Date(loc.updated_at).toLocaleString('de-DE'));const map=$('locationMap');if(map)map.href='https://www.openstreetmap.org/?mlat='+loc.latitude+'&mlon='+loc.longitude+'#map=16/'+loc.latitude+'/'+loc.longitude;}}catch{}}
function startRefresh(){if(refreshTimer!=null)return;refreshTimer=setInterval(()=>{if(signedIn&&!document.hidden&&!activeQR){void loadOrders();void refreshPushTest();}},5000);}
function stopRefresh(){if(refreshTimer!=null){clearInterval(refreshTimer);refreshTimer=null;}}
function showDriver(data){authVersion++;signedIn=true;pushSetupDismissed=false;homeBusiness=null;homeConnection=null;pushRegistered=false;pushLastAttempt=0;pushTask=null;currentDriverId=String(data.id||'');try{pushTestId=localStorage.getItem(pushTestKey());}catch{pushTestId=null;}loadProfileSettings(data);if(validBusiness(data.restaurant_id)){$('signIn').elements.restaurantId.value=data.restaurant_id;rememberBusiness(data.restaurant_id);}if(data.email)$('signIn').elements.email.value=data.email;const name=String(data.display_name||'Fahrer').trim();setText('driverName',name.split(/\s+/)[0]);setText('homeProfile',name.split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase());const hour=Number(new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',hourCycle:'h23'}).format(new Date()));setText('homeGreeting',hour<11?'Guten Morgen,':hour<18?'Guten Tag,':'Guten Abend,');setText('homeBusinessName','Dein Betrieb');renderHomeConnection();refreshPushStatus();const fromHash={'#touren':'toursView','#verlauf':'historyView','#standort':'locationView','#profil':'profileView','#signale':'signalView'}[location.hash];showView(fromHash||'dashboard');startRefresh();void loadOrders();void loadLocation();void loadDriverHome();void enableDriverPush();void refreshPushTest();}
async function submitForm(form,run){const button=form.querySelector('button[type=submit]');if(button?.disabled)return;const version=++authVersion;if(button)button.disabled=true;setText('message','Wird geprüft …');await unlockSignalAudio();try{await run(version);}catch(e){if(version===authVersion)setText('message',e.code?e.code+' '+e.message:e.message);}finally{if(button)button.disabled=false;}}
document.querySelectorAll('.toggle-password').forEach(btn=>btn.addEventListener('click',()=>{const input=$(btn.dataset.target);if(!input)return;const show=input.type==='password';input.type=show?'text':'password';btn.textContent=show?'🙈':'👁';if(btn.setAttribute){btn.setAttribute('aria-pressed',String(show));btn.setAttribute('aria-label',show?'Passwort verbergen':'Passwort anzeigen');}}));
document.querySelectorAll('.bottom-bar button').forEach(btn=>{btn.onclick=()=>{showView(btn.dataset.view);if(btn.dataset.view==='historyView'||btn.dataset.view==='toursView')void loadOrders();if(btn.dataset.view==='locationView')void loadLocation();};});
document.querySelectorAll('.bottom-bar button').forEach(btn=>{const original=btn.onclick;btn.onclick=async()=>{await unlockSignalAudio();if(original)await original();};});
on('bellBtn',async()=>{await unlockSignalAudio();showView('signalView');refreshPushStatus();void loadOrders();});
on('tourLocate',()=>refreshTourLocation(true));
on('tourPlan',()=>startNavigation());
on('locationMap',()=>startNavigation());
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
on('navigationAuto',()=>{manualTourOrder=[];void recalculateNavigationRoute(true);});
on('navigationSpeechToggle',()=>{const settings=saveProfileSettings();const enabled=settings?settings.navigationSpeechEnabled:false;preferences.saveSettings(currentDriverId,{...settings,navigationSpeechEnabled:!enabled});const next=preferences.readSettings(currentDriverId).navigationSpeechEnabled;$('navigationSpeechToggle').textContent=next?'Sprachansage an':'Sprachansage aus';$('navigationSpeechToggle').setAttribute('aria-pressed',String(next));});
on('navigationArrived',async()=>{const state=navigationState,order=state?.stops?.[0];if(!order||order.state!=='dispatched')return;const current=currentOrders.find(o=>o.id===order.id);if(['absent','unreachable'].includes(current?.contact_outcome)){setText('navigationStatus','Kunde nicht angetroffen. Bitte erst die Übergabe klären.');return;}const button=$('navigationArrived');button.disabled=true;try{await request('advance',{orderId:order.id,state:'delivered',revision:current?.revision??order.revision});if(navigationState!==state)return;setText('message','Zugestellt – nächste Route wird berechnet.');manualTourOrder=manualTourOrder.filter(id=>id!==order.id);await loadOrders();await recalculateNavigationRoute(true);}catch(e){setText('navigationStatus',e.message);}finally{button.disabled=false;}});
on('profileNotificationTest',()=>enableDriverPush(true,true));
on('homePushEnable',()=>enableDriverPush(true));on('homePushHelp',()=>showView('signalView'));on('homePushLater',()=>{pushSetupDismissed=true;setHidden('driverPushSetup',true);});on('pushLockTest',startPushTest);
on('homeTours',()=>showView('toursView'));on('homeAllOrders',()=>showView('toursView'));on('homePlanLink',()=>startNavigation());on('homeProfile',()=>showView('profileView'));
if(window.addEventListener){window.addEventListener('online',()=>{renderHomeConnection();resumePush();});window.addEventListener('offline',renderHomeConnection);}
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
on('locateBtn',()=>{const status=$('locationStatus'),btn=$('locateBtn');if(!navigator.geolocation){setText('locationStatus','Standort wird nicht unterstützt.');return;}btn.disabled=true;setText('locationStatus','Standort wird ermittelt …');const identity=authVersion;navigator.geolocation.getCurrentPosition(async position=>{if(identity!==authVersion)return;const {latitude,longitude,accuracy}=position.coords;if(accuracy>200){setText('locationStatus','GPS zu ungenau. Bitte erneut versuchen.');btn.disabled=false;return;}setTourOrigin({latitude,longitude,accuracy});setText('locationStatus','Standort ermittelt (±'+Math.round(accuracy)+' m).');try{const data=await request('tour',{origin:{latitude,longitude,accuracy},orderIds:manualTourOrder,share:true});if(identity!==authVersion)return;setText('locationSaved',data.route?'Standort für Betrieb gespeichert · Ankunftszeit für laufende Lieferungen aktualisiert.':'Standort für Betrieb gespeichert · keine berechnete Ankunftszeit verfügbar.');}catch(e){setText('locationSaved','Standort konnte nicht geteilt werden: '+e.message);}finally{btn.disabled=false;}},error=>{setText('locationStatus','Standort nicht verfügbar (Fehlercode '+error.code+'). Bitte Freigabe prüfen.');btn.disabled=false;},{enableHighAccuracy:true,timeout:15000,maximumAge:3000});});
(async()=>{const supplied=new URLSearchParams(location.search).get('restaurantId');const remembered=validBusiness(supplied)?supplied:rememberedBusiness();if(remembered)$('signIn').elements.restaurantId.value=remembered;link=parseLink();if(link){showActivation();return;}const version=authVersion;try{const data=await request('session');if(version===authVersion)showDriver(data);}catch{if(version===authVersion)showLogin();}})();

if(typeof navigator!=='undefined')navigator.serviceWorker?.addEventListener?.('message',event=>{if(event.data?.type==='bringness-driver-orders'&&signedIn){showView('toursView');void loadOrders();}else if(event.data?.type==='bringness-driver-push-test'&&signedIn){showView('signalView');void refreshPushTest();}});
