(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const token=()=>localStorage.getItem('bringness-pos-token');
 async function api(path,options={}){const r=await fetch(path,{...options,headers:{'content-type':'application/json',authorization:'Bearer '+token()},signal:AbortSignal.timeout(20000)});const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Verwaltung nicht erreichbar'),{status:r.status});return d}
 let mounted=false,lastToken='',sequence=0,reportSequence=0,reportBusy=false;
 async function refreshReportBadge(){
  if(!mounted||document.hidden)return;const session=token();
  try{const data=await api('/api/v1/platform/control/diagnostics/summary');if(token()!==session||!mounted)return;const tab=document.getElementById('platformHubTab');if(tab){tab.dataset.adminCount=String(data.openCount);tab.textContent=data.openCount?'POS · '+data.openCount+' Fehler':'POS';}}catch{/* A failed badge refresh must not invent an error count. */}
 }
 async function loadReports(){
  const host=document.getElementById('hubDiagnostics');if(!host||reportBusy)return;
  const session=token(),current=++reportSequence,filter=host.querySelector('select')?.value||'active';
  const valid=()=>token()===session&&current===reportSequence&&host.isConnected;
  reportBusy=true;host.setAttribute('aria-busy','true');
  try{
   const result=await api('/api/v1/platform/control/diagnostics?state='+encodeURIComponent(filter));if(!valid())return;
   const picker=document.createElement('select');picker.setAttribute('aria-label','Fehlermeldungen filtern');
   for(const [value,label]of [['active','Offen und in Bearbeitung'],['resolved','Behoben'],['all','Alle']]){const option=document.createElement('option');option.value=value;option.textContent=label;picker.append(option);}picker.value=filter;picker.onchange=()=>{void loadReports();};
   const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Fehlermeldungen aktualisieren';refresh.onclick=()=>{void loadReports();};
   const count=document.createElement('p');count.textContent=result.openCount+' offene technische Meldung(en). Wiederholungen sind zusammengefasst.';
   const notice=document.createElement('p');notice.setAttribute('role','status');
   const rows=document.createElement('div');
   for(const report of result.reports){
    const row=document.createElement('div');row.className='row';const title=document.createElement('strong');title.textContent=report.code;
    const business=document.createElement('p');business.textContent=report.company_name+(report.restaurant_name?' · '+report.restaurant_name:' · keine Betriebsauswahl');
    const details=document.createElement('p');details.textContent=({open:'Offen',acknowledged:'In Bearbeitung',resolved:'Als behoben markiert'}[report.state]||'Unbekannt')+' · '+report.occurrences+' Meldung(en) · zuletzt '+new Date(report.last_seen_at).toLocaleString('de-DE');
    const version=document.createElement('small');version.textContent=report.component_version;
    row.append(title,business,details,version);
    if(report.state!=='resolved')for(const [state,label]of [['acknowledged','In Bearbeitung nehmen'],['resolved','Als behoben markieren']]){
     if(report.state===state)continue;const button=document.createElement('button');button.type='button';button.textContent=label;
     button.onclick=async()=>{
      if(reportBusy)return;reportBusy=true;host.setAttribute('aria-busy','true');for(const node of host.querySelectorAll('button,select'))node.disabled=true;
      try{await api('/api/v1/platform/control/diagnostics/'+encodeURIComponent(report.id)+'/status',{method:'POST',body:JSON.stringify({state,revision:report.revision})});if(!valid())return;}
      catch(error){if(valid())notice.textContent=error.message;return;}
      finally{if(current===reportSequence)reportBusy=false;if(valid()){host.removeAttribute('aria-busy');for(const node of host.querySelectorAll('button,select'))node.disabled=false;}}
      if(valid())void loadReports();
     };row.append(button);
    }
    rows.append(row);
   }
   if(!result.reports.length)rows.textContent='Keine technischen Fehlermeldungen in dieser Auswahl.';
   const privacy=document.createElement('p');privacy.className='muted';privacy.textContent='Nur technische Codes und serverseitig geprüfte Betriebszuordnung. Keine Passwörter, Beleginhalte oder Kundendaten. Vor der Anmeldung oder bei fehlendem Sitzungsspeicher ist nur die lokale Diagnose verfügbar.';
   if(result.limited)privacy.textContent+=' Die neuesten 100 Meldungen werden gezeigt.';
   host.replaceChildren(picker,refresh,count,notice,rows,privacy);
   const tab=document.getElementById('platformHubTab');if(tab){tab.dataset.adminCount=String(result.openCount);tab.textContent=result.openCount?'POS · '+result.openCount+' Fehler':'POS';}
  }catch(error){if(valid())host.textContent='Fehlermeldungen konnten nicht geladen werden. '+error.message;}
  finally{if(current===reportSequence){reportBusy=false;if(host.isConnected)host.removeAttribute('aria-busy');}}
 }

 async function renderSaveTaste(host) {
  const euros=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
  try {
   const {offers}=await api('/api/v1/platform/control/save-taste');
   if (!host.isConnected) return;
   host.replaceChildren();
   if (!offers.length) {host.textContent='Keine Angebote in der Übersicht.';return;}
   for (const offer of offers) {
    const row=document.createElement('p');
    const pricing=offer.platform_fee_cents == null ? ' · Ohne hinterlegten Bringness-Anteil'
      : ' · Bringness-Anteil aus bestätigten Abholungen '+euros.format(offer.collected*offer.platform_fee_cents/100);
    row.textContent=offer.merchant+' · '+offer.title+' · '+euros.format(offer.price_cents/100)+
      ' · '+offer.collected+' von '+offer.reservations+' abgeholt'+pricing;
    host.append(row);
   }
  } catch (error) {
   if (host.isConnected) host.textContent=error.message;
  }
 }

 async function renderDeliveryCategories(host) {
  const endpoint='/api/v1/platform/control/delivery-offer-categories';
  const labels={essen:'Restaurants',lebensmittel:'Lebensmittel',kiosk:'Kiosk & Presse',blumen:'Blumen',mode:'Mode'};
  try {
   const initial=await api(endpoint);
   if(!host.isConnected)return;
   host.innerHTML='<form><label>Shopart <select required></select></label> <label>Rubrikname <input required maxlength="48"></label> <button type="submit">Rubrik anlegen</button></form><p role="status"></p><ul></ul>';
   const form=host.querySelector('form'), picker=form.querySelector('select'), input=form.querySelector('input');
   const button=form.querySelector('button'), status=host.querySelector('[role="status"]'), list=host.querySelector('ul');
   for(const type of initial.shopTypes)picker.add(new Option(labels[type]||type,type));
   function show(categories) {
    list.replaceChildren(...categories.map(entry=>{
     const item=document.createElement('li');
     item.textContent=(labels[entry.shopType]||entry.shopType)+' · '+entry.name;
     return item;
    }));
   }
   show(initial.categories);
   const commission=document.createElement('form');
   commission.innerHTML='<label>Interne Vermittlungsprovision (%) <input type="number" min="0" max="100" step="0.01" required></label> <button type="submit">Provision speichern</button><p role="status"></p>';
   const rate=commission.querySelector('input'), saveRate=commission.querySelector('button');
   const rateStatus=commission.querySelector('[role="status"]');
   rate.value=String(initial.commissionBps/100);
   commission.onsubmit=async event=>{
    event.preventDefault();
    if(saveRate.disabled || !commission.reportValidity())return;
    saveRate.disabled=true;
    try {
     const result=await api(endpoint,{method:'PUT',body:JSON.stringify({commissionBps:Math.round(rate.valueAsNumber*100)})});
     rate.value=String(result.commissionBps/100);
     rateStatus.textContent='Provision gespeichert.';
    }catch(error){rateStatus.textContent=error.message;}
    finally{saveRate.disabled=false;}
   };
   host.prepend(commission);
   const starters={essen:'Mittagstisch',lebensmittel:'Wochenangebote',kiosk:'Snack-Angebote',blumen:'Strauß der Woche',mode:'Saisonangebote'};
   const suggestion=document.createElement('button');
   suggestion.type='button';
   suggestion.textContent='Rubrikvorschlag übernehmen';
   suggestion.onclick=()=>{input.value=starters[picker.value]||'';input.focus();};
   form.append(suggestion);
   form.onsubmit=async event=>{
    event.preventDefault();
    if(button.disabled)return;
    const name=input.value.trim();
    if(!name){status.textContent='Bitte einen Rubriknamen eingeben.';return;}
    button.disabled=true;
    try {
     const result=await api(endpoint,{method:'POST',body:JSON.stringify({name,shopType:picker.value})});
     if(!host.isConnected)return;
     show(result.categories);
     input.value='';
     status.textContent='Rubrik gespeichert.';
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
   };
  }catch(error){if(host.isConnected)host.textContent=error.message;}
 }

 async function render(){
  reportBusy=false;++reportSequence;const current=++sequence,p=document.getElementById('platformHub');
  p.innerHTML='<div class="card"><h2>Diagnose & Abgleich</h2><p class="muted">Technische Meldungen und bereits übertragene Offline-Verkäufe prüfen.</p><button type="button" id="hubRefresh">Status aktualisieren</button></div><div class="card"><h2>Automatische Fehlermeldungen</h2><div id="hubDiagnostics">Wird geladen…</div></div><div class="card"><h2>Offline-Verkäufe & Lagerabgleich</h2><div id="hubOffline">Wird geladen…</div></div>';
  p.querySelector('#hubRefresh').onclick=render;void loadReports();
  try{const d=await api('/api/v1/platform/control/offline');if(current!==sequence)return;
   p.querySelector('#hubOffline').innerHTML='<p>'+d.counts.map(c=>esc(c.stock_state)+': <b>'+esc(c.count)+'</b>').join(' · ')+'</p><p class="muted">Zeigt bereits übertragene Verkäufe. Noch lokal wartende Verkäufe sind erst nach einer Online-Verbindung sichtbar.</p>'+(d.limited?'<p>Die neuesten 100 offenen Abgleiche werden gezeigt.</p>':'')+d.sales.map(s=>'<div class="row"><b>'+esc(s.company_name)+' · '+esc(s.restaurant_name)+'</b><p>'+esc(s.device_name)+' · '+esc(s.stock_state)+' · '+esc(s.stock_error||'Abgleich ausstehend')+'</p></div>').join('');
  }catch(error){if(current===sequence)p.querySelector('#hubOffline').textContent=error.message;}
 }
 async function check(){const next=token();if(next===lastToken)return;lastToken=next;document.getElementById('deliveryAdminTab')?.remove();document.getElementById('deliveryAdmin')?.remove();document.getElementById('platformHubTab')?.remove();document.getElementById('platformHub')?.remove();mounted=false;++sequence;++reportSequence;reportBusy=false;
  if(!next){document.getElementById('platformHubTab')?.remove();document.getElementById('platformHub')?.remove();mounted=false;++sequence;return}
  try{await api('/api/v1/platform/control/companies');if(token()!==next)return;if(mounted)return;
   const tabs=document.querySelector('.tabs'),dash=document.getElementById('dash');if(!tabs||!dash){lastToken='';return}
   const button=document.createElement('button');button.type='button';button.id='platformHubTab';button.dataset.tab='platformHub';button.textContent='POS';
   const panel=document.createElement('section');panel.id='platformHub';panel.className='panel';dash.append(panel);tabs.prepend(button);mounted=true;void refreshReportBadge();
   const deliveryTab=document.createElement('button');
   deliveryTab.type='button';
   deliveryTab.id='deliveryAdminTab';
   deliveryTab.dataset.tab='deliveryAdmin';
   deliveryTab.textContent='Lieferdienst';
   const delivery=document.createElement('section');
   delivery.id='deliveryAdmin';
   delivery.className='panel';
   dash.append(delivery);
   tabs.append(deliveryTab);
   deliveryTab.onclick=()=>{
    document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b===deliveryTab));
    document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p===delivery));
    delivery.innerHTML='<div class="card"><h2>Lieferdienst · Angebotsrubriken</h2><div>Wird geladen…</div></div><div class="card"><h2>Save &amp; Taste</h2><p>Bis zu 200 aktuelle Angebote und Abholungen der letzten 30 Tage. Der angezeigte Anteil ist berechnet. Bei Mollie-Zahlungen wird der Betrag online vorgemerkt und beim Abholscan eingezogen. Der Zahlungsmodus hängt von der Freigabe des Betriebs ab.</p><div data-admin-save-taste>Wird geladen…</div></div>';
    void renderDeliveryCategories(delivery.querySelector('.card > div'));
    void renderSaveTaste(delivery.querySelector('[data-admin-save-taste]'));
   };
   button.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b===button));document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p===panel));render()};
  }catch{lastToken=''}
 }
 setInterval(check,2000);setInterval(()=>{if(document.getElementById('platformHub')?.classList.contains('active')&&!document.hidden)void loadReports();else void refreshReportBadge();},60000);check();
})();
