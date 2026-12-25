(()=>{const $=id=>document.getElementById(id);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const grantKey='bringness-owner-app-admin';
function grant(){try{const g=JSON.parse(sessionStorage.getItem(grantKey)||'null');return g&&g.unlockToken&&Date.parse(g.expiresAt)>Date.now()?g.unlockToken:null;}catch{return null;}}
function headers(extra={}){const t=grant();return {authorization:'Bearer '+localStorage.getItem('bringness-pos-token'),...(t?{'x-personnel-unlock':t}:{}),...extra};}
async function api(path,options={}){const r=await fetch('/api/v1/personnel'+path,{...options,headers:headers(options.headers||{})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Fehlercode: POS-PERSONNEL-'+r.status);return d;}
function restaurantId(){return $('restaurant')?.value||localStorage.getItem('bringness-pos-restaurant')||'';}
function mount(){
 if($('profitReportCard'))return true;
 const host=[...document.querySelectorAll('section,article,div')].find(e=>e.children.length<40&&/Zahlung & Buchhaltung/.test(e.textContent||'')&&e.querySelector('h2,h3'))||document.querySelector('.modulepage')||document.body;
 const card=document.createElement('section');card.id='profitReportCard';card.className='card';
 card.innerHTML='<h3>Lohn & Gewinnbericht</h3><p class="muted">Nur mit Verwaltungs-PIN sichtbar. Umsatz minus Wareneinsatz, Gebühren und Lohn (Stempeluhr, Europe/Berlin).</p>'
 +'<div id="profitLock"><input id="profitPin" type="password" inputmode="numeric" autocomplete="off" placeholder="Verwaltungs-PIN"> <button type="button" id="profitUnlock">Entsperren</button></div>'
 +'<div id="profitBody" hidden>'
 +'<label>Zeitraum <select id="profitPeriod"><option value="day">Tag</option><option value="month" selected>Monat</option></select></label> '
 +'<input id="profitValue" type="month"> <button type="button" id="profitLoad">Bericht laden</button>'
 +'<div style="margin:10px 0"><label>Standardlohn €/h <input id="profitDefaultWage" inputmode="decimal" size="7"></label> '
 +'<label>Wareneinsatz % <input id="profitGoods" inputmode="decimal" size="6"></label> '
 +'<label>Gebühren % <input id="profitFee" inputmode="decimal" size="6"></label> '
 +'<button type="button" id="profitSave">Sätze speichern</button></div>'
 +'<div id="profitResult" aria-live="polite"></div>'
 +'<p><button type="button" id="profitCsv">CSV exportieren</button> <button type="button" id="profitPdf">PDF exportieren</button></p>'
 +'<h4>Stundenlohn je Mitarbeiter</h4><div id="profitWages"></div></div>'
 +'<p id="profitMsg" class="muted" aria-live="polite"></p>';
 host.appendChild(card);wire();refreshLock();return true;
}
function msg(t){const e=$('profitMsg');if(e)e.textContent=t;}
function refreshLock(){const ok=!!grant();if($('profitBody'))$('profitBody').hidden=!ok;if($('profitLock'))$('profitLock').hidden=ok;if(ok)load();}
function value(){return $('profitValue').value;}
async function load(){
 if(!grant()||!value())return;
 try{const {report:r}=await api('/profit-report?restaurantId='+encodeURIComponent(restaurantId())+'&period='+$('profitPeriod').value+'&value='+encodeURIComponent(value()));
 $('profitDefaultWage').value=(r.settings.defaultHourlyWageCents/100).toFixed(2).replace('.',',');$('profitGoods').value=String(r.settings.goodsCostPercent).replace('.',',');$('profitFee').value=String(r.settings.feePercent).replace('.',',');
 $('profitResult').innerHTML='<table><tbody>'
 +'<tr><td>Umsatz ('+r.orderCount+' bezahlte Vorgänge)</td><td>'+eur(r.revenueCents)+'</td></tr>'
 +'<tr><td>Wareneinsatz ('+r.goodsCostPercent+' %)</td><td>-'+eur(r.goodsCostCents)+'</td></tr>'
 +'<tr><td>Gebühren ('+r.feePercent+' %)</td><td>-'+eur(r.feeCents)+'</td></tr>'
 +'<tr><td>Lohn gesamt</td><td>-'+eur(r.wageTotalCents)+'</td></tr>'
 +'<tr><th>Gewinn</th><th>'+eur(r.profitCents)+'</th></tr></tbody></table>'
 +'<table><thead><tr><th>Mitarbeiter</th><th>Stunden</th><th>€/h</th><th>Quelle</th><th>Lohn</th></tr></thead><tbody>'
 +r.employees.map(e=>'<tr><td>'+esc(e.name)+'</td><td>'+(e.workMinutes/60).toFixed(2).replace('.',',')+'</td><td>'+eur(e.hourlyWageCents)+'</td><td>'+esc(e.wageSource)+'</td><td>'+eur(e.wageCents)+'</td></tr>').join('')+'</tbody></table>';
 msg('Bericht geladen: '+r.value);loadWages();
 }catch(e){msg(e.message);if(/PIN|Freigabe|entsperr/i.test(e.message)){sessionStorage.removeItem(grantKey);refreshLock();}}
}
async function loadWages(){
 try{const d=await api('/employees?restaurantId='+encodeURIComponent(restaurantId()));const list=d.employees||d.people||[];
 $('profitWages').innerHTML=list.map(e=>'<div><span>'+esc(e.display_name)+'</span> <input data-wage-for="'+e.id+'" inputmode="decimal" size="7" placeholder="Standard" value="'+(e.hourly_wage_cents==null?'':(e.hourly_wage_cents/100).toFixed(2).replace('.',','))+'"> €/h <button type="button" data-wage-save="'+e.id+'">Speichern</button></div>').join('')||'<p class="muted">Keine Mitarbeiter.</p>';
 }catch(e){msg(e.message);}
}
const num=s=>Number(String(s).trim().replace(',','.'));
async function download(kind){
 try{const r=await fetch('/api/v1/personnel/profit-report.'+kind+'?restaurantId='+encodeURIComponent(restaurantId())+'&period='+$('profitPeriod').value+'&value='+encodeURIComponent(value()),{headers:headers()});if(!r.ok)throw new Error('Export fehlgeschlagen (Fehlercode: POS-PROFIT-EXPORT-'+r.status+')');const a=document.createElement('a');a.href=URL.createObjectURL(await r.blob());a.download='gewinnbericht-'+value()+'.'+kind;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}catch(e){msg(e.message);}
}
function wire(){
 const now=new Date();$('profitValue').value=now.toISOString().slice(0,7);
 $('profitPeriod').addEventListener('change',()=>{const d=new Date();$('profitValue').type=$('profitPeriod').value==='day'?'date':'month';$('profitValue').value=$('profitPeriod').value==='day'?d.toISOString().slice(0,10):d.toISOString().slice(0,7);load();});
 $('profitUnlock').addEventListener('click',async()=>{try{const d=await api('/unlock',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pin:$('profitPin').value})});sessionStorage.setItem(grantKey,JSON.stringify({unlockToken:d.unlockToken,expiresAt:new Date(Date.now()+170000).toISOString()}));$('profitPin').value='';refreshLock();}catch(e){msg(e.message);}});
 $('profitLoad').addEventListener('click',load);
 $('profitSave').addEventListener('click',async()=>{try{await api('/profit-settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({restaurantId:restaurantId(),defaultHourlyWageCents:Math.round(num($('profitDefaultWage').value||0)*100),goodsCostPercent:num($('profitGoods').value||0),feePercent:num($('profitFee').value||0)})});msg('Sätze gespeichert.');load();}catch(e){msg(e.message);}});
 $('profitCsv').addEventListener('click',()=>download('csv'));
 $('profitPdf').addEventListener('click',()=>download('pdf'));
 $('profitWages').addEventListener('click',async ev=>{const id=ev.target.dataset?.wageSave;if(!id)return;const input=document.querySelector('[data-wage-for="'+id+'"]');try{await api('/employee-wage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({restaurantId:restaurantId(),employeeId:id,hourlyWageCents:input.value.trim()?Math.round(num(input.value)*100):null})});msg('Stundenlohn gespeichert.');load();}catch(e){msg(e.message);}});
}
let tries=0;const timer=setInterval(()=>{if(mount()||++tries>40)clearInterval(timer);},500);
document.addEventListener('DOMContentLoaded',mount);
})();
