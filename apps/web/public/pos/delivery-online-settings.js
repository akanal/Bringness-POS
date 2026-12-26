(()=>{
 window.bnDeliveryOnlineSettings=async(host,restaurantId)=>{
  if(!host)return;
  const session=localStorage.getItem('bringness-pos-token');
  const render=Symbol();host.bnMerchantRender=render;
  const valid=()=>host.bnMerchantRender===render&&host.isConnected&&localStorage.getItem('bringness-pos-token')===session&&document.getElementById('restaurant')?.value===restaurantId;
  const endpoint='/api/v1/pos/delivery/online?restaurantId='+encodeURIComponent(restaurantId);
  const title=document.createElement('h3');title.textContent='Online-Zahlung';
  const state=document.createElement('p'),notice=document.createElement('p');notice.setAttribute('role','status');
  const check=document.createElement('input');check.type='checkbox';
  const label=document.createElement('label');label.append(check,' Online-Bestellungen mit echter Zahlung über unser Mollie-Händlerkonto freischalten.');
  const modeSelect=document.createElement('select');modeSelect.innerHTML='<option value="test">Mollie-Testmodus (keine echte Abbuchung)</option><option value="live">Live (echte Zahlung)</option>';const modeLabel=document.createElement('label');modeLabel.append('Zahlungsmodus ',modeSelect);const save=document.createElement('button');save.type='button';save.textContent='Online-Zahlung speichern';
  host.replaceChildren(title,state,label,modeLabel,save,notice);save.disabled=true;
  void bringnessDeviceSettings(host,restaurantId,session,valid);
  let current,busy=false,merchantReady=false;
  async function request(body){
   const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+session,...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{method:'PUT',body:JSON.stringify(body)}:{})});
   const result=await response.json();if(!response.ok)throw Object.assign(Error(result.error),{status:response.status});return result;
  }
  function show(){check.checked=current.active;modeSelect.value=current.mode==='test'?'test':'live';state.textContent=current.active?'Online-Zahlung ist für diesen Betrieb freigeschaltet.':'Online-Zahlung ist nicht freigeschaltet.';
   save.disabled=!current.active&&(!current.configured||!merchantReady);notice.textContent=current.configured?'Zahlungen gehen direkt an das verbundene Händlerkonto. Bringness-Provision derzeit 0 %.':'Mollie ist serverseitig noch nicht eingerichtet.';}
  async function connectionRequest(body){
   const response=await fetch('/api/v1/pos/delivery/mollie?restaurantId='+encodeURIComponent(restaurantId),{
    headers:{Authorization:'Bearer '+session,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   const result=await response.json();if(!response.ok)throw Error(result.error||'Mollie-Verbindung nicht erreichbar.');return result;
  }
  try{
   current=await request();if(!valid())return;show();
   if(current.configured){
    const connection=await connectionRequest();if(!valid())return;merchantReady=connection.status==='verified';show();
    const info=document.createElement('p');info.textContent=merchantReady?'Mollie-Händlerkonto verbunden.':'Mollie-Händlerkonto noch nicht verifiziert.';host.insertBefore(info,label);
    if(merchantReady){
     const inspect=document.createElement('button'),report=document.createElement('p');
     inspect.type='button';inspect.textContent='Mollie-Status prüfen';
     report.setAttribute('role','status');
     host.append(inspect,report);
     inspect.onclick=async()=>{
      if(!valid()||inspect.disabled)return;
      if(location.origin!=='https://bringness.de'){
       const link=document.createElement('a');link.href='https://bringness.de/pos/?view=einstellungen';
       link.textContent='Prüfung auf Bringness.de öffnen';report.replaceChildren(link);return;
      }
      inspect.disabled=true;report.textContent='Mollie wird abgefragt …';
      try{
       const r=await connectionRequest({action:'live-payment-readiness'});if(!valid())return;
       const answer=value=>value===true?'ja':value===false?'nein':'unbekannt';
       const onboarding=({'needs-data':'Angaben fehlen','in-review':'in Prüfung',completed:'abgeschlossen'})[r.onboardingStatus]||'unbekannt';
       report.textContent=['Profil '+connection.profileId,'Händlerprüfung '+onboarding,
        'Zahlungsempfang '+answer(r.canReceivePayments),'Karten verfügbar '+answer(r.liveCardAvailable),
        'Auszahlung laut Mollie möglich '+answer(r.canReceiveSettlements),
        r.providerPaymentReadiness==='provider_ready'?'Zahlungsempfang bestätigt.':'Zahlungsempfang noch nicht bestätigt.',
        'Keine Testauszahlung durchgeführt.'].join(' · ');
      }catch(e){if(valid())report.textContent=e.message}
      finally{if(valid())inspect.disabled=false}
     };
    }
    if(!merchantReady){
     const action=document.createElement('button');action.type='button';
     let profile;
     if(connection.status==='pending'){profile=document.createElement('input');profile.placeholder='pfl_…';profile.setAttribute('aria-label','Mollie-Profil-ID');host.insertBefore(profile,label);}
     if(profile&&location.origin==='https://bringness.de'){
      try{
       const result=await connectionRequest({action:'profiles'});if(!valid())return;
       if(result.profiles.length){
        const choices=document.createElement('select');choices.setAttribute('aria-label','Verifizierte Mollie-Profile');
        choices.add(new Option('Profil wählen oder ID eingeben',''));
        for(const p of result.profiles)choices.add(new Option([p.name,p.id].filter(Boolean).join(' · '),p.id));
        choices.onchange=()=>{profile.value=choices.value};
        profile.oninput=()=>{choices.value=profile.value.trim()};
        if(result.profiles.length===1&&!result.more){choices.selectedIndex=1;choices.onchange()}
        host.insertBefore(choices,profile);
        if(result.more)notice.textContent='Weitere Profile vorhanden. Fehlende ID manuell eingeben.';
       }else notice.textContent='Kein verifiziertes Profil gefunden. Bitte den Profilstatus bei Mollie prüfen.';
      }catch{if(!valid())return;notice.textContent='Profile konnten nicht geladen werden. Die Profil-ID kann manuell eingegeben werden.'}
     }
     action.textContent=profile?'Mollie-Profil prüfen':'Mollie-Händlerkonto verbinden';
     action.onclick=async()=>{
      if(action.disabled||!valid())return;
      if(location.origin!=='https://bringness.de'){
       const link=document.createElement('a');link.href='https://bringness.de/pos/?view=einstellungen';link.textContent='Mollie-Verbindung auf Bringness.de öffnen';notice.replaceChildren(link);return;
      }
      if(profile&&!/^pfl_[a-zA-Z0-9]{1,100}$/.test(profile.value.trim())){notice.textContent='Bitte ein Profil wählen oder die Profil-ID eingeben.';return}
      action.disabled=true;
      try{
       const result=await connectionRequest(profile?{action:'verify',profileId:profile.value.trim()}:{action:'connect'});if(!valid())return;
       if(profile){await window.bnDeliveryOnlineSettings(host,restaurantId);return;}
       const url=new URL(result.authorizationUrl);if(url.origin!=='https://my.mollie.com'||url.pathname!=='/oauth2/authorize'||url.username||url.password)throw Error('Mollie-Verbindung konnte nicht gestartet werden.');
       location.assign(url.href);
      }catch(error){if(valid())notice.textContent=error.message;}finally{if(valid())action.disabled=false;}
     };
     host.insertBefore(action,label);
    }
   }
  }catch(error){if(valid())notice.textContent=error.message;return;}
  save.onclick=async()=>{
   if(busy||!valid())return;busy=true;save.disabled=check.disabled=true;
   try{
    if(!window.ensurePersonnelAccess||!await window.ensurePersonnelAccess()||!valid()){notice.textContent='Zum Speichern ist die Verwaltungs-PIN erforderlich.';return;}
    current=await request({active:check.checked,revision:current.revision,confirm:true,mode:modeSelect.value});if(!valid())return;show();notice.textContent='Einstellung gespeichert.';
   }catch(error){if(!valid())return;notice.textContent=error.message;
    if(error.status===409){try{current=await request();if(valid()){const message=notice.textContent;show();notice.textContent=message;}}catch{}}
   }finally{busy=false;if(valid()){save.disabled=!current.active&&(!current.configured||!merchantReady);check.disabled=false;}}
  };
 };
})();

