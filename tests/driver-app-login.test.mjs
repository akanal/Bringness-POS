import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const dir='apps/web/public/fahrer/';
const rid='12345678-1234-1234-1234-123456789abc',email='driver@example.test',token='a'.repeat(64),driverId='test-driver';
const tick=()=>new Promise(r=>setImmediate(r));
class Element{constructor(){this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.textContent='';}replaceChildren(){this.textContent='';}}
function form(extra={}){const submit=new Element();return Object.assign(new Element(),{elements:extra,submit,querySelector:()=>submit});}
function fixture({kind='activate',noCookie=false,expired=false,initialSession=false,wrongCookie=false}={}){
 const nodes=Object.fromEntries(['activation','login','dashboard','message','orders','driverName','profileDriverName','profileRating','profileEmail','profileBusiness','profileActionStatus','profileResetPassword','profileRefresh','profileLogout','pushStatus','driverTone','driverTourTone','previewDriverTone','previewTourTone','driverSoundEnabled','driverSpeechEnabled','navigationSpeechEnabled','previewNavigationSpeech','driverVolume','driverVolumeLabel','previewSpeech','signalFeedback','signalView','bellBtn','newOrdersLink','scheduleStatus','driverSchedule','profileNotificationTest','profileInstallApp','passkeyStatus','passkeyDevices','setupPasskey','passkeyLogin','navigationView','navigationTarget','navigationInstruction','navigationDistance','navigationRemaining','navigationEta','navigationStatus','navigationMap','navigationArrow','navigationSpeechToggle','navigationRecenter','navigationFallback','navigationStop','navigationArrived','logout','cancelLink'].map(x=>[x,new Element()]));
 nodes.dashboard.hidden=true;nodes.activation.hidden=true;
 nodes.activate=form();nodes.signIn=form({restaurantId:new Element(),email:new Element(),password:new Element()});nodes.forgot=new Element();nodes.newPassword=new Element();nodes.newPassword.value='sicheres-passwort';
 const calls=[],storage=new Map(),events=new Map(),intervals=new Map(),spoken=[],played=[];let signed=initialSession,cleared=false,intervalId=0,orderRows=[];
 const fetch=async(path,opt)=>{
  const a=path.split('/').pop(),b=opt.body?JSON.parse(opt.body):null;calls.push({a,b});let status=200,data={};
  if(a==='redeem-link'){assert.deepEqual(b,{kind,token,password:'sicheres-passwort'});if(expired){status=400;data={error:'Link abgelaufen',code:'DRIVER_LINK_EXPIRED'};}else{signed=true;data={driverId,restaurantId:rid,email};}}
  if(a==='login'){signed=true;data={driverId,restaurantId:rid,email};}if(a==='password-reset')data={message:'Anfrage angenommen. Bitte E-Mail prüfen.'};
  if(a==='session'){if(!signed||noCookie)status=401;else data={id:wrongCookie?'other':driverId,restaurant_id:rid,display_name:'Testfahrer',email};}
  if(a==='orders')data={orders:orderRows,collections:[]};if(a==='logout')signed=false;
  return {ok:status===200,status,json:async()=>data};
 };
 const document={hidden:false,getElementById:id=>nodes[id],querySelectorAll:()=>[],addEventListener(){}};
 const window={addEventListener:(name,fn)=>events.set(name,fn),localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},speechSynthesis:{speak:utterance=>spoken.push(utterance.text)},AudioContext:class{constructor(){played.push(true);this.currentTime=0;this.destination={};this.state='running';}createOscillator(){return{frequency:{setValueAtTime(){}},connect(){},start(){},stop(){}};}createGain(){return{gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}resume(){return Promise.resolve();}close(){this.state='closed';return Promise.resolve();}}};
 const context={document,window,location:{search:'',hash:kind?'#'+kind+'='+token:'',pathname:'/fahrer/'},history:{replaceState(){cleared=true;context.location.hash='';}},localStorage:window.localStorage,URLSearchParams,FormData:class{constructor(f){this.f=f;}*[Symbol.iterator](){for(const [k,v] of Object.entries(this.f.elements))yield[k,v.value];}},setTimeout,clearTimeout,setInterval:(fn,ms)=>{intervals.set(++intervalId,{fn,ms});return intervalId;},clearInterval:id=>intervals.delete(id),fetch};
 vm.runInNewContext(source(dir+'preferences.js'),context);vm.runInNewContext(source(dir+'app.js'),context);return {nodes,calls,storage,intervals,document,spoken,played,preferences:window.BringnessDriverPreferences,setOrders:orders=>{orderRows=orders;},cleared:()=>cleared};
}
async function submit(form){form.onsubmit({preventDefault(){},currentTarget:form});await tick();await tick();}
test('login offers business, email and mandatory password plus discreet forgot button, and retains the PWA icon',()=>{
 const html=source(dir+'index.html');assert.match(html,/autocomplete="current-password"/);assert.match(html,/autocomplete="new-password"/);
 assert.deepEqual([...html.matchAll(/<input[^>]*name="([^"]+)"/g)].map(m=>m[1]),['newPassword','restaurantId','email','password']);
 assert.doesNotMatch(html,/refreshOrders|>Aktualisieren</);
 assert.match(html,/app\.js\?v=fahrer-reliable-route-20261229-v15/);assert.match(html,/preferences\.js\?v=fahrer-reliable-route-20261229-v15/);assert.match(source(dir+'sw.js'),/bringness-fahrer-reliable-route-20261229-v15/);assert.match(source(dir+'sw.js'),/preferences\.js\?v=fahrer-reliable-route-20261229-v15/);assert.match(source(dir+'sw.js'),/app\.js\?v=fahrer-reliable-route-20261229-v15/);
 assert.match(html,/Passwort vergessen/);assert.doesNotMatch(html,/Anmeldelink anfordern|ohne Passwort/);
 const manifest=JSON.parse(source(dir+'manifest.webmanifest'));assert.match(manifest.icons[0].src,/icon.svg\?v=/);assert.equal(manifest.start_url,'/fahrer/');assert.match(source(dir+'icon.svg'),/#174b35/);
});
test('password login authenticates; forgot button requests a set-password link',async()=>{
 const {nodes:n,calls,storage}=fixture({kind:null});await tick();
 n.signIn.elements.restaurantId.value=' '+rid+' ';n.signIn.elements.email.value=' '+email+' ';n.signIn.elements.password.value='sicheres-passwort';
 await submit(n.signIn);assert.deepEqual(calls.find(x=>x.a==='login').b,{restaurantId:rid,email,password:'sicheres-passwort'});await n.forgot.onclick();assert.deepEqual(calls.find(x=>x.a==='password-reset').b,{restaurantId:rid,email});assert.match(n.message.textContent,/Anfrage angenommen/);
 assert.equal(n.dashboard.hidden,false);
});
for(const kind of ['activate','login'])test(kind+' link requires explicit confirmation, then restores verified business and session',async()=>{
 const f=fixture({kind}),{nodes:n,calls,storage}=f;
 assert.equal(n.activation.hidden,false);assert.equal(calls.length,0);assert.equal(f.cleared(),false);
 await submit(n.activate);assert.equal(f.cleared(),true);assert.equal(n.dashboard.hidden,false);assert.equal(n.driverName.textContent,'Testfahrer');assert.equal(n.signIn.elements.restaurantId.value,rid);assert.equal(n.signIn.elements.email.value,email);assert.equal(storage.get('bringness-driver-business'),rid);
 await n.logout.onclick();assert.equal(n.dashboard.hidden,true);assert.equal(n.login.hidden,false);
});
test('invalid/expired link stays blocked and can be replaced via password-reset',async()=>{
 const {nodes:n,cleared}=fixture({kind:'login',expired:true});
 await submit(n.activate);assert.match(n.message.textContent,/DRIVER_LINK_EXPIRED/);assert.equal(n.dashboard.hidden,true);assert.equal(cleared(),false);
 n.cancelLink.onclick();assert.equal(cleared(),true);assert.equal(n.login.hidden,false);assert.equal(n.activation.hidden,true);
});
for(const opts of [{noCookie:true},{wrongCookie:true}])test('unavailable or wrong session cookie is distinguished from rejected link: '+JSON.stringify(opts),async()=>{
 const {nodes:n}=fixture({kind:'login',...opts});await submit(n.activate);assert.match(n.message.textContent,/Sitzung nicht verfügbar/);assert.equal(n.dashboard.hidden,true);
});
test('existing valid driver cookie opens dashboard without a new email',async()=>{
 const {nodes:n,calls}=fixture({kind:null,initialSession:true});await tick();assert.equal(n.dashboard.hidden,false);assert.equal(calls.some(x=>x.a==='login'),false);
});
test('driver orders refresh every five seconds only while signed in and visible, with one interval',async()=>{
 const f=fixture({kind:null,initialSession:true});await tick();await tick();
 assert.equal(f.nodes.dashboard.hidden,false);assert.equal(f.intervals.size,1);
 const [timerId,timer]=[...f.intervals.entries()][0];assert.equal(timer.ms,5000);
 const initialLoads=f.calls.filter(x=>x.a==='orders').length;await timer.fn();await tick();
 assert.equal(f.calls.filter(x=>x.a==='orders').length,initialLoads+1);
 f.document.hidden=true;await timer.fn();await tick();assert.equal(f.calls.filter(x=>x.a==='orders').length,initialLoads+1);
 f.document.hidden=false;
 f.nodes.signIn.elements.restaurantId.value=rid;f.nodes.signIn.elements.email.value=email;f.nodes.signIn.elements.password.value='sicheres-passwort';
 await submit(f.nodes.signIn);assert.equal(f.intervals.size,1);assert.equal(f.intervals.has(timerId),true);
 await f.nodes.logout.onclick();assert.equal(f.intervals.size,0);assert.equal(f.nodes.login.hidden,false);
});
test('new assigned order plays the personal tone and private German announcement only once',async()=>{
 const f=fixture({kind:null,initialSession:true});await tick();await tick();
 f.nodes.driverTone.value='gong';f.nodes.driverTone.onchange();
 f.nodes.driverSpeechEnabled.checked=true;f.nodes.driverSpeechEnabled.onchange();
 assert.deepEqual({...f.preferences.readSettings(driverId)},{tone:'gong',tourTone:'ring',soundEnabled:true,speechEnabled:true,navigationSpeechEnabled:true,volume:80});
 f.setOrders([{id:'order-42',number:42,state:'assigned',destination:['Geheime Straße 7']}]);
 const timer=[...f.intervals.values()][0];await timer.fn();await tick();await tick();
 await new Promise(resolve=>setTimeout(resolve,950));
 assert.equal(f.played.length>=1,true,'new order activates the personal AudioContext');
 assert.deepEqual(f.spoken,['Sie haben eine Bestellung. Nummer 42.']);
 await timer.fn();await tick();await tick();
 assert.equal(f.played.length>=1,true);assert.equal(f.spoken.length,1);
});

test('profile uses verified driver identity for reset, refresh and logout',async()=>{
 const {nodes:n,calls}=fixture({kind:null,initialSession:true});await tick();await tick();
 assert.equal(n.profileEmail.textContent,email);assert.equal(n.profileBusiness.textContent,rid);
 // A modified login input must not change who gets the signed-in profile reset.
 n.signIn.elements.email.value='other@example.test';
 await n.profileResetPassword.onclick();assert.deepEqual(calls.filter(x=>x.a==='password-reset').at(-1).b,{restaurantId:rid,email});
 assert.match(n.profileActionStatus.textContent,/Anfrage angenommen/);
 await n.profileRefresh.onclick();assert.match(n.profileActionStatus.textContent,/Profil aktualisiert/);
 await n.profileLogout.onclick();assert.equal(n.login.hidden,false);assert.equal(n.profileEmail.textContent,'–');
});
