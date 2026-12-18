'use strict';
const $=id=>document.getElementById(id);
const validBusiness=value=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value||'');
const businessKey='bringness-driver-business';
function rememberBusiness(value){if(validBusiness(value))try{localStorage.setItem(businessKey,value);}catch{}}
let suggested=new URLSearchParams(location.search).get('restaurantId');try{if(!validBusiness(suggested))suggested=localStorage.getItem(businessKey);}catch{}
if(validBusiness(suggested))$('signIn').elements.restaurantId.value=suggested;
let invite=/^#activate=([a-f0-9]{64})$/.exec(location.hash)?.[1];
if(invite){history.replaceState(null,'',location.pathname);$('activation').hidden=false;$('login').hidden=true;}
async function request(action,body){
 const response=await fetch('/api/v1/driver/'+action,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Fahrerzugang derzeit nicht verfügbar.');return data;
}
let loadVersion=0;
function collectionButton(item,list,version){
 const b=document.createElement('button'),img=document.createElement('img');
 b.textContent='QR-Zahlung · '+(item.cents/100).toFixed(2).replace('.',',')+' € · '+item.id.slice(0,8);
 b.onclick=async()=>{
  b.disabled=true;
  try{
   const data=await request('qr',{id:item.id});
   if(version!==loadVersion||data.cents!==item.cents)return;
   img.alt='Mollie-Zahlungslink';img.src=data.qr;b.after(img);
   setTimeout(()=>{img.remove();if(version===loadVersion)loadOrders()},30000);
  }catch(e){$('message').textContent=e.message;await loadOrders()}
 };
 list.append(b);
}
async function loadOrders(){const version=++loadVersion,list=$('orders');list.replaceChildren();try{const result=await request('orders');const labels={assigned:'Zugewiesen',accepted:'Angenommen',dispatched:'Unterwegs',delivered:'Zugestellt'},next={assigned:'accepted',accepted:'dispatched',dispatched:'delivered'};if(version!==loadVersion)return;for(const item of result.collections||[])collectionButton(item,list,version);if(!result.orders.length&&!result.collections?.length)list.textContent='Noch keine Lieferungen zugewiesen.';for(const order of result.orders){const row=document.createElement('section'),title=document.createElement('h2'),status=document.createElement('p');title.textContent='Bestellung '+(order.number??order.id);status.textContent=[labels[order.state],order.paid?'Online bezahlt':'Testauftrag',...(order.destination||[])].filter(Boolean).join(' · ');if(order.paid&&!order.ready)status.textContent+=' · Küche bereitet vor';row.append(title,status);if(next[order.state]&&!(order.paid&&!order.ready&&order.state==="accepted")){const b=document.createElement('button');b.type='button';b.textContent=labels[next[order.state]];b.onclick=async()=>{b.disabled=true;try{await request('advance',{orderId:order.id,state:next[order.state],revision:order.revision});await loadOrders();}catch(e){$('message').textContent=e.message;b.disabled=false;}};row.append(b);}list.append(row);}}catch(e){list.textContent=e.message;}}
$('refreshOrders').onclick=loadOrders;
function showDriver(data){$('driverName').textContent=data.display_name;$('dashboard').hidden=false;$('login').hidden=true;$('activation').hidden=true;void loadOrders();}
async function submit(form,run){const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;$('message').textContent='Wird geprüft …';try{await run(Object.fromEntries(new FormData(form)));}catch(e){$('message').textContent=e.message;}finally{button.disabled=false;form.querySelector('input[type=password]').value='';}}
$('activate').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{const r=await request('activate',{token:invite,password:b.password});invite=null;$('activation').hidden=true;$('login').hidden=false;$('signIn').elements.restaurantId.value=r.restaurantId;rememberBusiness(r.restaurantId);$('message').textContent='Zugang aktiviert. Melde dich jetzt an.';});};
$('signIn').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{await request('login',b);rememberBusiness(b.restaurantId);showDriver(await request('session'));$('message').textContent='';});};
$('logout').onclick=async()=>{try{await request('logout',{});loadVersion++;$('dashboard').hidden=true;$('orders').replaceChildren();$('login').hidden=false;$('message').textContent='Abgemeldet.';}catch(e){$('message').textContent=e.message;}};
if(!invite)request('session').then(showDriver).catch(()=>{});
