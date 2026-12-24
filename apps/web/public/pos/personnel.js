(()=>{
function localDateTime(date,time){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Bitte Datum und Uhrzeit im 24-Stunden-Format HH:MM eingeben.');
 const value=new Date(date+'T'+time),[year,month,day]=date.split('-').map(Number),[hour,minute]=time.split(':').map(Number);
 if(!Number.isFinite(value.getTime())||value.getFullYear()!==year||value.getMonth()!==month-1||value.getDate()!==day||value.getHours()!==hour||value.getMinutes()!==minute)throw Error('Diese Ortszeit ist ungültig oder existiert wegen der Zeitumstellung nicht. Bitte korrigieren Sie Datum oder Uhrzeit.');
 return value;
}

 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const rid=()=>document.getElementById('restaurant')?.value||'';
 const auth=()=>localStorage.getItem('bringness-pos-token');
 let unlockToken='',lastActivity=0,currentView='',gate=null,ownerAppUntil=0,grantSession=null,grantGeneration=0,lastTouch=0,pendingTouch=null,locking=null;
 const installedOwnerApp=()=>Boolean(navigator.standalone||window.matchMedia?.('(display-mode: standalone)').matches||window.matchMedia?.('(display-mode: window-controls-overlay)').matches);
 const appGrantKey='bringness-owner-app-admin';
 function clearLocalGrant(){unlockToken='';lastActivity=0;lastTouch=0;ownerAppUntil=0;grantSession=null;pendingTouch=null;grantGeneration++;try{sessionStorage.removeItem(appGrantKey)}catch{}}
 function rememberGrant(j,session,app=false){
  const until=app?Date.parse(j.expiresAt):0;
  if(auth()!==session||!session)throw Error('Anmeldung geändert. Bitte erneut freigeben.');
  if(typeof j.unlockToken!=='string'||!j.unlockToken||app&&(!/^[a-f0-9]{64}$/.test(j.unlockToken)||!Number.isFinite(until)||until<=Date.now()))throw Error('Verwaltungsfreigabe nicht verfügbar');
  clearLocalGrant();unlockToken=j.unlockToken;ownerAppUntil=until;grantSession=session;lastActivity=lastTouch=Date.now();
  if(app)try{sessionStorage.setItem(appGrantKey,JSON.stringify({unlockToken,expiresAt:j.expiresAt}));}catch{}
 }
 function grantActive(){return Boolean(unlockToken&&grantSession===auth()&&(ownerAppUntil?installedOwnerApp()&&ownerAppUntil>Date.now():Date.now()-lastActivity<180000))}
 function appGrantActive(){return Boolean(ownerAppUntil&&grantActive())}
 async function restoreAppGrant(session){
  if(!installedOwnerApp())return false;
  let grant;try{grant=JSON.parse(sessionStorage.getItem(appGrantKey)||'null')}catch{return false}
  if(!grant||! /^[a-f0-9]{64}$/.test(grant.unlockToken||'')||!Number.isFinite(Date.parse(grant.expiresAt))||Date.parse(grant.expiresAt)<=Date.now()){clearLocalGrant();return false;}
  const generation=grantGeneration;
  // Validate privately: never expose an unverified cached grant to the fetch wrapper,
  // activity timer or other requests while the server is checking it.
  try{await api('/touch',{},'POST',{session,grant:grant.unlockToken});}
  catch(e){if(generation!==grantGeneration||auth()!==session)return false;if([401,403].includes(e.status)){clearLocalGrant();return false;}throw e;}
  if(generation!==grantGeneration||auth()!==session)return false;
  rememberGrant(grant,session,true);return true;
 }
 const administrativeViews=new Set(['einstellungen','betriebe','displays','lizenz','tse','personalmanagement','personalservice','dienstplan','zeiterfassung','stunden']);
 const originalFetch=window.fetch.bind(window);
 window.fetch=(input,init={})=>{
  const url=new URL(typeof input==='string'?input:input.url,location.href);
  if(url.origin===location.origin&&url.pathname.startsWith('/api/v1/')&&grantActive()){
   const headers=new Headers(init.headers||(typeof input!=='string'?input.headers:undefined));
   if(!headers.has('x-personnel-unlock')&&headers.get('authorization')==='Bearer '+grantSession){headers.set('x-personnel-unlock',unlockToken);init={...init,headers}}
  }
  return originalFetch(input,init)
 };
 async function api(path,body,method,{session=auth(),grant}={}){
  const headers={'content-type':'application/json',authorization:'Bearer '+session};
  if(grant)headers['x-personnel-unlock']=grant;
  const options={method:method||(body?'POST':'GET'),headers,...(body?{body:JSON.stringify(body)}:{})};
  if(window.bnPosDiagnostics?.jsonRequest)return window.bnPosDiagnostics.jsonRequest('PERSONNEL','/api/v1/personnel'+path,options);
  const res=await fetch('/api/v1/personnel'+path,options),j=await res.json();
  if(!res.ok){const error=Error(j.error||'Fehler');error.status=res.status;throw error}return j
 }
 const style=document.createElement('style');style.textContent='.personnel-head{display:flex;align-items:center;gap:14px;padding:18px 20px;margin:0 0 18px;border:1px solid #dce5ee;border-radius:16px;background:linear-gradient(135deg,#fff,#fff4ec);color:#10263c}.personnel-head-logo{display:grid;place-items:center;width:52px;height:52px;flex:0 0 52px;border-radius:14px;background:#10263c;color:#ff7628;font-size:30px;font-weight:900;line-height:1;box-shadow:0 8px 20px #10263c22}.personnel-head-text{min-width:0}.personnel-head-text strong{display:block;font-size:24px;line-height:1.15}.personnel-head-text small{display:block;color:#587085;margin-top:4px;font-size:14px}.personnel-theme-toggle{margin-left:auto;padding:11px 16px;border:1px solid #dce5ee;border-radius:999px;background:#fff;color:#10263c;font:inherit;font-weight:700;cursor:pointer;white-space:nowrap}.personnel-head[data-theme=dark]{background:linear-gradient(135deg,#10263c,#07182c);border-color:#24405c;color:#fff}.personnel-head[data-theme=dark] .personnel-head-logo{background:#ff7628;color:#10263c}.personnel-head[data-theme=dark] .personnel-head-text small{color:#b9c9d8}.personnel-head[data-theme=dark] .personnel-theme-toggle{background:#07182c;border-color:#35536f;color:#fff}.personnel-home-dark .personnel-home-tile{background:#10263c;border-color:#24405c;color:#fff}.personnel-home-dark .personnel-home-tile:hover,.personnel-home-dark .personnel-home-tile:focus-visible{background:#162f4a}.personnel-home-dark .personnel-home-tile small,.personnel-home-dark .personnel-home-footer{color:#b9c9d8}@media(max-width:600px){.personnel-head{padding:14px}.personnel-head-logo{width:44px;height:44px;flex-basis:44px;font-size:25px}.personnel-head-text strong{font-size:20px}.personnel-theme-toggle{padding:9px 12px}}.personnel-home-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:18px 0}.personnel-home-tile{display:flex;align-items:center;gap:16px;text-align:left;padding:22px;border:1px solid #dce5ee;border-radius:14px;background:#fff;color:#10263c;cursor:pointer;min-height:110px}.personnel-home-tile:hover,.personnel-home-tile:focus-visible{border-color:#ff7628;background:#fffaf6}.personnel-home-tile svg{width:36px;height:36px;flex-shrink:0;fill:none;stroke:#e65e0d;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.personnel-home-tile strong{display:block;font-size:18px}.personnel-home-tile small{display:block;color:#587085;margin-top:7px;font-size:14px}.personnel-home-tile>span:last-child{margin-left:auto;font-size:24px}.personnel-home-footer{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;color:#587085}.personnel-home-footer button{padding:12px}@media(max-width:600px){.personnel-home-grid{grid-template-columns:1fr;gap:10px}.personnel-home-tile{padding:18px;min-height:92px}}.personnel-overlay{position:fixed;inset:0;z-index:12000;background:#07182c88;display:grid;place-items:center;padding:16px}.personnel-dialog{background:white;color:#10263c;border-radius:16px;padding:22px;width:min(480px,100%);max-height:85vh;overflow:auto;box-sizing:border-box}.personnel-dialog form{display:grid;gap:12px}.personnel-dialog label{display:grid;gap:5px}.personnel-dialog input,.personnel-dialog select,.personnel-form input,.personnel-form select{padding:12px;font:inherit;min-width:0;box-sizing:border-box}.personnel-dialog button,.personnel-actions button{min-height:46px;padding:12px}.personnel-actions{display:flex;gap:10px;flex-wrap:wrap}.personnel-table{overflow:auto}.personnel-table table{width:100%;border-collapse:collapse}.personnel-table td,.personnel-table th{padding:10px;border-bottom:1px solid #e1e7ef;text-align:left}.personnel-form{display:flex;gap:10px;flex-wrap:wrap;margin:15px 0}#legalMenu summary{padding:12px;cursor:pointer;font-weight:700;font-size:13px}#legalMenu button{width:100%}';document.head.appendChild(style);
 function dialog(title){const overlay=document.createElement('div');overlay.className='personnel-overlay';overlay.innerHTML='<section class="personnel-dialog" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div style="display:flex;justify-content:space-between;align-items:center"><h2>'+esc(title)+'</h2><button type="button" data-close aria-label="Schließen">×</button></div><div data-content></div><p role="status" data-message></p></section>';(document.querySelector('dialog[open]')||document.body).appendChild(overlay);const previous=document.activeElement;const close=()=>{overlay.querySelectorAll('input[type="password"]').forEach(input=>input.value='');overlay.remove();document.removeEventListener('keydown',keys);previous?.focus()};const keys=e=>{if(e.key==='Escape')close();if(e.key==='Tab'){const focus=[...overlay.querySelectorAll('button,input,select')].filter(x=>!x.disabled);if(e.shiftKey&&document.activeElement===focus[0]){e.preventDefault();focus.at(-1)?.focus()}else if(!e.shiftKey&&document.activeElement===focus.at(-1)){e.preventDefault();focus[0]?.focus()}}};document.addEventListener('keydown',keys);overlay.querySelector('[data-close]').onclick=close;overlay.onclick=e=>{if(e.target===overlay)close()};return {overlay,content:overlay.querySelector('[data-content]'),message:overlay.querySelector('[data-message]'),close}}
 function releaseLocalGrant(){
  const session=grantSession,grant=unlockToken;clearLocalGrant();
  // Automatic navigation/expiration only retires this grant, not every grant
  // attached to the same login (another POS tab or the installed owner app).
  if(session&&grant&&auth()===session)void api('/release',{},'POST',{session,grant}).catch(()=>{});
 }
 function expireGrant(){
  releaseLocalGrant();
  if(administrativeViews.has(currentView)){
   if(currentView==='displays')window.clearDisplayPreviews?.();
   const area=document.getElementById('moduleBody'),view=currentView;
   if(area){area.innerHTML='<p>Die Verwaltungsfreigabe ist abgelaufen. Bitte erneut freigeben.</p><button type="button" data-unlock>Erneut freigeben</button>';area.querySelector('[data-unlock]').onclick=()=>window.showModule(view)}
  }
 }
 async function lock(){
  const session=auth();clearLocalGrant();
  // An explicit lock remains session-wide.
  if(session){
   const request=api('/lock',{},'POST',{session}).catch(()=>{});
   locking=request;try{await request}finally{if(locking===request)locking=null;}
  }
  if(auth()===session&&administrativeViews.has(currentView)){if(currentView==='displays')window.clearDisplayPreviews?.();await window.showModule('kasse')}
 }
 window.addEventListener('storage',e=>{if(e.key==='bringness-pos-token'||e.key===null)clearLocalGrant()});
 window.personnelViewChanged=v=>{if(administrativeViews.has(currentView)&&!administrativeViews.has(v)&&!appGrantActive())releaseLocalGrant();currentView=v};
 async function verifyGrant(force=false){
  if(!grantActive()){if(unlockToken)expireGrant();return false}
  if(pendingTouch)return pendingTouch;
  if(!force&&Date.now()-lastTouch<30000)return true;
  const session=grantSession,grant=unlockToken,generation=grantGeneration;lastTouch=Date.now();
  const same=()=>generation===grantGeneration&&auth()===session&&unlockToken===grant;
  const request=api('/touch',{},'POST',{session,grant}).then(()=>same()&&grantActive()).catch(e=>{
   if(!same())return false;
   if([401,403].includes(e.status)){expireGrant();return false;}
   throw e;
  }).finally(()=>{if(pendingTouch===request)pendingTouch=null});
  pendingTouch=request;return request;
 }
 function onActivity(){
  if(!unlockToken)return;
  if(!grantActive()){expireGrant();return;}
  lastActivity=Date.now();void verifyGrant().catch(()=>{});
 }
 for(const event of ['pointerdown','keydown'])document.addEventListener(event,onActivity);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&unlockToken)void verifyGrant(true).catch(()=>{})});
 setInterval(()=>{if(unlockToken&&!grantActive())expireGrant()},5000);
 window.ensurePersonnelAccess=async()=>{
  if(gate)return gate;
  if(!ownerAppUntil&&grantActive())return true;
  const session=auth();
  gate=(async()=>{
   if(!session)return false;
   if(locking)await locking;
   if(auth()!==session)return false;
   if(appGrantActive()){try{if(await verifyGrant(true))return true;}catch(e){alert(e.message);return false}}
   else if(unlockToken)releaseLocalGrant();
   if(auth()!==session)return false;
   let access;try{access=await api('/access',undefined,undefined,{session})}catch(e){alert(e.message);return false}
   if(auth()!==session)return false;
   if(!access.canManage){alert('Dieser Bereich ist nur für die Restaurantverwaltung freigegeben.');return false}
 if(installedOwnerApp()&&access.ownerAppEligible){
  try{if(await restoreAppGrant(session))return true;}catch(e){alert(e.message);return false;}if(auth()!==session)return false;
  return new Promise(resolve=>{const d=dialog('Betreiber-App freigeben');d.content.innerHTML='<p>Einmal mit deinem Kontokennwort bestätigen. Danach ist auf diesem Gerät für bis zu 8 Stunden keine Verwaltungs-PIN nötig.</p><form autocomplete="off"><label>Kontokennwort<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label><button type="submit">Freigeben</button></form>';
   const close=d.close;d.close=()=>{close();resolve(false)};d.overlay.querySelector('[data-close]').onclick=d.close;d.overlay.onclick=e=>{if(e.target===d.overlay)d.close()};d.overlay.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();d.close()}});
   d.content.querySelector('form').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');if(button.disabled)return;button.disabled=true;try{rememberGrant(await api('/owner-app-unlock',formValues(e.currentTarget),'POST',{session}),session,true);close();resolve(true);}catch(err){d.message.textContent=err.message;button.disabled=false;}};d.content.querySelector('input')?.focus();});
 }
 return new Promise(resolve=>{const d=dialog(access.configured?'Verwaltungs-PIN':'Verwaltungs-PIN einrichten');d.content.innerHTML='<p>'+(!access.configured?'Bestätige dein Kontokennwort und lege deine eigene Verwaltungs-PIN fest.':'Gib deine persönliche Verwaltungs-PIN ein.')+'</p><form autocomplete="off">'+(!access.configured?'<label>Kontokennwort<input name="password" type="password" autocomplete="off" data-lpignore="true" data-1p-ignore="true" required></label>':'')+'<label>'+(!access.configured?'Neue PIN':'PIN')+'<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="one-time-code" data-lpignore="true" data-1p-ignore="true" data-form-type="other" spellcheck="false"></label><button type="submit">Freigeben</button></form>'+(access.configured?'<button type="button" data-reset title="PIN mit Kontokennwort neu setzen">PIN vergessen?</button>':'');const close=d.close;d.close=()=>{close();resolve(false)};d.overlay.querySelector('[data-close]').onclick=d.close;d.overlay.onclick=e=>{if(e.target===d.overlay)d.close()};d.overlay.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();d.close()}});d.content.querySelector('[data-reset]')?.addEventListener('click',()=>{d.close();gate=null;const oldApi=access;oldApi.configured=false;resetPin().catch(e=>alert(e.message))});d.content.querySelector('form').onsubmit=async e=>{e.preventDefault();const submit=e.currentTarget.querySelector('button');submit.disabled=true;try{const b=formValues(e.currentTarget),j=await api(access.configured?'/unlock':'/setup',b,'POST',{session});rememberGrant(j,session);close();resolve(true)}catch(err){d.message.textContent=err.message;submit.disabled=false}};d.content.querySelector('input')?.focus()})})();try{return await gate}finally{gate=null}};
 async function resetPin(){const session=auth();const d=dialog('Verwaltungs-PIN neu setzen');d.content.innerHTML='<form autocomplete="off"><label>Kontokennwort<input name="password" type="password" autocomplete="off" data-lpignore="true" data-1p-ignore="true" required></label><label>Neue PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{6,8}" maxlength="8" required autocomplete="one-time-code" data-lpignore="true" data-1p-ignore="true" data-form-type="other" spellcheck="false"></label><button>PIN speichern</button></form>';d.content.querySelector('form').onsubmit=async e=>{e.preventDefault();try{const j=await api('/setup',formValues(e.currentTarget),'POST',{session});rememberGrant(j,session);d.close();await window.showModule('personalmanagement')}catch(err){d.message.textContent=err.message}}}
 function formValues(form){const values=Object.fromEntries(new FormData(form));form.querySelectorAll('input[type="password"]').forEach(input=>input.value='');return values}
 const labels={start:'Arbeitsbeginn',pause:'Pause beginnen',resume:'Pause beenden',end:'Arbeitsende'},states={off:'Nicht im Dienst',working:'Bei der Arbeit',paused:'In Pause'};
 document.getElementById('personnelBtn').onclick=async()=>{if(!rid()||!auth()){alert('Bitte zuerst einen Betrieb anmelden und auswählen.');return}const d=dialog('Stempeluhr'),restaurantId=rid();try{const j=await api('/people?restaurantId='+encodeURIComponent(restaurantId));d.content.innerHTML='<p>PIN bestätigen: Dienst beginnen oder einen laufenden Dienst beenden. Während einer Pause werden keine neuen Tischaufträge freigegeben.</p><form autocomplete="off"><label>Name<select name="employeeId" required><option value="">Mitarbeiter wählen</option>'+j.people.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.display_name)+'</option>').join('')+'</select></label><label>Persönliche PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" required autocomplete="one-time-code" data-lpignore="true" data-1p-ignore="true" data-form-type="other" spellcheck="false"></label><label>Was möchtest du buchen?<select name="action"><option value="toggle">Dienst beginnen oder beenden</option><option value="pause">Pause beginnen</option><option value="resume">Pause beenden</option></select></label><button>PIN bestätigen</button></form>';d.content.querySelector('select').focus();let requestId=crypto.randomUUID(),busy=false;d.content.querySelector('form').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const form=e.currentTarget,submit=form.querySelector('button'),b={restaurantId,...formValues(form),requestId};submit.disabled=true;try{const status=await api('/clock',b);b.pin='';d.content.innerHTML='<p><b>'+esc(j.people.find(p=>p.id===b.employeeId)?.display_name)+'</b> · '+states[status.state]+'</p>';d.message.textContent=status.state==='off'?'Dienst beendet. Zeiterfassung gestoppt; keine neuen Tischaufträge aufs Handy.':'Buchung gespeichert.';if(status.openTables?.length)d.content.innerHTML+='<p>Offene Tische an die Leitung oder einen anderen Mitarbeiter übergeben: '+status.openTables.map(t=>esc(t.name)).join(', ')+'. Bestellungen bleiben erhalten.</p>';}catch(err){d.message.textContent=err.message;submit.disabled=false;busy=false;/* A retry of an uncertain network result keeps the same booking ID. */}};d.content.querySelector('form').oninput=()=>{if(!busy)requestId=crypto.randomUUID()};}catch(err){d.message.textContent=err.message}};


 window.renderPersonnelModule=async view=>{const area=document.getElementById('moduleBody'),restaurantId=rid(),query='?restaurantId='+encodeURIComponent(restaurantId);const nav='<div class="personnel-actions">'+[['personalservice','Servicezugänge'],['dienstplan','Dienstplan'],['zeiterfassung','Zeiterfassung'],['stunden','Stundenübersicht']].map(([v,t])=>'<button data-personnel-view="'+v+'">'+t+'</button>').join('')+'<button data-lock>Einstellungen sperren</button></div>';
 if(view==='personalmanagement'){const tiles=[['personalservice','Mitarbeiter & Zugänge','Servicezugänge und Tischzuweisung','M7 10a5 5 0 1 0 10 0a5 5 0 1 0-10 0M3 23v-2a9 9 0 0 1 18 0v2'],['dienstplan','Dienstplan','Dienste, Urlaub und Vertretung','M4 6h20v20H4zM8 2v8M20 2v8M4 13h20M9 18h3M17 18h3'],['zeiterfassung','Stempelzeiten','Kommen, Gehen und Korrekturen','M14 3a11 11 0 1 0 0 22a11 11 0 1 0 0-22M14 7v7l5 3'],['stunden','Monatsstunden','Auswerten und drucken','M5 3h18v23H5zM9 9h10M9 14h10M9 19h6']];const personnelTheme=(()=>{try{return localStorage.getItem('bringness-personnel-theme')||(window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{return 'light'}})();area.innerHTML='<div class="personnel-home'+(personnelTheme==='dark'?' personnel-home-dark':'')+'"><div class="personnel-head" data-theme="'+personnelTheme+'"><span class="personnel-head-logo" aria-hidden="true">B</span><span class="personnel-head-text"><strong>Personal</strong><small>Bringness POS · Mitarbeiter, Dienstplan & Zeiten</small></span><button type="button" class="personnel-theme-toggle" aria-pressed="'+(personnelTheme==='dark')+'" onclick="var h=this.closest(\'.personnel-head\'),d=h.dataset.theme!==\'dark\';h.dataset.theme=d?\'dark\':\'light\';this.textContent=d?\'☀ Hell\':\'🌙 Dark\';this.setAttribute(\'aria-pressed\',d);try{localStorage.setItem(\'bringness-personnel-theme\',d?\'dark\':\'light\')}catch(e){}var w=h.parentElement;if(w)w.classList.toggle(\'personnel-home-dark\',d)">'+(personnelTheme==='dark'?'☀ Hell':'🌙 Dark')+'</button></div><div class="personnel-home-grid">'+tiles.map(([v,t,d,icon])=>'<button type="button" class="personnel-home-tile" data-personnel-view="'+v+'"><svg viewBox="0 0 28 28" aria-hidden="true"><path d="'+icon+'"/></svg><span><strong>'+t+'</strong><small>'+d+'</small></span><span aria-hidden="true">→</span></button>').join('')+'</div><div class="personnel-home-footer"><small>Die Verwaltungs-PIN schützt die Einstellungen.</small><button type="button" data-lock>Einstellungen sperren</button></div></div>'; }
 else if(view==='stunden'){const people=await api('/employees'+query);area.innerHTML=nav+'<div data-monthly-report></div><p>Dienstzeiten werden nicht nach einem Monat gelöscht. Mindestaufbewahrung: 24 Monate; längere notwendige Aufbewahrung bleibt möglich.</p>';await window.renderPersonnelReport(area.querySelector('[data-monthly-report]'),{people:people.employees,name:document.getElementById('restaurant').selectedOptions[0]?.textContent||'Betrieb',request:filters=>api('/report'+query+'&'+new URLSearchParams(filters))});}
 else{const j=await api('/entries'+query);area.innerHTML=nav+'<h3>Stempelbuchungen der letzten 90 Tage</h3><div class="personnel-table"><table><thead><tr><th>Name</th><th>Buchung</th><th>Zeit</th><th>Korrektur</th></tr></thead><tbody>'+[...j.entries].reverse().map(e=>'<tr><td>'+esc(e.display_name)+'</td><td>'+labels[e.action]+'</td><td>'+esc(new Date(e.effective_at).toLocaleString('de-DE',{hourCycle:'h23'}))+'</td><td>'+esc(e.correction_reason||'')+' <button data-correct="'+esc(e.id)+'">Korrigieren</button></td></tr>').join('')+'</tbody></table></div>';area.querySelectorAll('[data-correct]').forEach(btn=>btn.onclick=()=>{const d=dialog('Stempelzeit korrigieren');d.content.innerHTML='<form autocomplete="off"><label>Korrigiertes Datum<input name="localDate" type="date" required></label><label>Korrigierte Uhrzeit<input name="localClock" type="text" placeholder="HH:MM" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" maxlength="5" title="24-Stunden-Format, z. B. 09:00 oder 22:30" required></label><label>Begründung<input name="reason" minlength="3" maxlength="300" required></label><button>Nachvollziehbar speichern</button></form>';d.content.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=formValues(e.currentTarget);try{await api('/correct',{restaurantId,entryId:btn.dataset.correct,effectiveAt:localDateTime(b.localDate,b.localClock).toISOString(),reason:b.reason});d.close();await window.renderPersonnelModule(view)}catch(err){d.message.textContent=err.message}}})}
 area.querySelectorAll('[data-personnel-view]').forEach(b=>b.onclick=()=>window.showModule(b.dataset.personnelView));area.querySelector('[data-lock]')?.addEventListener('click',()=>lock());
 };
 document.querySelectorAll('[data-legal]').forEach(button=>button.onclick=()=>{const name=button.dataset.legal,d=dialog(name==='impressum'?'Impressum':'Datenschutz');d.content.innerHTML='<iframe title="'+(name==='impressum'?'Impressum':'Datenschutz')+'" src="/'+name+'" style="width:100%;height:60vh;border:0" sandbox=""></iframe>'});
})();


