(()=>{
 const query=new URLSearchParams(location.search);
 const externalChannels=!(document.documentElement.dataset.bringnessEdition==='download'||query.get('desktop')==='1'||query.get('edition')==='download'||window.offlinePOS);
 const groups=[['business','Betrieb & Produkte'],...(externalChannels?[['marketplaces','Marktplätze']]:[]),['devices','Geräte & Anzeigen'],['access','Mitarbeiter & Zugriff'],['finance','Zahlung & Buchhaltung'],['account','Konto & Module']];
 const classify=card=>card.dataset.settingsGroup||(
  card.matches('#posSettingsOperations')||card.querySelector('#openDisplaySettings,#customerDisplayEnabled')?'devices':
  card.querySelector('#openPersonnelSettings,#onlineGrant,#onlineGrantState,#waiterAccountForm')?'access':
  card.querySelector('#openFiscalSettings')?'finance':'business');
 // Personal access uses existing server provisioning; plain installation links grant no access.
 function addAppSending(card,{title,path,session,current,restaurants}){
  const driver=path==='/fahrer/',rid=()=>document.getElementById('restaurant')?.value||'';
  const allowed=id=>current()&&restaurants.some(r=>r.id===id);
  const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
  const form=document.createElement('form');form.dataset.appInvitation=driver?'driver':'waiter';
  const name=document.createElement('input');name.required=driver;name.maxLength=100;name.minLength=2;name.placeholder='Name des Fahrers';name.setAttribute?.('aria-label','Name des Fahrers');
  const email=document.createElement('input');email.type='email';email.required=true;email.maxLength=254;email.placeholder='E-Mail des Mitarbeiters';email.setAttribute?.('aria-label','E-Mail des Mitarbeiters');
  const channel=document.createElement('select');channel.setAttribute?.('aria-label','Versandweg');
  for(const [value,label] of [['email','Neue Einladung per E-Mail'],['install','App-Link per E-Mail (bestehender Zugang)'],['share','Persönlichen Link zum Teilen erstellen']]){const opt=el('option',label);opt.value=value;channel.append(opt);}
  channel.onchange=()=>{name.required=driver&&channel.value!=='install';name.hidden=driver&&channel.value==='install';name.disabled=driver&&channel.value==='install';};
  const submit=el('button','App versenden');submit.type='submit';submit.className='primary';
  const status=el('p','');status.setAttribute?.('role','status');
  const resultBox=document.createElement('div');resultBox.hidden=true;
  const textBox=document.createElement('input');textBox.type='text';textBox.readOnly=true;textBox.setAttribute?.('aria-label','Einladungslink');
  const copy=el('button','Link kopieren');copy.type='button';
  const whatsapp=el('button','Per WhatsApp teilen');whatsapp.type='button';
  const share=el('button','Weitere Versandwege');share.type='button';
  resultBox.append(textBox,copy,whatsapp,share);
  let link='',linkBusiness='',expires=0;
  function clear(){link='';linkBusiness='';expires=0;textBox.value='';resultBox.hidden=true;}
  function activeLink(){if(!allowed(linkBusiness)||rid()!==linkBusiness||Date.now()>=expires){clear();status.textContent='Betrieb, Anmeldung oder Gültigkeit hat sich geändert. Bitte Link erneut erstellen.';return '';}return link;}
  function expose(url,business,expiration){link=url;linkBusiness=business;expires=expiration;textBox.value=url;resultBox.hidden=false;}
  copy.onclick=async()=>{const value=activeLink();if(!value)return;try{await navigator.clipboard.writeText(value);status.textContent='Link kopiert. Nur an den vorgesehenen Mitarbeiter senden.';}catch{status.textContent='Link im Feld markieren und kopieren.';}};
  whatsapp.onclick=()=>{const value=activeLink();if(!value)return;window.open('https://wa.me/?text='+encodeURIComponent(title+' – Auf dem Smartphone öffnen und installieren: '+value),'_blank','noopener,noreferrer');};
  share.onclick=async()=>{const value=activeLink();if(!value)return;if(!navigator.share){status.textContent='Bitte Link kopieren oder WhatsApp wählen.';return;}try{await navigator.share({title,text:'Auf dem Smartphone öffnen und installieren:',url:value});}catch{}};
  const existing=el('button','Installationslink für bestehenden Zugang');existing.type='button';
  existing.onclick=()=>{const business=rid();if(!allowed(business)){clear();status.textContent='Bitte zuerst einen eigenen Betrieb auswählen.';return;}const url=new URL(path,'https://bringness.de');if(driver)url.searchParams.set('restaurantId',business);expose(url.href,business,Infinity);status.textContent='Für bereits aktivierte Mitarbeiter. Anmeldung mit eigenem Zugang erforderlich.';};
  form.onsubmit=async e=>{
   e.preventDefault();if(submit.disabled)return;clear();const restaurantId=rid(),delivery=channel.value||'email';
   if(!allowed(restaurantId)){status.textContent='Bitte zuerst einen eigenen Betrieb auswählen.';return;}
   if(!['email','share','install'].includes(delivery))return;
   submit.disabled=true;
   try{
    if(delivery==='share'&&typeof window.ensurePersonnelAccess==='function'&&!await window.ensurePersonnelAccess())return;
    if(!allowed(restaurantId)||rid()!==restaurantId)return;
    const response=await fetch(driver?'/api/v1/driver/invite':'/api/v1/waiters',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{authorization:'Bearer '+session,'content-type':'application/json'},body:JSON.stringify({restaurantId,email:email.value.trim(),...(driver?{name:name.value.trim()}:{}),delivery})});
    const data=await response.json();
    if(!allowed(restaurantId)||rid()!==restaurantId)return;
    if(!response.ok)throw Error(data.error||'Einladung fehlgeschlagen.');
    if(delivery==='install'){status.textContent='App-Link zum E-Mail-Versand angefordert. Der Versand erfolgt über den Bringness-Mailserver; bitte auch Spam prüfen.';}
    else if(delivery==='email'){status.textContent='Einladung zum E-Mail-Versand gespeichert. Der Mitarbeiter kann die App über den persönlichen Link installieren.';}
    else{
     const url=new URL(data.invitationLink),expiration=Date.parse(data.expiresAt);
     if(!['https://bringness.de','https://bringness-pos.de'].includes(url.origin)||url.pathname!==path||!/^#activate=[a-f0-9]{64}$/.test(url.hash)||!Number.isFinite(expiration)||expiration<=Date.now())throw Error('Einladungslink konnte nicht bestätigt werden. Bitte Zugang in der Mitarbeiterverwaltung prüfen.');
     expose(url.href,restaurantId,expiration);status.textContent='Persönlicher Einmal-Link (48 Stunden gültig). Nur an den vorgesehenen Mitarbeiter senden.';
    }
    form.reset();channel.onchange();
   }catch(error){if(allowed(restaurantId)&&rid()===restaurantId)status.textContent=error.message||'Einladung konnte nicht bestätigt werden. Vor Wiederholung den Zugang prüfen.';}
   finally{submit.disabled=false;}
  };
  if(driver)form.append(name);
  form.append(email,channel,submit);card.append(form,existing,status,resultBox);
  document.getElementById('restaurant')?.addEventListener?.('change',clear);
  window.addEventListener('storage',clear);
 }
 async function addOwnerApps(area,shell){
  const session=localStorage.getItem('bringness-pos-token');
  if(!externalChannels||!session)return;
  const current=()=>area.isConnected&&shell.isConnected&&document.body.dataset.posView==='einstellungen'&&session===localStorage.getItem('bringness-pos-token');
  try{
   const response=await fetch('/api/v1/pos/delivery-push',{headers:{authorization:'Bearer '+session},cache:'no-store'});
   if(!response.ok||!current())return;
   const data=await response.json();if(!current()||!Array.isArray(data.restaurants))return;
   const group=document.createElement('details');group.className='pos-settings-group';group.dataset.settingsSection='apps';
   const summary=document.createElement('summary');summary.textContent='Apps';
   const body=document.createElement('div');body.className='pos-settings-group-body';
   const entries=[
    ['Betreiber-App','Installierbare Bringness-POS-App mit der gewohnten Kassenoberfläche und Lieferbestellungen.','/pos/lieferapp/index.html','Betreiber-App öffnen / installieren'],
    ['Kellner-App','Persönlichen Servicezugang einladen oder Installationslink versenden.','/service/','Kellner-App öffnen'],
    ['Fahrer-App','Persönlichen Fahrerzugang einladen oder Installationslink versenden.','/fahrer/','Fahrer-App öffnen']
   ];
   for(const [title,description,path,label] of entries){
    const card=document.createElement('div');card.className='modulecard';
    const heading=document.createElement('h3');heading.textContent=title;
    const info=document.createElement('p');info.textContent=description;
    const link=document.createElement('a');link.textContent=path.includes('/lieferapp/')?'Kasse öffnen':label;link.href=path;
    link.onclick=e=>{if(!current()){e.preventDefault();group.remove();return;}if(path.includes('/lieferapp/')){const id=document.getElementById('restaurant')?.value;if(data.restaurants.some(r=>r.id===id))link.href=path+'?restaurantId='+encodeURIComponent(id);}};
    const install=document.createElement('p');install.className='muted';install.textContent=path.includes('/lieferapp/')?'Auf diesem Gerät installieren und anschließend über das Bringness-POS-App-Symbol starten.':'Auf dem jeweiligen Smartphone öffnen und im Browsermenü zum Home-Bildschirm hinzufügen bzw. installieren. Persönliche Anmeldung erforderlich.';
    card.append(heading,info,link,install);
    if(path.includes('/lieferapp/')){
     const setup=document.createElement('a');setup.textContent='Betreiber-App installieren';setup.className='primary';setup.style.display='inline-block';setup.style.padding='12px 16px';setup.style.borderRadius='10px';setup.style.background='#12633b';setup.style.color='#fff';setup.style.fontWeight='650';setup.href=path+'?install=1';
     setup.onclick=e=>{if(!current()){e.preventDefault();group.remove();return;}const id=document.getElementById('restaurant')?.value;setup.href=path+'?install=1'+(data.restaurants.some(r=>r.id===id)?'&restaurantId='+encodeURIComponent(id):'');};
     card.append(setup);
     const notifications=document.createElement('a');notifications.textContent='Lieferbestellungen & Benachrichtigungen';notifications.href=path+'?view=lieferungen';notifications.style.display='block';notifications.style.marginTop='10px';notifications.onclick=e=>{if(!current()){e.preventDefault();group.remove();return;}const id=document.getElementById('restaurant')?.value;notifications.href=path+'?view=lieferungen'+(data.restaurants.some(r=>r.id===id)?'&restaurantId='+encodeURIComponent(id):'');};card.append(notifications);
    }else addAppSending(card,{title,path,session,current,restaurants:data.restaurants});
    body.append(card);
   }
   group.append(summary,body);shell.append(group);
   window.addEventListener('storage',()=>{if(!current())group.remove();});
  }catch{}
 }
 window.bnGroupPosSettings=area=>{
  if(!area||document.body.dataset.posView!=='einstellungen')return;
  let shell=area.querySelector(':scope > .pos-settings-groups');
  if(!shell){shell=document.createElement('div');shell.className='pos-settings-groups';for(const [id,label]of groups){const group=document.createElement('details');group.className='pos-settings-group';group.dataset.settingsSection=id;const summary=document.createElement('summary');summary.textContent=label;const body=document.createElement('div');body.className='pos-settings-group-body';group.append(summary,body);shell.append(group);}area.prepend(shell);void addOwnerApps(area,shell);}
  for(const card of [...area.children]){if(card===shell||!card.classList.contains('modulecard'))continue;const group=classify(card),target=shell.querySelector('[data-settings-section="'+(groups.some(([id])=>id===group)?group:'business')+'"] .pos-settings-group-body');target.append(card);}
 };
 const observer=new MutationObserver(()=>{const area=document.getElementById('moduleBody');if(area?.querySelector('.pos-settings-groups'))window.bnGroupPosSettings(area);});observer.observe(document.body,{childList:true,subtree:true});
})();
