'use strict';
const $=id=>document.getElementById(id);
let invite=/^#activate=([a-f0-9]{64})$/.exec(location.hash)?.[1];
if(invite){history.replaceState(null,'',location.pathname);$('activation').hidden=false;$('login').hidden=true;}
async function request(action,body){
 const response=await fetch('/api/v1/driver/'+action,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Fahrerzugang derzeit nicht verfügbar.');return data;
}
function showDriver(data){$('driverName').textContent=data.display_name;$('dashboard').hidden=false;$('login').hidden=true;$('activation').hidden=true;}
async function submit(form,run){const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;$('message').textContent='Wird geprüft …';try{await run(Object.fromEntries(new FormData(form)));}catch(e){$('message').textContent=e.message;}finally{button.disabled=false;form.querySelector('input[type=password]').value='';}}
$('activate').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{const r=await request('activate',{token:invite,password:b.password});invite=null;$('activation').hidden=true;$('login').hidden=false;$('signIn').elements.restaurantId.value=r.restaurantId;$('message').textContent='Zugang aktiviert. Melde dich jetzt an.';});};
$('signIn').onsubmit=e=>{e.preventDefault();void submit(e.currentTarget,async b=>{await request('login',b);showDriver(await request('session'));$('message').textContent='';});};
$('logout').onclick=async()=>{try{await request('logout',{});$('dashboard').hidden=true;$('login').hidden=false;$('message').textContent='Abgemeldet.';}catch(e){$('message').textContent=e.message;}};
if(!invite)request('session').then(showDriver).catch(()=>{});
