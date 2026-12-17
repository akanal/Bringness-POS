'use strict';
const $=id=>document.getElementById(id);
let invite=/^#activate=([a-f0-9]{64})$/.exec(location.hash)?.[1];
if(invite){history.replaceState(null,'',location.pathname);$('activation').hidden=false;$('login').hidden=true;}
async function request(action,body){
 const response=await fetch('/api/v1/driver/'+action,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Fahrerzugang derzeit nicht verfügbar.');return data;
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
$('refreshOrders').onclick=()=>loadOrders();
function showDriver(data){$('driverName').textContent=data.display_name;$('dashboard').hidden=false;$('login').hidden=true;$('activation').hidden=true;void loadOrders();}
async function submit(form,run){const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;$('message').textContent='Wird geprüft …';try{await run(Object.fromEntries(new FormData(form)));}catch(e){$('message').textContent=e.message;}finally{button.disabled=false;form.querySelector('input[type=password]').value='';}}
$('activate').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{const r=await request('activate',{token:invite,password:b.password});invite=null;$('activation').hidden=true;$('login').hidden=false;$('signIn').elements.restaurantId.value=r.restaurantId;$('message').textContent='Zugang aktiviert. Melde dich jetzt an.';});};
$('signIn').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{await request('login',b);showDriver(await request('session'));$('message').textContent='';});};
$('logout').onclick=async()=>{closeQR();try{await request('logout',{});closeQR();clearTimeout(refreshTimer);loadVersion++;$('dashboard').hidden=true;$('orders').replaceChildren();$('login').hidden=false;$('message').textContent='Abgemeldet.';}catch(e){$('message').textContent=e.message;}};
if(!invite)request('session').then(showDriver).catch(()=>{});
