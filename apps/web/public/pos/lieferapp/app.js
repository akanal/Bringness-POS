(()=>{
 const $=id=>document.getElementById(id);
 const token=()=>{try{return localStorage.getItem('bringness-pos-token');}catch{return null;}};
 let key=null, generation=0, busy=false, installPrompt=null, authorized=false;
 const session=token();
 const preference='bringness-owner-app-business';
 function rememberBusiness(){if(!authorized||!current())return;try{localStorage.setItem(preference,$('business').value);}catch{}updateNavigation();}
 function updateNavigation(){for(const link of document.querySelectorAll('[data-pos-view]')){const url=new URL('/pos/',location.origin);url.searchParams.set('view',link.dataset.posView);url.searchParams.set('restaurantId',$('business').value);url.searchParams.set('ownerApp','1');link.href=url.pathname+url.search;}}
 const current=()=>session===token();
 async function api(path,method='GET',body){
  if(!session||!current())throw Error('Bitte neu anmelden.');
  const response=await fetch('/api/v1/pos/'+path,{method,cache:'no-store',credentials:'same-origin',headers:{authorization:'Bearer '+session,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!current())throw Error('Bitte neu anmelden.');
  if(!response.ok)throw Object.assign(Error(data.error||'Anfrage fehlgeschlagen.'),{status:response.status});return data;
 }
 function loggedOut(){authorized=false;installPrompt=null;document.querySelector('link[rel=manifest]')?.remove();$('install').hidden=true;generation++;$('orders').replaceChildren();$('controls').hidden=true;$('login').hidden=false;if($('ownerLogin'))$('ownerLogin').hidden=false;$('status').textContent='Bitte mit deinem Betriebsinhaberkonto anmelden. Die App bleibt dabei geöffnet.';}
 function error(e){if(!current()||[401,403].includes(e.status))loggedOut();else {$('status').textContent=e.message;if(!authorized&&$('retryEntry'))$('retryEntry').hidden=false;}}
 // A standalone app can have a separate storage context (e.g. on iPhone).
 // Authenticate on this very origin, without moving credentials or session tokens through URLs.
 const ownerLogin=$('ownerLogin');
 if(ownerLogin)ownerLogin.onsubmit=async e=>{
  e.preventDefault();const button=$('ownerLoginSubmit');if(button.disabled)return;
  button.disabled=true;const previous=token();
  try{
   $('status').textContent='Anmeldung wird geprüft …';
   const response=await fetch('/api/v1/auth/login',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('ownerEmail').value.trim(),password:$('ownerPassword').value})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'Anmeldung fehlgeschlagen.');
   if(result.user?.role!=='owner'||typeof result.token!=='string'||!result.token)throw Error('Diese App ist ausschließlich für Betriebsinhaber verfügbar.');
   if(token()!==previous)throw Error('Die Anmeldung hat sich geändert. Bitte neu laden.');
   // Verify the exact owner API before storing any replacement session.
   const check=await fetch('/api/v1/pos/delivery-push',{credentials:'same-origin',cache:'no-store',headers:{authorization:'Bearer '+result.token}});
   if(!check.ok||token()!==previous)throw Error('Inhaberberechtigung konnte nicht bestätigt werden. Bitte erneut versuchen.');
   localStorage.setItem('bringness-pos-token',result.token);
   if(token()!==result.token)throw Error('Sitzungsspeicher blockiert. Bitte für Bringness erlauben.');
   location.reload();
  }catch(err){$('status').textContent=err.message||'Anmeldung fehlgeschlagen.';}
  finally{button.disabled=false;$('ownerPassword').value='';}
 };
 const element=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
 async function refresh(){
  if(!current())return loggedOut();
  const rid=$('business').value, request=++generation;
  if(!rid)return;
  try{
   const data=await api('delivery-app/orders?restaurantId='+encodeURIComponent(rid));
   if(request!==generation||!current()||rid!==$('business').value)return;
   $('orders').replaceChildren();
   const orders=data.orders.filter(o=>!o.pickup_collected_at);
   if(!orders.length)$('orders').append(element('p','Keine offenen Liefer- oder Abholbestellungen.'));
   for(const o of orders){
    const card=element('article','');
    card.append(element('h2',(o.mode==='pickup'?'Abholung':'Lieferung')+' · '+new Date(o.created_at).toLocaleString('de-DE')),
     element('p',o.payment_status==='paid'?(o.qr_ready_at?'Bereit':'Neu · bezahlt'):'Zahlungsstatus: '+o.payment_status));
    const list=document.createElement('ul');for(const i of o.items||[])list.append(element('li',i.quantity+' × '+i.name));card.append(list);
    card.append(element('p',[o.customer_address?.recipient,o.customer_address?.street,o.postcode,o.customer_address?.city].filter(Boolean).join(' · ')),
     element('strong',(o.total_cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'})));
    if(o.payment_status==='paid'&&o.status==='paid'){
     const button=element('button',o.qr_ready_at?(o.mode==='pickup'?'Abgeholt':'Geliefert'):(o.mode==='pickup'?'Abholbereit':'Lieferbereit'));
     button.onclick=async()=>{if(busy||request!==generation||!current())return;busy=true;button.disabled=true;try{await api('delivery-app/orders/'+encodeURIComponent(o.id)+'/fulfillment','POST',{status:o.qr_ready_at?'complete':'ready'});await refresh();}catch(e){error(e);}finally{busy=false;button.disabled=false;}};
     card.append(button);
    }
    $('orders').append(card);
   }
   $('status').textContent='Aktualisiert · '+new Date().toLocaleTimeString('de-DE');
  }catch(e){if(request===generation){$('orders').replaceChildren();error(e);}}
 }
 const decode=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
 async function registration(){if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('Push wird von diesem Browser nicht unterstützt. Auf iPhone die App zunächst zum Home-Bildschirm hinzufügen.');await navigator.serviceWorker.register('./sw.js');return navigator.serviceWorker.ready;}
 $('enable').onclick=async()=>{
  const rid=$('business').value;$('enable').disabled=true;
  let sub;
  try{
   if(!authorized||!key||!rid)throw Error('Push ist derzeit nicht verfügbar.');
   if(!('Notification' in window))throw Error('Auf diesem Gerät ist Push nicht verfügbar. Auf iPhone zunächst zum Home-Bildschirm hinzufügen.');
   if(await Notification.requestPermission()!=='granted')throw Error('Benachrichtigungen wurden nicht erlaubt.');
   const reg=await registration();sub=await reg.pushManager.getSubscription();
   if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(key)});
   if(rid!==$('business').value||!current())throw Error('Betrieb oder Anmeldung wurde geändert.');
   await api('delivery-push','POST',{restaurantId:rid,subscription:sub.toJSON()});
   $('pushStatus').textContent='Benachrichtigungen für den ausgewählten Betrieb sind aktiviert. Bei Sitzungsablauf bitte erneut anmelden und aktivieren.';
  }catch(e){if([401,403].includes(e.status))loggedOut();else $('pushStatus').textContent=e.message;}finally{$('enable').disabled=false;}
 };
 $('disable').onclick=async()=>{
  $('disable').disabled=true;
  try{const reg=await registration(),sub=await reg.pushManager.getSubscription();if(sub){await api('delivery-push','DELETE',{endpoint:sub.endpoint});await sub.unsubscribe();}$('pushStatus').textContent='Benachrichtigungen deaktiviert.';}
  catch(e){$('pushStatus').textContent=e.message;}finally{$('disable').disabled=false;}
 };
 $('business').onchange=()=>{rememberBusiness();$('orders').replaceChildren();$('pushStatus').textContent='Für diesen Betrieb Benachrichtigungen ausdrücklich aktivieren. Die letzte Aktivierung bleibt bis zur Deaktivierung gültig.';refresh();};
 $('refresh').onclick=refresh;
 if($('retryEntry'))$('retryEntry').onclick=()=>location.reload();
 window.addEventListener('storage',()=>{if(!current())loggedOut();});
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();if(!authorized)return;installPrompt=e;$('install').hidden=false;});
 $('install').onclick=async()=>{if(authorized&&current()&&installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true;}};
 setInterval(()=>{if(!document.hidden&&!busy&&!$('controls').hidden)refresh();},12000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&!$('controls').hidden)refresh();});
 (async()=>{if(!session)return loggedOut();try{
  const data=await api('delivery-push');key=data.publicKey;authorized=true;
  const manifest=document.createElement('link');manifest.rel='manifest';manifest.href='./manifest.webmanifest';document.head.append(manifest);
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
  if(!data.restaurants.length){$('status').textContent='Kein Betrieb vorhanden.';return;}
  for(const r of data.restaurants){const option=element('option',r.name);option.value=r.id;$('business').append(option);}
  let remembered='';try{remembered=localStorage.getItem(preference)||'';}catch{}
  const requested=new URL(location.href).searchParams.get('restaurantId');const selected=[requested,remembered].find(id=>data.restaurants.some(r=>r.id===id));if(selected)$('business').value=selected;rememberBusiness();
  const entry=new URL(location.href);
  if(entry.searchParams.get('install')!=='1'&&entry.searchParams.get('view')!=='lieferungen'){
   if(!authorized||!current())return loggedOut();
   const cash=new URL('/pos/',location.origin);cash.searchParams.set('view','kasse');cash.searchParams.set('restaurantId',$('business').value);cash.searchParams.set('ownerApp','1');
   location.replace(cash.pathname+cash.search);return;
  }
  $('controls').hidden=false;$('enable').disabled=!key;await refresh();
 }catch(e){error(e);}})();
})();
