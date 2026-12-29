(()=>{
 const $=id=>document.getElementById(id);
 const token=()=>{try{return localStorage.getItem('bringness-pos-token');}catch{return null;}};
 let key=null, generation=0, busy=false, installPrompt=null, authorized=false, installed=false;
 const standalone=()=>Boolean(navigator.standalone||window.matchMedia?.('(display-mode: standalone)').matches||window.matchMedia?.('(display-mode: window-controls-overlay)').matches);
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
 function loggedOut(){authorized=false;installPrompt=null;closeInstallHelp();document.querySelector('link[rel=manifest]')?.remove();$('installPanel').hidden=true;$('install').hidden=true;generation++;$('orders').replaceChildren();$('controls').hidden=true;$('login').hidden=false;if($('ownerLogin'))$('ownerLogin').hidden=false;$('status').textContent='Bitte mit deinem Betriebsinhaberkonto anmelden. Die App bleibt dabei geöffnet.';}
 function error(e){if(!current()||[401,403].includes(e.status))loggedOut();else {$('status').textContent=e.message;if(!authorized&&$('retryEntry'))$('retryEntry').hidden=false;}}
 // A standalone app can have a separate storage context (e.g. on iPhone).
 // Authenticate on this very origin, without moving credentials or session tokens through URLs.
 const ownerLogin=$('ownerLogin');
 const ownerPasswordToggle=$('ownerPasswordToggle');
 function ownerPasswordVisible(visible){if(!$('ownerPassword'))return;$('ownerPassword').type=visible?'text':'password';if(ownerPasswordToggle){ownerPasswordToggle.dataset.visible=String(visible);ownerPasswordToggle.setAttribute('aria-label',visible?'Passwort ausblenden':'Passwort anzeigen');}}
 if(ownerPasswordToggle)ownerPasswordToggle.onclick=()=>ownerPasswordVisible($('ownerPassword').type==='password');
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
   // Reuse the password just verified by the normal owner login only on an installed app.
   // The server independently checks the owner role, session and account password.
   try{sessionStorage.removeItem('bringness-owner-app-admin');}catch{}
   if(standalone())try{
    const grantRes=await fetch('/api/v1/personnel/owner-app-unlock',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{authorization:'Bearer '+result.token,'content-type':'application/json'},body:JSON.stringify({password:$('ownerPassword').value})});
    if(grantRes.ok&&token()===previous){const grant=await grantRes.json();if(/^[a-f0-9]{64}$/.test(grant.unlockToken||'')&&Date.parse(grant.expiresAt)>Date.now())sessionStorage.setItem('bringness-owner-app-admin',JSON.stringify(grant));}
   }catch{}
   if(token()!==previous)throw Error('Die Anmeldung hat sich geändert. Bitte neu laden.');
   localStorage.setItem('bringness-pos-token',result.token);
   if(token()!==result.token)throw Error('Sitzungsspeicher blockiert. Bitte für Bringness erlauben.');
   location.reload();
  }catch(err){$('status').textContent=err.message||'Anmeldung fehlgeschlagen.';}
  finally{button.disabled=false;$('ownerPassword').value='';ownerPasswordVisible(false);}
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
     element('p',o.payment_status==='paid'?((o.payment_mode==='test'?'Testzahlung – keine Abbuchung · ':'')+(o.qr_ready_at?'Bereit':'Neu · bezahlt')):'Zahlungsstatus: '+o.payment_status));
    const list=document.createElement('ul');for(const i of o.items||[])list.append(element('li',i.quantity+' × '+i.name));card.append(list);
    card.append(element('p',[o.customer_address?.recipient,o.customer_address?.street,o.postcode,o.customer_address?.city].filter(Boolean).join(' · ')),
     element('strong',(o.total_cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'})));
    if(o.mode==='delivery'&&o.payment_status==='paid'&&['paid','test_paid'].includes(o.status))card.append(element('p',({assigned:'Fahrer zugewiesen',accepted:'Fahrer hat angenommen',dispatched:'Fahrer unterwegs',delivered:'Zugestellt'}[o.driver_state]||'Für Fahrer verfügbar')));
    if(o.payment_status==='paid'&&['paid','test_paid'].includes(o.status)&&(!o.qr_ready_at||!o.driver_state)){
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
 async function registration(){if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('Push wird von diesem Browser nicht unterstützt. Auf iPhone die App zunächst zum Home-Bildschirm hinzufügen.');const reg=await navigator.serviceWorker.register('./sw.js');if(reg.active)return reg;const worker=reg.installing||reg.waiting;if(!worker)throw Error('App-Dienst noch nicht bereit. Bitte erneut versuchen.');await new Promise((resolve,reject)=>{const check=()=>{if(reg.active||worker.state==='activated'){worker.removeEventListener('statechange',check);resolve();}else if(worker.state==='redundant'){worker.removeEventListener('statechange',check);reject(Error('App-Dienst konnte nicht gestartet werden.'));}};worker.addEventListener('statechange',check);check();});return reg;}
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
 function installState(){
  if(!authorized||!current())return;
  $('installPanel').hidden=false;
  const active=standalone()||installed;
  $('install').hidden=active;
  $('installHelp').hidden=true;
  $('installStatus').textContent=active?'Die Betreiber-App ist installiert bzw. im App-Fenster geöffnet.':'Installiere Bringness POS auf diesem Gerät. Das App-Symbol öffnet deine Kasse direkt.';
 }
 function showInstallHelp(){
  const apple=/iPhone|iPad|iPod/i.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  $('installHelp').textContent=apple?'In Safari: Teilen → Zum Home-Bildschirm → Hinzufügen. Öffne anschließend das Bringness-POS-Symbol.':'In Chrome oder Edge: Browsermenü (⋮/…) → App installieren bzw. Zum Startbildschirm hinzufügen. Auf Android bei Bedarf die Option „Installieren“ statt einer einfachen Verknüpfung wählen. Falls diese Option fehlt, öffne diese Seite in Chrome oder Edge (nicht im Inkognito-/Privatmodus).';
  $('installHelp').hidden=false;
  const dialog=$('installDialog'),steps=$('installSteps');
  if(!dialog||!steps)return;
  steps.replaceChildren(...(apple?[
   'Öffne diese Seite in Safari.',
   'Tippe auf Teilen – das Quadrat mit dem Pfeil nach oben.',
   'Wähle „Zum Home-Bildschirm“. Scrolle dafür bei Bedarf in der Liste nach unten.',
   'Bestätige mit „Hinzufügen“ und öffne danach das Bringness-POS-Symbol auf deinem Home-Bildschirm.'
  ]:[$('installHelp').textContent]).map(text=>element('li',text)));
  if(typeof dialog.showModal==='function'){if(!dialog.open)dialog.showModal();}
  else $('installHelp').scrollIntoView?.({block:'center'});
 }
 function closeInstallHelp(){const dialog=$('installDialog');if(dialog?.open)dialog.close();}
 if($('installDialogClose'))$('installDialogClose').onclick=closeInstallHelp;
 // Capture the browser's install event even when owner verification is still running.
 // It is only actionable after the existing owner API has confirmed access.
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;if(authorized&&current())installState();});
 window.addEventListener('appinstalled',()=>{installed=true;installPrompt=null;closeInstallHelp();installState();});
 $('install').onclick=async()=>{
  if(!authorized||!current()||standalone()||installed)return;
  if(!installPrompt){showInstallHelp();return;}
  const prompt=installPrompt;installPrompt=null;$('install').disabled=true;
  try{
   await prompt.prompt();
   const choice=await prompt.userChoice;
   if(!authorized||!current())return;
   if(choice?.outcome==='accepted'){installed=true;installState();}
   else showInstallHelp();
  }catch{if(authorized&&current())showInstallHelp();}
  finally{$('install').disabled=false;}
 };
 async function prepareApp(){
  const manifest=document.querySelector('link[rel=manifest]')||document.createElement('link');
  manifest.rel='manifest';manifest.href='./manifest.webmanifest';document.head.append(manifest);
  installState();
  if(!('serviceWorker' in navigator))return;
  // POS-wide navigation worker is online-only. Keep the existing, more specific
  // delivery worker registration and its push subscriptions intact.
  try{
   await navigator.serviceWorker.register('/pos/owner-app-sw.js',{scope:'/pos/'});
   await navigator.serviceWorker.register('./sw.js');
  }catch{if(authorized&&current())$('installStatus').textContent='Der App-Dienst konnte nicht geladen werden. Bitte lade die Seite erneut oder nutze Chrome, Edge oder Safari.';}
 }
 setInterval(()=>{if(!document.hidden&&!busy&&!$('controls').hidden)refresh();},12000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&!$('controls').hidden)refresh();});
 (async()=>{if(!session)return loggedOut();try{
  const data=await api('delivery-push');key=data.publicKey;authorized=true;
  void prepareApp();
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
