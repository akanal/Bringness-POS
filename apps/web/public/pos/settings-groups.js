(()=>{
 const query=new URLSearchParams(location.search);
 const externalChannels=!(document.documentElement.dataset.bringnessEdition==='download'||query.get('desktop')==='1'||query.get('edition')==='download'||window.offlinePOS);
 const groups=[['business','Betrieb & Produkte'],...(externalChannels?[['marketplaces','Marktplätze']]:[]),['devices','Geräte & Anzeigen'],['access','Mitarbeiter & Zugriff'],['finance','Zahlung & Buchhaltung'],['account','Konto & Module']];
 const classify=card=>card.dataset.settingsGroup||(
  card.matches('#posSettingsOperations')||card.querySelector('#openDisplaySettings,#customerDisplayEnabled')?'devices':
  card.querySelector('#openPersonnelSettings,#onlineGrant,#onlineGrantState,#waiterAccountForm')?'access':
  card.querySelector('#openFiscalSettings')?'finance':'business');
 window.bnGroupPosSettings=area=>{
  if(!area||document.body.dataset.posView!=='einstellungen')return;
  let shell=area.querySelector(':scope > .pos-settings-groups');
  if(!shell){shell=document.createElement('div');shell.className='pos-settings-groups';for(const [id,label]of groups){const group=document.createElement('details');group.className='pos-settings-group';group.dataset.settingsSection=id;const summary=document.createElement('summary');summary.textContent=label;const body=document.createElement('div');body.className='pos-settings-group-body';group.append(summary,body);shell.append(group);}area.prepend(shell);}
  const finance=shell.querySelector('[data-settings-section="finance"] .pos-settings-group-body');
  if(!finance.querySelector('[data-payment-providers]')){
   const card=document.createElement('section');card.className='modulecard';card.dataset.paymentProviders='true';
   const title=document.createElement('h3');title.textContent='Online-Zahlungsanbieter';
   const label=document.createElement('label');label.textContent='Anbieter auswählen ';
   const select=document.createElement('select');select.setAttribute('aria-label','Online-Zahlungsanbieter');
   for(const [value,text]of [['','Bitte wählen'],['mollie','Mollie – Center-Anbindung vorhanden'],['paypal','PayPal – Anbindung noch nicht verfügbar']]){
    const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);
   }
   label.append(select);
   const status=document.createElement('p');status.setAttribute('role','status');
   const link=document.createElement('a');link.href='/center/manage.html';link.textContent='Center-Zahlungsanbindung öffnen';link.hidden=true;
   const update=()=>{
    link.hidden=select.value!=='mollie';
    status.textContent=select.value==='paypal'?'PayPal ist vorgesehen, aber noch nicht angebunden. Ein Geschäftskonto kann hier noch nicht verbunden und keine PayPal-Zahlung getestet werden.':
     select.value==='mollie'?'Die Mollie-Anbindung besteht für das Center-Modul. Konto und Zahlungsbereitschaft dort prüfen. Diese Auswahl bestätigt keine Verbindung oder Freischaltung.':
     'Die Auswahl zeigt den Entwicklungsstand. Sie speichert keinen Zahlungsanbieter und aktiviert keine Onlinezahlungen.';
   };
   select.addEventListener('change',update);update();card.append(title,label,status,link);finance.append(card);
  }
  for(const card of [...area.children]){if(card===shell||!card.classList.contains('modulecard'))continue;const group=classify(card),target=shell.querySelector('[data-settings-section="'+(groups.some(([id])=>id===group)?group:'business')+'"] .pos-settings-group-body');target.append(card);}
 };
 const observer=new MutationObserver(()=>{const area=document.getElementById('moduleBody');if(area?.querySelector('.pos-settings-groups'))window.bnGroupPosSettings(area);});observer.observe(document.body,{childList:true,subtree:true});
})();

