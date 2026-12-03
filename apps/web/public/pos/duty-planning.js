(()=>{
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let busy=false, acknowledging=false, noticeRevision=0;const dismissedByRestaurant=new Map();
function dismissedFor(id){if(!dismissedByRestaurant.has(id)){let ids=[];try{const saved=JSON.parse(localStorage.getItem('bringness-roster-dismissed:'+id)||'[]');if(Array.isArray(saved))ids=saved.filter(x=>typeof x==='string').slice(-500)}catch{}dismissedByRestaurant.set(id,new Set(ids))}return dismissedByRestaurant.get(id)}
const rid=()=>document.getElementById('restaurant')?.value;
async function api(body){const token=localStorage.getItem('bringness-pos-token'),r=await fetch('/api/v1/roster'+(body?'':'?restaurantId='+encodeURIComponent(rid())),{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body?{body:JSON.stringify({...body,restaurantId:rid()})}:{})});const j=await r.json();if(!r.ok)throw Error(j.error||'Dienstplanung fehlgeschlagen');return j}
async function acknowledge(restaurantId, events, button, banner, feedback){
 if(acknowledging||rid()!==restaurantId||!events.length)return;
 acknowledging=true;
 noticeRevision++;
 button.disabled=true;
 try{
  await api({action:'acknowledge',eventIds:events.map(event=>event.id)});
  if(rid()===restaurantId){banner.hidden=true;if(feedback!==banner)feedback.textContent='Meldungen wurden als gelesen markiert.'}
 }catch{
  if(rid()===restaurantId){
   const message=document.createElement('span');
   message.setAttribute('role','status');
   message.textContent=' Bestätigung fehlgeschlagen. Bitte erneut versuchen.';
   if(feedback===banner){banner.querySelector('[role="status"]')?.remove();banner.append(message)}
   else feedback.replaceChildren(message);
  }
 }finally{
  acknowledging=false;
  button.disabled=false;
 }
}
const names={'cancel-sick':'KRANKMELDUNG ZURÜCKGENOMMEN',sick:'Krankmeldung',return:'Rückmeldung zum Dienst',vacation:'Urlaubsantrag',approve:'Urlaub genehmigt',decline:'Urlaub abgelehnt'};
async function refresh(){if(busy||acknowledging||!rid()||!localStorage.getItem('bringness-pos-token')||document.hidden)return;busy=true;try{const restaurantId=rid(),revision=noticeRevision,j=await api();if(rid()!==restaurantId||revision!==noticeRevision)return;const dismissed=dismissedFor(restaurantId),events=j.events.filter(e=>!dismissed.has(e.id)).sort((a,b)=>Number(b.kind==='cancel-sick')-Number(a.kind==='cancel-sick'));let banner=document.getElementById('rosterNotice');if(!banner){banner=document.createElement('div');banner.id='rosterNotice';banner.className='modulecard';document.getElementById('workspace')?.prepend(banner)}banner.hidden=!events.length;banner.textContent=events.map(e=>(e.display_name||'Mitarbeiter')+': '+(names[e.kind]||e.kind)).join(' · ');if(events.length){const link=document.createElement('button');link.textContent='Dienstplan öffnen';link.onclick=()=>window.showModule('dienstplan');banner.append(' ',link);const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Meldungen als gelesen markieren');close.title='Meldungen als gelesen markieren';close.onclick=()=>acknowledge(restaurantId,events,close,banner,banner);banner.append(' ',close)}
if(document.body.dataset.posView!=='dienstplan')return;const host=document.getElementById('moduleBody');if(!host||!document.getElementById('scheduleList'))return;let card=document.getElementById('absencePlanning');if(!card){card=document.createElement('section');card.id='absencePlanning';card.className='modulecard';host.append(card)}
card.innerHTML='<h3>Abwesenheiten & Urlaubsplan</h3>'+j.absences.map(a=>'<p><b>'+esc(a.display_name)+'</b> · '+(a.kind==='sick'?'Krankmeldung':'Urlaub')+' · '+esc(new Date(a.starts_at).toLocaleDateString('de-DE'))+' – '+(a.ends_at?esc(new Date(Date.parse(a.ends_at)-1).toLocaleDateString('de-DE')):'bis zur Rückmeldung')+' · '+esc({pending:'beantragt',approved:'aktiv / genehmigt',declined:'abgelehnt',ended:'beendet',cancelled:'zurückgezogen'}[a.state])+(a.kind==='vacation'&&a.state==='pending'?'<button data-action="approve" data-id="'+a.id+'">Genehmigen</button><button data-action="decline" data-id="'+a.id+'">Ablehnen</button>':'')+'</p>').join('')+'<h3>Automatische Vertretung</h3><p>Nur hier freigegebene Mitarbeiter werden automatisch eingesetzt: gleiche Rolle, kein Zeitkonflikt, maximal 8 Stunden je Schicht und 40 Stunden mit den umliegenden Diensten, mindestens 11 Stunden Abstand. Ohne passenden Ersatz bleibt der Dienst offen.</p>'+j.people.map(e=>'<label style="display:block"><input type="checkbox" data-available="'+e.id+'" '+(e.roster_available?'checked':'')+'> '+esc(e.display_name)+' für Vertretung verfügbar</label>').join('')+'<p data-message role="status"></p><button data-action="acknowledge">Meldungen als gelesen markieren</button>';
card.querySelectorAll('[data-action]').forEach(b=>b.onclick=async()=>{if(b.dataset.action==='acknowledge')return acknowledge(restaurantId,j.events,b,banner,card.querySelector('[data-message]'));b.disabled=true;try{await api({action:b.dataset.action,absenceId:b.dataset.id});busy=false;await window.showModule('dienstplan');setTimeout(refresh,100)}catch(e){card.querySelector('[data-message]').textContent=e.message;b.disabled=false}});
card.querySelectorAll('[data-available]').forEach(b=>b.onchange=async()=>{b.disabled=true;try{await api({action:'availability',employeeId:b.dataset.available,available:b.checked});busy=false;await window.showModule('dienstplan');setTimeout(refresh,100)}catch(e){card.querySelector('[data-message]').textContent=e.message;b.disabled=false}});
const list=document.getElementById('scheduleList');list.innerHTML=j.shifts.map(s=>'<p><b>'+esc(s.display_name)+'</b> · '+esc(new Date(s.starts_at).toLocaleString('de-DE',{hourCycle:'h23'}))+' – '+esc(new Date(s.ends_at).toLocaleString('de-DE',{hourCycle:'h23'}))+' · '+(s.coverage_state==='open'?'<strong>OFFEN – Vertretung benötigt</strong>':s.coverage_state==='replaced'?'automatische Vertretung':'geplant')+'</p>').join('')||'<p>Keine kommenden Dienste.</p>';
}catch{}finally{busy=false}}
document.addEventListener('bringness:pos-view',()=>setTimeout(refresh,700));setInterval(refresh,3000);setTimeout(refresh,2000);
})();
