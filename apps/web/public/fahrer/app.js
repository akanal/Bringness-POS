'use strict';
const $=id=>document.getElementById(id);
let invite=/^#activate=([a-f0-9]{64})$/.exec(location.hash)?.[1];
if(invite){history.replaceState(null,'',location.pathname);$('activation').hidden=false;$('login').hidden=true;}
async function request(action,body){
 const response=await fetch('/api/v1/driver/'+action,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Fahrerzugang derzeit nicht verfügbar.');return data;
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
function renderTimes(){
 const format=ms=>new Date(ms).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
 $('times').textContent=settings.start?'Beginn '+format(settings.start):settings.last||'Noch keine Zeit notiert.';
 $('clock').textContent=settings.start?'Ende merken':'Beginn merken';
}
$('clock').onclick=()=>{
 const now=Date.now();
 if(settings.start){
  const minutes=Math.max(0,Math.floor((now-settings.start)/60000));
  const format=ms=>new Date(ms).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
  settings.last=format(settings.start)+' – '+format(now)+' · '+Math.floor(minutes/60)+' Std. '+minutes%60+' Min.';
  delete settings.start;
 }else settings.start=now;
 saveSettings();
 renderTimes();
};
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
 renderTimes();
 menu.hidden=false;
}
const melodies={falling:[880,660,440],chime:[523,659,784,1047],bell:[784,523],gentle:[392,494,587],pulse:[880,880]};
async function signal(test=false){
 const feedback=[];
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
  }catch{feedback.push('Ton derzeit nicht verfügbar.')}
 }
 if($('speechToggle').checked&&window.speechSynthesis){
  const speech=new SpeechSynthesisUtterance('Neue Lieferung');
  speech.lang='de-DE';window.speechSynthesis.speak(speech);
 }
 if($('vibrationToggle').checked&&!navigator.vibrate?.([120,80,120]))feedback.push('Vibration nicht verfügbar.');
 if(test&&'Notification' in window&&Notification.permission==='default'){
  try{await Notification.requestPermission()}catch{}
 }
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
function renderOrder(order,list,version){
 const row=document.createElement('section'),title=document.createElement('h2'),status=document.createElement('p');
 title.textContent='Bestellung '+(order.number??order.id);
 status.textContent=[labels[order.state],order.paid?'Online bezahlt':'Testauftrag',...(order.destination||[])].filter(Boolean).join(' · ');
 if(order.paid&&!order.ready)status.textContent+=' · Küche bereitet vor';
 row.append(title,status);
 if(next[order.state]&&!waiting(order)){
  const b=document.createElement('button');
  b.type='button';
  b.textContent=actions[order.state];
  b.onclick=async()=>{
   if(advancing||version!==loadVersion)return;
   advancing=true;
   b.disabled=true;
   try{
    await request('advance',{orderId:order.id,state:next[order.state],revision:order.revision});
    if(version===loadVersion)await loadOrders();
   }catch(e){
    if(version===loadVersion){$('message').textContent=e.message;b.disabled=false}
   }finally{advancing=false}
  };
  row.append(b);
 }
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
  if(start!==loadVersion||background&&(activeQR||advancing||document.hidden))return;
  const data=JSON.stringify(result);
  if(background&&data===snapshot)return;
  checkAssignments(result);
  snapshot=data;
  const version=++loadVersion;
  list.replaceChildren();
  const orders=result.orders.sort((a,b)=>priority(a)-priority(b));
  for(const order of orders)if(!waiting(order))renderOrder(order,list,version);
  for(const item of result.collections||[])collectionButton(item,list,version);
  for(const order of orders)if(waiting(order))renderOrder(order,list,version);
  if(!result.orders.length&&!result.collections?.length)list.textContent='Noch keine Lieferungen zugewiesen.';
 }catch(e){
  if(start===loadVersion&&!activeQR&&(!background||!advancing)){snapshot=null;loadVersion++;list.textContent=e.message}
 }finally{scheduleRefresh()}
}
$('refreshOrders').onclick=()=>{closeMenu();return loadOrders()};
function showDriver(data){setupMenu(data);$('driverName').textContent=data.display_name;$('dashboard').hidden=false;$('login').hidden=true;$('activation').hidden=true;void loadOrders();}
async function submit(form,run){const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;$('message').textContent='Wird geprüft …';try{await run(Object.fromEntries(new FormData(form)));}catch(e){$('message').textContent=e.message;}finally{button.disabled=false;form.querySelector('input[type=password]').value='';}}
$('activate').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{const r=await request('activate',{token:invite,password:b.password});invite=null;$('activation').hidden=true;$('login').hidden=false;$('signIn').elements.restaurantId.value=r.restaurantId;$('message').textContent='Zugang aktiviert. Melde dich jetzt an.';});};
$('signIn').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{await request('login',b);showDriver(await request('session'));$('message').textContent='';});};
$('logout').onclick=async()=>{closeQR();try{await request('logout',{});closeMenu();menu.hidden=true;known=null;$('account').textContent='';$('times').textContent='';closeQR();clearTimeout(refreshTimer);loadVersion++;$('dashboard').hidden=true;$('orders').replaceChildren();$('login').hidden=false;$('message').textContent='Abgemeldet.';}catch(e){$('message').textContent=e.message;}};
if(!invite)request('session').then(showDriver).catch(()=>{});
