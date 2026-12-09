(()=>{
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const csvCell=v=>'"'+String(v??'').replace(/^(\s*[=+@-])/,m=>typeof v==='number'?m:"'"+m).replace(/"/g,'""')+'"';
 window.cashClosingCsv=s=>{if(!s.closed_at)throw Error('Nur gespeicherte Abschlüsse exportieren.');const rows=[['Bringness Kassenschicht','Wert'],['Schicht-ID',s.id],['Geöffnet',s.opened_at],['Geschlossen',s.closed_at],['Anfangsbestand Cent',s.opening_cents],['Sollbestand Cent',s.expectedCents],['Gezählt Cent',s.countedCents],['Differenz Cent',s.differenceCents],['Begründung',s.reason||''],['Pfand berechnet Cent',s.deposit?.chargedCents||0],['Pfand zurückgenommen Cent',s.deposit?.returnedCents||0],[],['Betriebsart','Zahlungsart','Betrag Cent'],...s.payments.map(p=>[p.mode,p.method,p.amount_cents]),[],['Bewegung','Betrag Cent','Begründung'],...s.movements.map(m=>[m.action,m.amount_cents,m.reason]),[],['Hinweis','Kassenschichtbericht; kein fiskalischer Tages-/Z-Abschluss. Offline-Nachmeldungen zählen zum Servereingang.']];if(Array.isArray(s.cashReversals)){
 rows.push([],['Barstorno am','Betrag Cent','Grund','Originalbeleg','Gegenbeleg'],
   ...reversalRows(s).map(v=>[localTime(v.created_at),Number(v.amount_cents),v.reason,v.original_receipt_number,v.reversal_receipt_number]));
 }
 if(Array.isArray(s.rewards)){
   rows.push([],['Eingelöste Treueprämien',s.rewards.length],
     ['Erfasster Prämienwert Cent',rewardTotal(s.rewards)],['Prämien ohne Wertangabe',missingRewardValues(s.rewards)],
     ['Eingelöst am','Prämie','Wert Cent'],
     ...s.rewards.map(v=>[localTime(v.redeemed_at),v.reward??'Prämie historisch nicht gespeichert',v.value_cents??'Nicht erfasst']));
 }
 if(Array.isArray(s.onlineRefunds)){
   rows.push([],['Bestätigte Online-Erstattungen'],['Zeitpunkt','Betrag Cent','Originalbeleg','Gegenbeleg'],
     ...s.onlineRefunds.map(v=>[refundTime(v),Number(v.amount_cents),v.original_receipt_number,v.reversal_receipt_number??'Fehlt']));
 }
 return '\ufeff'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n';};
 const reversalRows=s=>Array.isArray(s.cashReversals)?s.cashReversals:[];
 const localTime=value=>new Date(value).toLocaleString('de-DE',{timeZone:'Europe/Berlin',hourCycle:'h23'});
 const rewardTotal=rewards=>rewards.reduce((total,row)=>total+Number(row.value_cents??0),0);
 const missingRewardValues=rewards=>rewards.filter(row=>row.value_cents==null).length;
 const refundTime=v=>v.booked_at?'Gegenbeleg erstellt: '+localTime(v.booked_at):'Erstattung angefragt: '+localTime(v.requested_at);
 const money=c=>(Number(c)/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 window.renderCashClosing=async()=>{
 const rid=document.getElementById('restaurant').value,host=document.getElementById('moduleBody'),key='bringness.cash.pending.v1:'+rid;
 const previous=host.firstElementChild;const sessionToken=localStorage.getItem('bringness-pos-token');const data=await api('/cash-sessions?restaurantId='+encodeURIComponent(rid));if(host.firstElementChild!==previous||document.getElementById('restaurant').value!==rid||localStorage.getItem('bringness-pos-token')!==sessionToken||!host.isConnected)return;const active=data.sessions.find(s=>!s.closed_at);
 host.innerHTML='<div class="modulecard"><h3>Schicht & Kassenbuch</h3><p>Erfasst werden Zahlungen, die während einer geöffneten Kassenschicht am Server eingehen. Offline-Nachmeldungen zählen zur beim Eingang offenen Schicht. Verkäufe ohne offene Schicht sind nicht enthalten.</p>'+(active?'<p>Anfangsbestand: '+money(active.opening_cents)+' · Rechnerischer Bargeldbestand: '+money(active.expectedCents)+'</p>':'<p>Keine Kassenschicht geöffnet.</p>')+'<label>Betrag in Euro<input data-amount inputmode="decimal" placeholder="0,00"></label><label>Begründung<input data-reason maxlength="500"></label><div data-actions></div><button data-retry hidden>Unterbrochene Buchung abgleichen</button><p data-status role="status"></p></div><div data-review hidden></div><section class="modulecard"><h3>Gespeicherte Schichtberichte</h3><form data-report-filter><label>Abschlussdatum<input type="date" data-report-date required></label><button type="submit">Berichte laden</button></form><p data-report-status role="status"></p></section><div data-reports></div>';
 const el=k=>host.querySelector('[data-'+k+']');let busy=false,review=null;const panel=host.firstElementChild,currentView=()=>host.isConnected&&host.firstElementChild===panel&&document.getElementById('restaurant').value===rid&&localStorage.getItem('bringness-pos-token')===sessionToken;
 const discardReview=()=>{review=null;el('review').hidden=true;el('review').replaceChildren();};el('amount').addEventListener('input',discardReview);el('reason').addEventListener('input',discardReview);
 const post=async draft=>{if(!currentView())throw Error('Ansicht gewechselt. Bitte neu laden.');const body=JSON.stringify(draft);await api('/cash-sessions',{method:'POST',body});if(localStorage.getItem(key)===body)localStorage.removeItem(key);if(currentView())await window.renderCashClosing();};
 const run=fn=>async()=>{if(busy||!currentView())return;busy=true;try{await fn();}catch(e){if(currentView())el('status').textContent=e.message;}finally{busy=false;}};
 const pending=localStorage.getItem(key);el('retry').hidden=!pending;el('retry').onclick=run(()=>{let draft;try{draft=JSON.parse(localStorage.getItem(key));if(!draft||draft.restaurantId!==rid||!['open','deposit','withdraw','close'].includes(draft.action)||!Number.isSafeInteger(draft.amountCents)||draft.amountCents<0||typeof draft.reason!=='string'||!/^[-a-f0-9]{36}$/i.test(draft.requestKey))throw Error();}catch{throw Error('Gespeicherter Vorgang nicht lesbar. Bitte Support hinzuziehen; keine neue Buchung senden.');}return submitDraft(draft);});
 for(const [action,label] of active?[['deposit','Einlage buchen'],['withdraw','Entnahme buchen'],['close','Abschluss prüfen']]:[['open','Mit Anfangsbestand öffnen']]){
 const button=document.createElement('button');button.textContent=label;button.disabled=!!pending;el('actions').append(button);button.onclick=run(async()=>{
 const amount=el('amount').value.trim();if(!/^\d{1,7}([,.]\d{1,2})?$/.test(amount))throw Error('Bitte Betrag mit maximal zwei Nachkommastellen eingeben.');
 const [euros,cents='']=amount.replace(',','.').split('.');const draft={restaurantId:rid,requestKey:crypto.randomUUID(),action,amountCents:Number(euros)*100+Number(cents.padEnd(2,'0')),reason:el('reason').value,...(active?{sessionId:active.id}:{})};
 if(action==='close'){
 const latest=await api('/cash-sessions?restaurantId='+encodeURIComponent(rid));if(!currentView())return;if(el('amount').value.trim()!==amount||el('reason').value!==draft.reason)throw Error('Angaben während der Prüfung geändert. Bitte erneut prüfen.');const current=latest.sessions.find(s=>s.id===active.id&&!s.closed_at);if(!current||!current.reviewToken)throw Error('Kassenschicht nicht mehr geöffnet oder Prüfstand nicht verfügbar. Bitte neu laden.');const difference=draft.amountCents-current.expectedCents;if(difference!==0&&!draft.reason.trim())throw Error('Bitte Kassendifferenz begründen.');draft.reviewToken=current.reviewToken;review=draft;el('status').textContent='Prüfstand geladen. Noch kein Abschluss gespeichert.';const box=el('review');box.hidden=false;box.innerHTML='<div class="modulecard"><h3>Abschluss prüfen</h3><ol><li>Bestand gezählt: '+money(draft.amountCents)+'</li><li>Rechnerischer Sollbestand: '+money(current.expectedCents)+'</li><li>Differenz: '+money(difference)+'</li></ol><p>'+esc(draft.reason||'Keine Kassendifferenz.')+'</p><p>Neue Zahlungen oder Bargeldbewegungen erfordern eine neue Prüfung. Dies ist ein Kassenschichtbericht, kein fiskalischer Tages-/Z-Abschluss.</p><button data-confirm-close>Kassenschicht endgültig abschließen</button><button data-edit-close>Zurück zum Zählen</button></div>';box.querySelector('[data-edit-close]').onclick=discardReview;box.querySelector('[data-confirm-close]').onclick=run(async()=>{if(!review||document.getElementById('restaurant').value!==rid||!host.contains(box))throw Error('Ansicht gewechselt. Bitte neu laden.');if(!confirm('Kassenschicht mit '+money(review.amountCents)+' gezähltem Bargeld endgültig abschließen?'))return;await submitDraft(review);});return;}
 await submitDraft(draft);
 });}
 async function submitDraft(draft){localStorage.setItem(key,JSON.stringify(draft));el('retry').hidden=false;host.querySelectorAll('[data-actions] button,[data-confirm-close]').forEach(b=>b.disabled=true);try{await post(draft);}catch(e){if(currentView()&&e.status&&e.status<500){if(localStorage.getItem(key)===JSON.stringify(draft))localStorage.removeItem(key);el('retry').hidden=true;host.querySelectorAll('[data-actions] button').forEach(b=>b.disabled=false);discardReview();}throw e;}}
 let reportRequest=0;
 el('report-filter').onsubmit=async event=>{
   event.preventDefault();
   const date=el('report-date').value;
   if(!date||!currentView())return;
   const request=++reportRequest;
   el('reports').replaceChildren();
   el('report-status').textContent='Berichte werden geladen.';
   try{
     const query=new URLSearchParams({restaurantId:rid,date});
     const result=await api('/cash-sessions?'+query);
     if(!currentView()||request!==reportRequest)return;
     showReports(result.sessions);
     el('report-status').textContent=result.sessions.length?'':'Für dieses Datum gibt es keine abgeschlossene Schicht.';
   }catch(e){
     if(currentView()&&request===reportRequest)el('report-status').textContent=e.message;
   }
 };
 showReports(data.sessions.filter(s=>s.closed_at));
 function showReports(sessions){
 el('reports').replaceChildren();
 for(const s of sessions){const card=document.createElement('div');card.className='modulecard';card.innerHTML='<h3>'+esc(s.closed_at?'Kassenabschluss':'Offene Schicht')+'</h3><p>'+esc(new Date(s.opened_at).toLocaleString('de-DE',{hourCycle:'h23'}))+' · '+esc(s.id)+'</p><p>Anfang '+money(s.opening_cents)+' · Soll '+money(s.expectedCents)+(s.closed_at?' · Gezählt '+money(s.countedCents)+' · Differenz '+money(s.differenceCents):'')+'</p>'+(s.deposit?'<p>Pfand berechnet '+money(s.deposit.chargedCents)+' · Pfand zurückgenommen '+money(s.deposit.returnedCents)+'</p>':'')+'<table><thead><tr><th>Betriebsart</th><th>Zahlungsart</th><th>Betrag</th></tr></thead><tbody>'+s.payments.map(p=>'<tr><td>'+esc(p.mode==='trade'?'Händler':'Normaler Betrieb')+'</td><td>'+esc(p.method==='mollie_delivery'?'Online-Zahlung':p.method)+'</td><td>'+money(p.amount_cents)+'</td></tr>').join('')+'</tbody></table><p>'+esc(s.reason||'')+'</p>'+s.movements.map(m=>'<p>'+esc(m.action==='deposit'?'Einlage':'Entnahme')+' '+money(m.amount_cents)+' · '+esc(m.reason)+'</p>').join('');
 if(Array.isArray(s.cashReversals)){
   const section=document.createElement('section');
   section.innerHTML='<h4>Barstornos</h4>';
   if(!s.cashReversals.length)section.append('Keine Barstornos erfasst.');
   for(const v of reversalRows(s)){
     const line=document.createElement('p');
     line.textContent=localTime(v.created_at)+' · '+money(v.amount_cents)+' · '+(v.reason||'Grund nicht erfasst')+' · Originalbeleg '+v.original_receipt_number+' · Gegenbeleg '+v.reversal_receipt_number;
     section.append(line);
   }
   card.append(section);
 }
 if(Array.isArray(s.rewards)){
   const section=document.createElement('section');
   const title=document.createElement('h4');
   title.textContent='Eingelöste Treueprämien ('+s.rewards.length+')';
   const summary=document.createElement('p');
   summary.textContent='Erfasster Prämienwert: '+money(rewardTotal(s.rewards))+' · Ohne Wertangabe: '+missingRewardValues(s.rewards);
   section.append(title,summary);
   for(const v of s.rewards){
     const line=document.createElement('p');
     line.textContent=localTime(v.redeemed_at)+' · '+(v.reward??'Prämie historisch nicht gespeichert')+' · '+(v.value_cents==null?'Wert nicht erfasst':money(v.value_cents));
     section.append(line);
   }
   card.append(section);
 }
 if(Array.isArray(s.onlineRefunds)){
   const section=document.createElement('section');
   section.innerHTML='<h4>Bestätigte Online-Erstattungen</h4>';
   if(!s.onlineRefunds.length)section.append('Keine bestätigten Online-Erstattungen in dieser Schicht.');
   for(const v of s.onlineRefunds){
     const line=document.createElement('p');
     line.textContent=refundTime(v)+' · '+money(v.amount_cents)+' · Originalbeleg '+(v.original_receipt_number??'unbekannt')+' · '+(v.reversal_receipt_number?'Gegenbeleg '+v.reversal_receipt_number:'Gegenbeleg fehlt');
     section.append(line);
   }
   card.append(section);
 }
 if(s.closed_at){const exportButton=document.createElement('button');exportButton.textContent='Abschluss als CSV exportieren';exportButton.onclick=()=>{if(!currentView())return;const blob=new Blob([window.cashClosingCsv(s)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='Bringness-Kassenschicht-'+String(s.id).replace(/[^a-z0-9-]/gi,'')+'.csv';document.body.append(link);link.click();link.remove();el('status').textContent='CSV-Datei erstellt. Bitte im Downloadordner prüfen und dem gespeicherten Abschluss zuordnen.';setTimeout(()=>URL.revokeObjectURL(url),1000);};card.append(exportButton);const button=document.createElement('button');button.textContent='Abschluss drucken';button.onclick=()=>{if(!currentView())return;const frame=document.createElement('iframe');frame.style.cssText='position:fixed;width:1px;height:1px;border:0';frame.onload=()=>frame.contentWindow.print();const printable=card.cloneNode(true);printable.querySelectorAll('button').forEach(b=>b.remove());frame.srcdoc='<!doctype html><html lang="de"><meta charset="utf-8"><title>Kassenabschluss</title><style>body{font:14px Arial;margin:20mm}td,th{padding:8px;text-align:left}</style>'+printable.innerHTML+'</html>';frame.dataset.cashPrint='true';document.querySelectorAll('iframe[data-cash-print]').forEach(f=>f.remove());document.body.append(frame);};card.append(button);}el('reports').append(card);}
 }
 };
})();
