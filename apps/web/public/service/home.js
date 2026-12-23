(()=>{
'use strict';
const q=id=>document.getElementById(id);
let context=null,revision=0,loadedAt=0,loading=false,posSelected=false,activeView=null;
const token=()=>localStorage.getItem('bringness-waiter-token');
const current=c=>context===c&&token()===c.session;
const fmt=(value,options)=>new Date(value).toLocaleString('de-DE',{hourCycle:'h23',...options});
async function read(path,c){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{const response=await fetch('/api/v1'+path,{signal:controller.signal,headers:{authorization:'Bearer '+c.session}});const result=await response.json();if(!response.ok)throw Error(result.error||'Daten konnten nicht geladen werden.');return result;}finally{clearTimeout(timer);}
}
function openTimes(target){
 if(!context)return;
 q('serviceBell').open=false;q('serviceMore').open=true;q('myTimes').open=true;
 if(target==='swap'){const swaps=q('teamSwaps');if(swaps){swaps.open=true;swaps.scrollIntoView?.({block:'nearest'});}else q('homeNotice').textContent='Schichttausch wird geladen. Bitte erneut öffnen.';}
 if(target==='sick'){
  const open=()=>{const details=q('myAbsences')?.querySelector('details');if(details){details.open=true;details.scrollIntoView?.({block:'nearest'});return true;}return false;};
  if(!open())q('homeNotice').textContent='Krankmeldung wird geladen. Bitte kurz warten.';
  window.bnServiceDuty?.openSickness().then(()=>{if(context&&open())q('homeNotice').textContent='';});
 }
}
async function refresh(force=false){
 const c=context;if(!c||!current(c)||loading||!force&&Date.now()-loadedAt<30000)return;
 loading=true;const version=revision;
 try{
  const result=await read('/waiter/duty',c);if(!current(c)||version!==revision)return;
  const shifts=(result.shifts||[]).filter(s=>Date.parse(s.ends_at)>Date.now()).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
  const host=q('homeShifts');host.replaceChildren();
  for(const shift of shifts.slice(0,3)){
   const item=document.createElement('article');item.className='home-shift';
   const day=document.createElement('p');day.className='muted home-shift-day';day.textContent=fmt(shift.starts_at,{weekday:'short',day:'2-digit',month:'long'});
   const sameDay=new Date(shift.starts_at).toDateString()===new Date(shift.ends_at).toDateString();
   const title=document.createElement('strong');title.textContent=fmt(shift.starts_at,{hour:'2-digit',minute:'2-digit'})+' – '+fmt(shift.ends_at,{...sameDay?{}:{day:'2-digit',month:'2-digit'},hour:'2-digit',minute:'2-digit'});
   const note=document.createElement('p');note.className='muted';note.textContent=[c.boot.employee.restaurant_name,shift.note,shift.coverage_state==='replaced'?'Vertretung':null].filter(Boolean).join(' · ');item.append(day,title,note);host.append(item);
  }
  if(!shifts.length)host.textContent='Aktuell sind keine kommenden Dienste eingetragen.';
  loadedAt=Date.now();
 }catch(error){if(current(c)&&version===revision)q('homeShifts').textContent='Dienstplan nicht verfügbar: '+(error.name==='AbortError'?'Verbindung dauert zu lange. Bitte erneut laden.':error.message);}
 finally{if(version===revision)loading=false;}
}
async function team(){
 const c=context;if(!c||!current(c))return;const dialog=q('homeTeamDialog');q('homeTeamList').textContent='Service-Team wird geladen…';if(!dialog.open)dialog.showModal();
 try{
  const result=await read('/service-team?'+new URLSearchParams({restaurantId:c.boot.employee.restaurant_id,mode:'directory'}),c);if(!current(c))return;
  const host=q('homeTeamList');host.replaceChildren();const self=document.createElement('p');self.textContent=(c.boot.name||'Mein Zugang')+' (ich)';host.append(self);
  for(const member of result.coworkers||[]){const row=document.createElement('p');row.textContent=member.display_name;host.append(row);}
  if(result.coworkers?.length===100){const note=document.createElement('p');note.textContent='Bis zu 100 weitere Servicezugänge angezeigt.';host.append(note);}
 }catch(error){if(current(c))q('homeTeamList').textContent='Service-Team nicht verfügbar: '+(error.name==='AbortError'?'Bitte erneut versuchen.':error.message);}
}
function setPos(selected){
 posSelected=!!selected&&!!context&&['app','standby'].includes(activeView);
 document.body.classList.toggle('service-pos-view',posSelected);
 q('serviceHome').hidden=!context||posSelected||!['app','standby'].includes(activeView);
 q('serviceBack').hidden=!posSelected;
}
function clear(){posSelected=false;activeView=null;document.body.classList.remove('service-pos-view');q('serviceBack').hidden=true;revision++;context=null;loading=false;loadedAt=0;q('serviceHome').hidden=true;q('serviceBell').hidden=true;q('serviceBell').open=false;q('serviceAvatar').hidden=true;if(q('homeTeamDialog').open)q('homeTeamDialog').close();for(const id of ['homeTeamList','homeShifts','mySchedule','homeGreeting','homeRestaurant','homeNotice','serviceAvatar'])q(id)?.replaceChildren();q('myAbsences')?.remove();}
window.bnServiceHome={
 update(boot){
  const session=token(),employee=boot?.employee;if(!session||!employee||employee.stamp_pin_digits!==4){clear();return;}
  if(!context||context.session!==session||context.boot.employee.id!==employee.id||context.boot.employee.restaurant_id!==employee.restaurant_id){clear();context={session,boot};q('homeShifts').textContent='Dienstplan wird geladen…';}else context.boot=boot;
  const name=String(boot.name||'').trim(),hour=new Date().getHours(),greeting=hour<11?'Guten Morgen':hour<18?'Guten Tag':'Guten Abend';
  q('homeGreeting').textContent=greeting+(name?', '+name.split(/\s+/)[0]:'')+'!';q('homeRestaurant').textContent=employee.restaurant_name||'';q('homeDate').textContent=new Date().toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'});
  q('serviceAvatar').textContent=name.split(/\s+/).filter(Boolean).map(part=>Array.from(part)[0]).slice(0,2).join('').toLocaleUpperCase('de-DE')||'B';
  q('homePosState').textContent=employee.duty_state==='working'?'Service öffnen':'Zuerst im Betrieb einstempeln';refresh();
 },
 show(view){activeView=view;const visible=!!context&&['app','standby'].includes(view);q('serviceBell').hidden=!visible;q('serviceAvatar').hidden=!visible;if(!visible)clear();else setPos(posSelected);},setPos,clear
};
for(const button of document.querySelectorAll('[data-home-action]'))button.addEventListener('click',()=>{
 if(!context||!current(context))return;const action=button.dataset.homeAction;
 if(['schedule','swap','sick'].includes(action))openTimes(action);
 else if(action==='team')team();
 else if(action==='pos'){const working=context.boot.employee.duty_state==='working';setPos(true);window.scrollTo?.({top:0,behavior:'instant'});if(!working)q('homeNotice').textContent='Bitte zuerst an der Kasse im Betrieb einstempeln. Danach wird der Service-POS freigegeben.';}
});
q('serviceAvatar').onclick=()=>{q('serviceBell').open=false;q('serviceMore').open=true;q('accessSettings').open=true;};
q('serviceBell').addEventListener('toggle',()=>{if(q('serviceBell').open){q('signalSettings').open=true;q('serviceMore').open=false;}});
q('serviceMore').addEventListener('toggle',()=>{if(q('serviceMore').open)q('serviceBell').open=false;});
q('homeTeamDialog').querySelector('[data-home-close]').onclick=()=>q('homeTeamDialog').close();
window.addEventListener('storage',event=>{if(event.key==='bringness-waiter-token'||event.key===null)clear();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
})();