async function bringnessDeviceSettings(host,restaurantId,session,valid){
 const url='/api/v1/pos/provider-settings?restaurantId='+encodeURIComponent(restaurantId);
 const call=async input=>{
  const response=await fetch(url,{headers:{authorization:'Bearer '+session,'content-type':'application/json'},
   method:input?'PUT':'GET',body:JSON.stringify(input)});
  if(!response.ok)throw Error('Einstellungen neu laden und Berechtigung prüfen.');
  return response.json();
 };
 let data;
 try{data=await call()}catch{return}
 if(!valid())return;
 const panel=document.createElement('details');host.append(panel);
 const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;panel.append(el);return el};
 add('summary','Kartengerät und Provisionen');
 add('p','Die Auswahl gilt für neue Terminalzahlungen an dieser Kasse. Online-Zahlungen werden separat eingerichtet.');
 const provider=add('select','');provider.setAttribute('aria-label','Terminalanbieter');
 for(const [key,name] of [['mollie','Mollie, sofern eingerichtet'],['external','Eigenes Gerät separat nutzen'],['off','Terminal deaktivieren']])provider.add(new Option(name,key));
 const label=add('input','');label.placeholder='Gerätename, keine Zugangsdaten';label.maxLength=80;
 const save=add('button','Auswahl speichern');save.type='button';
 const status=add('p','');status.setAttribute('role','status');
 const info=add('p','');
 const euro=n=>(Number(n)/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 function display(){
  provider.value=data.provider;label.value=data.label;
  info.textContent=(data.device?'Konfiguriertes Mollie-Gerät '+data.device:'Kein Mollie-Gerät hinterlegt')+
   (data.totals?' · Lieferprovision netto insgesamt '+euro(data.totals.target)+' · eingezogen '+euro(data.totals.collected):'');
 }
 display();
 add('p','Externe Zahlungen werden nicht automatisch verbucht. Geräte- und Partnervergütungen sind nicht enthalten.');
 save.onclick=async()=>{
  save.disabled=true;
  try{
   if(!valid()||!window.ensurePersonnelAccess||!await window.ensurePersonnelAccess()||!valid())return;
   data=await call({provider:provider.value,label:label.value,revision:data.revision});
   if(valid()){display();status.textContent='Gespeichert.'}
  }catch(e){status.textContent=e.message}finally{save.disabled=false}
 };
}
