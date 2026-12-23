import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const root=new URL('../../apps/web/public/service/',import.meta.url),html=await readFile(new URL('index.html',root),'utf8');
const wait=async check=>{for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,5));}assert.fail('Timed out');};
const w=new JSDOM(html,{url:'https://service.test/service/',runScripts:'outside-only',pretendToBeVisual:true}).window;
let response,reads=[],writes=[];const rid='11111111-1111-4111-8111-111111111111';
try{
 w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){this.dataset.scrolled='true';};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.fetch=async(url,opt={})=>{reads.push(url);assert(!opt.method||opt.method==='GET');assert.equal(opt.headers.authorization,'Bearer first');if(url.includes('service-team'))return {ok:true,json:async()=>({coworkers:[{display_name:'<img src=x onerror=alert(1)>'}]})};if(response)return response;return {ok:true,json:async()=>({shifts:[{starts_at:new Date(Date.now()+3600000).toISOString(),ends_at:new Date(Date.now()+7200000).toISOString(),note:'Terrasse <script>'}],absences:[]})};};
 w.localStorage.setItem('bringness-waiter-token','first');w.eval(await readFile(new URL('home.js',root),'utf8'));
 const boot={name:'Yasemin Kanal',employee:{id:'employee-a',restaurant_id:rid,restaurant_name:'Bistro',stamp_pin_digits:4,duty_state:'off'}};
 w.bnServiceHome.update(boot);w.bnServiceHome.show('standby');await wait(()=>w.document.querySelector('.home-shift'));
 assert.equal(w.document.getElementById('serviceHome').hidden,false);assert.equal(w.document.getElementById('serviceAvatar').textContent,'YK');assert.match(w.document.getElementById('homeGreeting').textContent,/Yasemin/);assert.match(w.document.getElementById('homePosState').textContent,/einstempeln/);assert.match(w.document.getElementById('homeShifts').textContent,/Terrasse <script>/);assert.equal(w.document.querySelectorAll('#homeShifts script').length,0);
 w.document.querySelector('[data-home-action="pos"]').click();assert.match(w.document.getElementById('homeNotice').textContent,/einstempeln/);
 assert.equal(w.document.querySelector('[data-home-action=swap]'),null);assert.equal(w.document.querySelectorAll('[data-home-action=schedule]').length,1);assert.equal(w.document.querySelector('[data-home-action=schedule]').textContent,'Mein Dienstplan');assert(!html.includes('Alle ansehen'));
 let sickOpened=0;w.bnServiceDuty={openSickness:async()=>{sickOpened++;const card=w.document.createElement('section');card.id='myAbsences';card.innerHTML='<details><summary>Krankmeldung</summary></details>';w.document.getElementById('mySchedule').before(card);}};
 w.document.querySelector('[data-home-action="sick"]').click();await wait(()=>w.document.querySelector('#myAbsences details')?.open);assert.equal(sickOpened,1);assert.equal(writes.length,0);
 w.document.getElementById('serviceBell').open=true;await wait(()=>w.document.getElementById('signalSettings').open);assert(!w.document.getElementById('serviceMore').open);assert.equal(w.document.getElementById('signalSettings').closest('details.header-bell').id,'serviceBell');
 w.document.querySelector('[data-home-action="team"]').click();await wait(()=>w.document.getElementById('homeTeamList').textContent.includes('onerror'));assert.equal(w.document.querySelectorAll('#homeTeamList img').length,0);assert(w.document.getElementById('homeTeamDialog').open);assert.match(w.document.getElementById('homeTeamList').textContent,/Yasemin Kanal \(ich\)/);
 // The former session's late response must not repopulate the new account.
 w.bnServiceHome.clear();let resolve;response=new Promise(r=>resolve=r);w.fetch=async()=>response;
 w.bnServiceHome.update(boot);w.bnServiceHome.show('standby');w.localStorage.setItem('bringness-waiter-token','second');w.bnServiceHome.clear();resolve({ok:true,json:async()=>({shifts:[{starts_at:new Date().toISOString(),ends_at:new Date(Date.now()+3600000).toISOString(),note:'OLD ACCOUNT'}]})});await new Promise(r=>setTimeout(r,10));assert.equal(w.document.getElementById('homeShifts').textContent,'');assert.equal(w.document.getElementById('homeTeamList').textContent,'');assert(!w.document.getElementById('homeTeamDialog').open);assert(w.document.getElementById('serviceHome').hidden);
 // Setup/reset views have neither dashboard nor bell; active duty links to existing POS.
 w.fetch=async()=>({ok:true,json:async()=>({shifts:[]})});w.bnServiceHome.update({...boot,employee:{...boot.employee,duty_state:'working'}});w.bnServiceHome.show('app');await wait(()=>w.document.getElementById('homeShifts').textContent.includes('keine kommenden'));
 w.document.querySelector('[data-home-action="pos"]').click();assert(w.document.body.classList.contains('service-pos-view'));assert(w.document.getElementById('serviceHome').hidden);assert(!w.document.getElementById('serviceBack').hidden);assert.match(w.document.getElementById('homePosState').textContent,/Service öffnen/);w.bnServiceHome.show('pinSetup');assert(w.document.getElementById('serviceBell').hidden);assert(w.document.getElementById('serviceHome').hidden);
 console.log('Service home: real schedule, swaps, sickness entry, signal placement, safe team text, off-duty POS, empty state and stale-session isolation passed.');
}finally{w.close();}

// Exercise the real bootstrap hook, rather than only the isolated home controller.
for(const change of ['logout','other-tab']){
 const page=new JSDOM(html,{url:'https://service.test/service/',runScripts:'outside-only',pretendToBeVisual:true}).window;
 try{
  let finish;page.setInterval=()=>0;page.localStorage.setItem('bringness-waiter-token','old-session');
  page.fetch=()=>new Promise(resolve=>finish=resolve);
  page.eval(await readFile(new URL('home.js',root),'utf8'));page.eval(await readFile(new URL('app.js',root),'utf8'));
  if(change==='logout')page.logout();else page.localStorage.setItem('bringness-waiter-token','new-session');
  finish({ok:true,json:async()=>({name:'OLD ACCOUNT',employee:{id:'old',restaurant_id:rid,stamp_pin_digits:4,duty_state:'working'},products:[],tables:[]})});
  await new Promise(resolve=>setTimeout(resolve,10));
  assert(page.document.getElementById('serviceHome').hidden);assert(page.document.getElementById('app').hidden);assert(!page.document.getElementById('homeGreeting').textContent.includes('OLD ACCOUNT'));
 }finally{page.close();}
}
console.log('Real bootstrap: logout and another tab changing the session discard late account data.');
