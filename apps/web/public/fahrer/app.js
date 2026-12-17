'use strict';
const $=id=>document.getElementById(id);
let invite=/^#activate=([a-f0-9]{64})$/.exec(location.hash)?.[1];
if(invite){history.replaceState(null,'',location.pathname);$('activation').hidden=false;$('login').hidden=true;}
async function request(action,body){
 const response=await fetch('/api/v1/driver/'+action,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
 const data=await response.json();if(!response.ok){
  if(response.status===401&&!$('dashboard').hidden){
   closeMenu();closeQR();clearTimeout(refreshTimer);loadVersion++;signalId++;
   $('orders').replaceChildren();$('dashboard').hidden=menu.hidden=true;
   $('login').hidden=false;
   $('message').textContent='Sitzung beendet. Bitte erneut anmelden.';
  }
  throw Error(data.error||'Fahrerzugang derzeit nicht verfügbar.');
 }return data;
}
const menu=$('more');
let key,settings,audio,known;
function closeMenu(){
 menu.open=false;
 menu.querySelectorAll('details').forEach(d=>d.open=false);
}
document.addEventListener('click',e=>{if(!menu.contains(e.target))closeMenu()});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&menu.open){closeMenu();menu.querySelector('summary').focus()}
});
function saveSettings(){
 try{localStorage.setItem(key,JSON.stringify(settings))}
 catch{$('message').textContent='Speichern auf diesem Gerät nicht möglich.'}
}
function renderDuty(duty){
 const running=duty.onDuty,last=duty.last;
 const format=ms=>new Date(ms).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
 $('clock').hidden=running;
 $('endDuty').hidden=!running;
 $('paymentHint').hidden=!running;
 $('driverName').textContent=$('driverName').dataset.name+(running?' · Im Dienst':' · Außer Dienst');
 $('times').textContent=!last?'Noch kein Dienst erfasst.':running?
  'Im Dienst seit '+format(last.started_at)+'\nAutomatisches Ende um '+format(last.expires_at):
  'Letzter Dienst · '+format(last.started_at)+' – '+format(last.ended_at||last.expires_at);
 if(!running){
  known=null;preferred=null;position=null;signalId++;closeQR();
  $('orders').replaceChildren();
 }
}
async function changeDuty(enabled){
 const button=enabled?$('clock'):$('endDuty');
 if(button.disabled)return;
 button.disabled=true;
 try{
  const duty=await request('duty',{enabled});
  if(menu.hidden)return;
  closeMenu();
  renderDuty(duty);
  $('message').textContent=enabled?'':'Dienst beendet.';
  await loadOrders();
 }catch(e){closeMenu();$('message').textContent=e.message}
 finally{button.disabled=false}
}
$('clock').onclick=()=>changeDuty(true);
$('endDuty').onclick=()=>changeDuty(false);
const controls=['soundToggle','signalTone','speechToggle','vibrationToggle'];
function setupMenu(data){
 key='bringness.driver.'+data.id;
 settings={};
 try{settings=JSON.parse(localStorage.getItem(key))||{}}catch{}
 $('account').textContent=[data.display_name,data.restaurant_id&&'Betriebskennung · '+data.restaurant_id].filter(Boolean).join('\n');
 for(const id of controls){
  const control=$(id),prop=id==='signalTone'?'value':'checked';
  control[prop]=settings[id]??(prop==='value'?'falling':control.defaultChecked);
  control.onchange=()=>{settings[id]=control[prop];saveSettings()};
 }
 known=null;
 $('signalMessage').textContent='';
 $('driverName').dataset.name=data.display_name;
 $('clock').hidden=$('endDuty').hidden=true;
 menu.hidden=false;
}
const melodies={falling:[880,660,440],chime:[523,659,784,1047],bell:[784,523],gentle:[392,494,587],pulse:[880,880]};
let signalId=0;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function signal(test=false){
 const id=++signalId;
 const permission=test&&'Notification' in window&&Notification.permission==='default'
  ?Notification.requestPermission().catch(()=>{}):null;
 const feedback=[];
 async function ring(){
 if($('soundToggle').checked){
  try{
   audio??=new AudioContext();
   if(audio.state==='suspended'&&test)await audio.resume();
   if(audio.state!=='running')throw Error();
   melodies[$('signalTone').value].forEach((hz,i)=>{
    const tone=audio.createOscillator(),gain=audio.createGain(),at=audio.currentTime+i*.17;
    tone.frequency.value=hz;
    gain.gain.setValueAtTime(.09,at);
    gain.gain.exponentialRampToValueAtTime(.0001,at+.32);
    tone.connect(gain).connect(audio.destination);
    tone.start(at);tone.stop(at+.33);
   });
   await pause(320+170*(melodies[$('signalTone').value].length-1));
  }catch{feedback.push('Ton derzeit nicht verfügbar.')}
 }
 if($('vibrationToggle').checked&&!navigator.vibrate?.([120,80,120]))feedback.push('Vibration nicht verfügbar.');
 }
 await ring();
 if(id!==signalId)return;
 await pause(2000);
 if(id!==signalId)return;
 if($('speechToggle').checked&&window.speechSynthesis){
  await new Promise(resolve=>{
   const speech=new SpeechSynthesisUtterance('Neue Lieferung');
   const timeout=setTimeout(resolve,8000);
   speech.lang='de-DE';
   speech.onend=speech.onerror=()=>{clearTimeout(timeout);resolve()};
   window.speechSynthesis.speak(speech);
  });
  await pause(2000);
 }
 if(id!==signalId)return;
 await ring();
 await permission;
 if(id!==signalId)return;
 if('Notification' in window&&Notification.permission==='granted'){
  try{new Notification(test?'Bringness · Signaltest':'Bringness · Neue Lieferung',{tag:'driver'})}
  catch{feedback.push('Mitteilungen nicht verfügbar.')}
 }else feedback.push('Mitteilungen nicht aktiviert.');
 if(test)$('signalMessage').textContent=feedback.join(' ')||'Signaltest abgeschlossen.';
}
$('notificationsBtn').onclick=()=>signal(true);
function checkAssignments(result){
 const ids=new Set([...result.orders,...(result.collections||[])].map(item=>item.id));
 if(known&&[...ids].some(id=>!known.has(id)))void signal();
 known=ids;
}
let loadVersion=0;
let activeQR=null;
function closeQR(){
 if(!activeQR)return;
 clearTimeout(activeQR.check);
 clearTimeout(activeQR.expiry);
 activeQR.img.remove();
 activeQR.button.disabled=false;
 activeQR=null;
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeQR()});
window.addEventListener('pagehide',closeQR);
function collectionButton(item,list,version){
 const b=document.createElement('button');
 b.textContent='QR-Zahlung · '+(item.cents/100).toFixed(2).replace('.',',')+' € · '+item.id.slice(0,8);
 b.onclick=async()=>{
  if(version!==loadVersion||document.hidden)return;
  closeQR();
  b.disabled=true;
  const qr=activeQR={button:b,img:document.createElement('img')};
  const current=()=>activeQR===qr&&version===loadVersion;
  const refresh=()=>{if(current())return loadOrders()};
  // The deadline also covers a stalled request. Never refresh a newer order.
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
   qr.img.alt='Mollie-Zahlungslink';
   qr.img.src=data.qr;
   b.after(qr.img);
   qr.check=setTimeout(check,4000);
  }catch(e){if(current()){$('message').textContent=e.message;await refresh()}}
 };
 list.append(b);
}
const labels={assigned:'Zugewiesen',accepted:'Angenommen',dispatched:'Unterwegs'};
const next={assigned:'accepted',accepted:'dispatched',dispatched:'delivered'};
const actions={assigned:'Annehmen',accepted:'Losfahren',dispatched:'Zustellung bestätigen'};
let refreshTimer, snapshot, advancing=false;
function scheduleRefresh(){
 clearTimeout(refreshTimer);
 if(!$('dashboard').hidden&&!document.hidden)
  refreshTimer=setTimeout(()=>loadOrders(true),10000);
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)clearTimeout(refreshTimer);
 else if(!$('dashboard').hidden)void loadOrders(true);
});
const waiting=order=>order.state==='accepted'&&order.paid&&!order.ready;
function priority(order){
 if(order.state==='dispatched')return 0;
 if(order.state==='accepted')return waiting(order)?3:1;
 return 2;
}
let position,preferred;
$('locate').onclick=()=>{
 if(!navigator.geolocation){$('message').textContent='Standort nicht verfügbar.';return}
 navigator.geolocation.getCurrentPosition(({coords})=>{
  if(menu.hidden)return;
  position={latitude:coords.latitude,longitude:coords.longitude};
  closeMenu();
  void loadOrders();
 },()=>{$('message').textContent='Standort nicht verfügbar. Reihenfolge manuell wählbar.';closeMenu()},
 {timeout:8000,maximumAge:30000});
};
function distance(a,b){
 if(!a||!b||![a.latitude,a.longitude,b.latitude,b.longitude].every(Number.isFinite))return Infinity;
 const rad=Math.PI/180;
 return Math.sin((a.latitude-b.latitude)*rad/2)**2+
  Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((a.longitude-b.longitude)*rad/2)**2;
}
function route(orders){
 const rest=[...orders],out=[];
 let from=position||rest.find(o=>o.origin)?.origin;
 if(!rest.some(o=>o.id===preferred))preferred=null;
 while(rest.length){
  const rank=o=>o.id===preferred?-1:o.issue&&!o.issue.retried?5:waiting(o)?4:o.state==='dispatched'?0:o.ready&&o.point?1:priority(o);
  rest.sort((a,b)=>rank(a)-rank(b)||distance(from,a.point)-distance(from,b.point));
  const stop=rest.shift();
  out.push(stop);
  from=stop.point||from;
 }
 return out;
}
document.addEventListener('click',event=>{
 document.querySelectorAll('.orderOptions[open]').forEach(item=>{
  if(!item.contains(event.target))item.open=false;
 });
});
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 const item=document.querySelector('.orderOptions[open]');
 if(item){item.open=false;item.querySelector('summary').focus()}
});
function options(order,row,version){
 if(order.issue||order.previous_issue){
  const warning=document.createElement('p');
  warning.textContent=order.issue?.retried?'Neuer Zustellversuch':order.issue?'⚠ Gemeldet · '+order.issue.reason:'⚠ Frühere Lieferung · '+order.previous_issue;
  row.append(warning);
 }
 const more=document.createElement('details'),summary=document.createElement('summary');
 summary.setAttribute('aria-label','Optionen für Bestellung '+(order.number??order.id));
 summary.append(menu.querySelector('svg').cloneNode(true));
 const panel=document.createElement('div');
 panel.className='orderPanel';
 more.name='orderMenu';
 more.className='orderOptions';
 more.append(summary);
 const first=document.createElement('button');
 first.textContent=preferred===order.id?'Automatische Reihenfolge':'Auftrag vorziehen';
 first.onclick=()=>{
  preferred=preferred===order.id?null:order.id;
  void loadOrders();
 };
 panel.append(first);
 const point=order.point;
 if(Number.isFinite(point?.latitude)&&Number.isFinite(point?.longitude)){
  const maps=document.createElement('a');
  maps.href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(point.latitude+','+point.longitude);
  maps.target='_blank';
  maps.rel='noopener noreferrer';
  maps.className='driverPhone';
  maps.textContent='Route in Google Maps';
  panel.prepend(maps);
 }
 if(order.issue&&!order.issue.retried){
  const reported=document.createElement('p');
  reported.textContent=['Problem gemeldet',order.issue.reason,order.issue.note].filter(Boolean).join(' · ');
  panel.append(reported);
 }else if(order.paid&&['assigned','accepted','dispatched'].includes(order.state)){
  const heading=document.createElement('strong');
  heading.textContent='Problem melden';
  panel.append(heading);
  const form=document.createElement('form');
  form.innerHTML='<select aria-label="Lieferproblem" required><option value="">Problem auswählen</option><option>Kunde nicht da</option><option>Nicht erreichbar</option><option>Adresse unklar</option><option>Zugang versperrt</option><option>Sonstiges</option></select><input aria-label="Eigene Notiz" placeholder="Eigene Notiz (optional)" maxlength="300"><button>Problem melden</button><p role="status"></p>';
  const note=form.querySelector('input'),reason=form.querySelector('select'),save=form.querySelector('button');
  form.onsubmit=async e=>{
   e.preventDefault();
   if(save.disabled||loadVersion!==version)return;
   save.disabled=true;
   try{
    await request('issue',{orderId:order.id,revision:order.revision,reason:reason.value,note:note.value.trim()});
    if(loadVersion===version){preferred=null;await loadOrders()}
   }catch(error){form.querySelector('p').textContent=error.message;save.disabled=false}
  };
  note.oninput=()=>{if(!reason.value&&note.value.trim())reason.value='Sonstiges'};
  panel.append(form);
 }
 more.append(panel);
 row.append(more);
}
function renderOrder(order,list,version){
 const row=document.createElement('section'),title=document.createElement('h2'),status=document.createElement('p');
 const absent=order.issue?.reason==='Kunde nicht da'&&!order.issue.retried;
 const retry=absent&&order.state==='dispatched';
 row.dataset.stage=order.issue&&!order.issue.retried?'problem':waiting(order)?'waiting':order.state;
 title.textContent='Bestellung '+(order.number??order.id);
 status.textContent=[retry?'Zustellung offen':labels[order.state],order.paid?'Online bezahlt':'Testauftrag',...(order.destination||[])].filter(Boolean).join(' · ');
 if(order.paid&&!order.ready)status.textContent+=' · Küche bereitet vor';
 row.append(title,status);
 if(typeof order.phone==='string'&&/^\+?\d{5,15}$/.test(order.phone)){
  const phone=document.createElement('a');
  phone.className='driverPhone';
  phone.href='tel:'+order.phone;
  phone.textContent=order.phone;
  phone.setAttribute('aria-label','Kunden anrufen '+order.phone);
  row.append(phone);
 }
 if(next[order.state]&&!waiting(order)){
  const b=document.createElement('button');
  b.type='button';
  b.textContent=retry?'Erneut versuchen':actions[order.state];
  b.onclick=async()=>{
   if(advancing||version!==loadVersion)return;
   advancing=true;
   b.disabled=true;
   try{
    await request('advance',{orderId:order.id,state:retry?'retry':next[order.state],revision:order.revision});
    if(version===loadVersion){
     if(!retry&&order.state==='dispatched'&&order.point)position=order.point;
     await loadOrders();
    }
   }catch(e){
    if(version===loadVersion){$('message').textContent=e.message;b.disabled=false}
   }finally{advancing=false}
  };
  row.append(b);
 }
 options(order,row,version);
 list.append(row);
}
async function loadOrders(background=false){
 clearTimeout(refreshTimer);
 if(background&&(activeQR||advancing||document.hidden))return scheduleRefresh();
 const list=$('orders');
 if(!background){
  closeQR();
  loadVersion++;
  snapshot=null;
  list.replaceChildren();
 }
 const start=loadVersion;
 try{
  const result=await request('orders');
  if(start!==loadVersion||background&&(activeQR||advancing||document.hidden||result.duty?.onDuty!==false&&document.querySelector('.orderOptions[open]')))return;
  const data=JSON.stringify(result);
  if(background&&data===snapshot)return;
  if(result.duty){
   renderDuty(result.duty);
   if(!result.duty.onDuty){snapshot=data;loadVersion++;return}
  }
  checkAssignments(result);
  snapshot=data;
  const version=++loadVersion;
  list.replaceChildren();
  const orders=route(result.orders);
  for(const order of orders)if(!waiting(order)||order.id===preferred)renderOrder(order,list,version);
  for(const item of result.collections||[])collectionButton(item,list,version);
  for(const order of orders)if(waiting(order)&&order.id!==preferred)renderOrder(order,list,version);
  if(!result.orders.length&&!result.collections?.length)list.textContent='Noch keine Lieferungen zugewiesen.';
 }catch(e){
  if(start===loadVersion&&!activeQR&&(!background||!advancing)){snapshot=null;loadVersion++;list.textContent=e.message}
 }finally{scheduleRefresh()}
}
$('refreshOrders').onclick=()=>{closeMenu();return loadOrders()};
function showDriver(data){setupMenu(data);$('driverName').textContent=data.display_name;$('dashboard').hidden=false;$('login').hidden=true;$('activation').hidden=true;void loadOrders();}
async function submit(form,run){const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;$('message').textContent='Wird geprüft …';try{await run(Object.fromEntries(new FormData(form)));}catch(e){$('message').textContent=e.message;}finally{button.disabled=false;form.querySelector('input[type=password]').value='';}}
$('activate').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{const r=await request('activate',{token:invite,password:b.password});invite=null;$('activation').hidden=true;$('login').hidden=false;$('signIn').elements.restaurantId.value=r.restaurantId;$('signIn').elements.email.value=r.email;$('message').textContent='Zugang aktiviert. Melde dich jetzt an.';});};
$('signIn').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{try{await request('login',b)}catch(error){$('chooseBusiness').open=true;throw error}showDriver(await request('session'));$('message').textContent='';});};
$('logout').onclick=async()=>{closeQR();try{await request('logout',{});closeMenu();menu.hidden=true;known=null;position=null;preferred=null;signalId++;$('account').textContent='';$('times').textContent='';closeQR();clearTimeout(refreshTimer);loadVersion++;$('dashboard').hidden=true;$('orders').replaceChildren();$('login').hidden=false;$('message').textContent='Abgemeldet.';}catch(e){$('message').textContent=e.message;}};
if(!invite)request('session').then(showDriver).catch(()=>{});
