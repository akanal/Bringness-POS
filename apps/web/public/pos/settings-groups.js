(()=>{
 const query=new URLSearchParams(location.search);
 const externalChannels=!(document.documentElement.dataset.bringnessEdition==='download'||query.get('desktop')==='1'||query.get('edition')==='download'||window.offlinePOS);
 const groups=[['business','Betrieb & Produkte'],...(externalChannels?[['marketplaces','Marktplätze']]:[]),['devices','Geräte & Anzeigen'],['access','Mitarbeiter & Zugriff'],['finance','Zahlung & Buchhaltung'],['account','Konto & Module']];
 const classify=card=>card.dataset.settingsGroup||(
  card.matches('#posSettingsOperations')||card.querySelector('#openDisplaySettings,#customerDisplayEnabled')?'devices':
  card.querySelector('#openPersonnelSettings,#onlineGrant,#onlineGrantState,#waiterAccountForm')?'access':
  card.querySelector('#openFiscalSettings')?'finance':'business');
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
    ['Betreiber-App','Eigene Kasse und Lieferbestellungen unterwegs öffnen.','/pos/lieferapp/index.html','Betreiber-App öffnen / installieren'],
    ['Kellner-App','Kellner per E-Mail zu diesem Betrieb einladen.','/service/','Kellner-App öffnen'],
    ['Fahrer-App','Fahrer per E-Mail zu diesem Betrieb einladen.','/fahrer/','Fahrer-App öffnen']
   ];
   for(const [title,description,path,label] of entries){
    const card=document.createElement('div');card.className='modulecard';
    const heading=document.createElement('h3');heading.textContent=title;
    const info=document.createElement('p');info.textContent=description;
    const link=document.createElement('a');link.textContent=label;link.href=path;
    link.onclick=e=>{if(!current()){e.preventDefault();group.remove();return;}if(path.includes('/lieferapp/')){const id=document.getElementById('restaurant')?.value;if(data.restaurants.some(r=>r.id===id))link.href=path+'?restaurantId='+encodeURIComponent(id);}};
    const install=document.createElement('p');install.className='muted';install.textContent='Auf dem jeweiligen Smartphone öffnen und im Browsermenü zum Home-Bildschirm hinzufügen bzw. installieren. Persönliche Anmeldung erforderlich.';
    card.append(heading,info,link,install);
    if(path.includes('/lieferapp/')){
     const setup=document.createElement('a');setup.textContent='Kassen-App installieren / Benachrichtigungen';setup.href=path+'?install=1';
     setup.onclick=e=>{if(!current()){e.preventDefault();group.remove();return;}const id=document.getElementById('restaurant')?.value;setup.href=path+'?install=1'+(data.restaurants.some(r=>r.id===id)?'&restaurantId='+encodeURIComponent(id):'');};
     card.append(setup);
    }
    if(!path.includes('/lieferapp/')){
     const driver=path==='/fahrer/';
     const form=document.createElement('form');form.dataset.appInvitation=driver?'driver':'waiter';
     const emailLabel=document.createElement('label');emailLabel.textContent='E-Mail-Adresse';
     const email=document.createElement('input');email.type='email';email.required=true;email.autocomplete='email';email.name='email';email.maxLength=254;emailLabel.append(email);form.append(emailLabel);
     let name;
     if(driver){const nameLabel=document.createElement('label');nameLabel.textContent='Name des Fahrers';name=document.createElement('input');name.required=true;name.minLength=2;name.maxLength=100;name.name='name';nameLabel.append(name);form.append(nameLabel);}
     const send=document.createElement('button');send.type='submit';send.textContent='Einladung senden';
     const status=document.createElement('p');status.setAttribute('role','status');form.append(send,status);
     let busy=false,uncertain=false;
     form.onsubmit=async event=>{
      event.preventDefault();if(busy||uncertain||!form.reportValidity())return;
      if(!current()){group.remove();return;}
      const restaurantId=document.getElementById('restaurant')?.value;
      if(!data.restaurants.some(r=>r.id===restaurantId)){status.textContent='Bitte zuerst einen eigenen Betrieb auswählen.';return;}
      busy=true;send.disabled=true;status.textContent='Einladung wird angefordert …';
      try{
       const response=await fetch(driver?'/api/v1/driver/invite':'/api/v1/waiters',{method:'POST',headers:{authorization:'Bearer '+session,'content-type':'application/json'},body:JSON.stringify({restaurantId,email:email.value.trim(),...(driver?{name:name.value.trim()}:{})})});
       if(!current()||restaurantId!==document.getElementById('restaurant')?.value){group.remove();return;}
       let result;try{result=await response.json();}catch{uncertain=true;throw Error('Versandstatus unklar. Bitte den bestehenden Mitarbeiterzugang prüfen, bevor du erneut einlädst.');}
       if(!response.ok){if(response.status>=500)uncertain=true;throw Error(result.error||'Einladung konnte nicht bestätigt werden.');}
       status.textContent='Einladung für den E-Mail-Versand gespeichert. Der persönliche Link ist 48 Stunden gültig. Der Mitarbeiter öffnet ihn auf seinem Handy und legt sein eigenes Passwort fest.';
       email.value='';if(name)name.value='';
      }catch(error){if(!current()||restaurantId!==document.getElementById('restaurant')?.value){group.remove();return;}if(error instanceof TypeError)uncertain=true;status.textContent=uncertain?'Versandstatus unklar. Bitte den bestehenden Mitarbeiterzugang prüfen, bevor du erneut einlädst.':error.message;}
      finally{busy=false;send.disabled=uncertain;}
     };
     card.append(form);
    }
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
