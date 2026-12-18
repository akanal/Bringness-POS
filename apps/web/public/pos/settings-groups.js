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
    ['Kellner-App','Persönlicher Servicezugang für Kellner. Einladungen und Rechte unter Mitarbeiter & Zugriff verwalten.','/service/','Kellner-App öffnen'],
    ['Fahrer-App','Persönlicher Fahrerzugang für zugewiesene Lieferungen. Bestehende Fahrereinladungen verwenden.','/fahrer/','Fahrer-App öffnen']
   ];
   for(const [title,description,path,label] of entries){
    const card=document.createElement('div');card.className='modulecard';
    const heading=document.createElement('h3');heading.textContent=title;
    const info=document.createElement('p');info.textContent=description;
    const link=document.createElement('a');link.textContent=path.includes('/lieferapp/')?'Kasse öffnen':label;link.href=path;
    link.onclick=e=>{if(!current()){e.preventDefault();group.remove();return;}if(path.includes('/lieferapp/')){const id=document.getElementById('restaurant')?.value;if(data.restaurants.some(r=>r.id===id))link.href=path+'?restaurantId='+encodeURIComponent(id);}};
    const install=document.createElement('p');install.className='muted';install.textContent='Auf dem jeweiligen Smartphone öffnen und im Browsermenü zum Home-Bildschirm hinzufügen bzw. installieren. Persönliche Anmeldung erforderlich.';
    card.append(heading,info,link,install);
    if(path.includes('/lieferapp/')){
     const setup=document.createElement('a');setup.textContent='Kassen-App installieren / Benachrichtigungen';setup.href=path+'?install=1';
     setup.onclick=e=>{if(!current()){e.preventDefault();group.remove();return;}const id=document.getElementById('restaurant')?.value;setup.href=path+'?install=1'+(data.restaurants.some(r=>r.id===id)?'&restaurantId='+encodeURIComponent(id):'');};
     card.append(setup);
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
