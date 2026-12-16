import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {JSDOM} from 'jsdom';
const root=new URL('../../',import.meta.url),read=p=>fs.readFileSync(new URL(p,root),'utf8');
const loginSource=read('server/index.js').split('\n').find(x=>x.startsWith('if(p==="/api/v1/auth/login"'));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const run=new AsyncFunction('p','req','res','body','pool','hash','json','session','loginAttempts','crypto',loginSource);
const attempts=new Map();let queries=0;
async function login(password,email='Owner@example.org'){let reply;await run('/api/v1/auth/login',{method:'POST'},{},async()=>({email,password}),{query:async(sql,args)=>{queries++;return {rows:args[1]==='correct'?[{id:'owner',display_name:'Owner'}]:[]}}},v=>v,(_,status,data)=>reply={status,...data},async()=>'session',attempts,crypto);return reply}
assert.equal((await login('')).status,400);assert.equal(queries,0);
for(let i=0;i<25;i++)assert.equal((await login('wrong')).status,401);
assert.equal((await login('correct')).status,200);
const key=crypto.createHash('sha256').update('owner@example.org').digest('hex');assert(!attempts.has(key));
attempts.set(key,{count:0,until:Date.now()+900000,blockedUntil:Date.now()+300000,level:4});
assert.equal((await login('correct')).status,200);assert(!attempts.has(key));
const w=new JSDOM(read('apps/web/public/pos/index.html'),{url:'https://pos.example.org/pos/',runScripts:'outside-only'}).window;w.console.error=()=>{};
let release,posts=0;w.fetch=async(url)=>{if(!url.includes('/auth/login'))return {ok:true,status:200,json:async()=>({})};posts++;return new Promise(resolve=>release=()=>resolve({ok:false,status:401,json:async()=>({error:'Anmeldedaten stimmen nicht'})}))};w.eval(read('apps/web/public/pos/auth.js'));w.eval(read('apps/web/public/pos/app.js'));const d=w.document,form=d.getElementById('authForm');d.getElementById('email').value='owner@example.org';d.getElementById('password').value='wrong';
form.dispatchEvent(new w.Event('submit',{cancelable:true}));form.dispatchEvent(new w.Event('submit',{cancelable:true}));assert.equal(posts,1);assert(d.getElementById('authSubmit').disabled);d.getElementById('registerTab').click();assert.equal(d.getElementById('nameField').style.display,'none');release();await new Promise(r=>setTimeout(r,0));assert(!d.getElementById('authSubmit').disabled);assert.equal(d.getElementById('authMsg').textContent,'Anmeldedaten stimmen nicht');d.getElementById('registerTab').click();assert(d.getElementById('name').required);assert.equal(d.getElementById('authSubmit').textContent,'Konto erstellen');d.getElementById('loginTab').click();assert(!d.getElementById('name').required);assert(!d.getElementById('password').hasAttribute('pattern'));d.getElementById('togglePassword').click();assert.equal(d.getElementById('password').type,'text');
w.fetch=async(url)=>{if(url.includes('/auth/login'))return {ok:true,status:200,json:async()=>({token:'valid-session',user:{role:'owner'}})};throw Error('network')};form.dispatchEvent(new w.Event('submit',{cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.equal(w.localStorage.getItem('bringness-pos-token'),'valid-session');assert.match(d.getElementById('authMsg').textContent,/Verbindung/);w.close();console.log('POS authentication passed: validation, normalized login, unlimited sequential retries, obsolete cooldown ignored, duplicate submit guard, register/login switching, password visibility and session preservation on network failure.');
const recovery=new JSDOM(read('apps/web/public/pos/index.html'),{url:'https://pos.example.org/pos/',runScripts:'outside-only'}).window;
let resolveMail,mailRequests=0;const timeouts=[];const timer=recovery.setTimeout.bind(recovery);recovery.setTimeout=(fn,ms)=>{timeouts.push(ms);return timer(fn,ms)};
recovery.fetch=async(url)=>{assert.equal(url,'/api/v1/auth/forgot-password');mailRequests++;return new Promise(resolve=>{resolveMail=()=>resolve({ok:true,status:200,json:async()=>({message:'Reset-Link angefordert.'})})})};
recovery.eval(read('apps/web/public/pos/auth.js'));recovery.eval(read('apps/web/public/pos/app.js'));recovery.document.getElementById('email').value='owner@example.org';
const resetButton=recovery.document.getElementById('forgotPassword');resetButton.click();resetButton.click();assert.equal(mailRequests,1);assert(resetButton.disabled);assert(timeouts.includes(60000));assert.match(recovery.document.getElementById('authMsg').textContent,/Bitte kurz warten/);
resolveMail();await new Promise(resolve=>setTimeout(resolve,0));assert(!resetButton.disabled);assert.equal(recovery.document.getElementById('authMsg').textContent,'Reset-Link angefordert.');recovery.close();console.log('POS recovery UI: one request while mail pending, 60-second timeout, visible progress and confirmation passed.');

// Startup ignores old view URLs; first-click article navigation beats late responses.
for(const suffix of ['?view=lizenz','?view=einstellungen','?payment=return']){
 const d=new JSDOM(read('apps/web/public/pos/index.html'),{runScripts:'outside-only',url:'https://pos.test/pos/'+suffix}),v=d.window;
 v.Headers=Headers;v.AbortController=AbortController;v.alert=()=>{};v.HTMLElement.prototype.scrollIntoView=function(){this.dataset.scrolled='yes'};v.localStorage.setItem('bringness-pos-token','fixture');
 const features={pos_base:true,personnel:true,table_management:true,kitchen:true};
 v.fetch=async url=>({ok:true,status:200,json:async()=>String(url).includes('/bootstrap')?{user:{name:'Owner'},restaurants:[{id:'r1',name:'Shop',mode:'restaurant'}],categories:[],products:[],orders:[]}:String(url).includes('/billing/status')?{features}:String(url).endsWith('/personnel/access')?{configured:true,canManage:true}:{}});
 v.eval(read('apps/web/public/pos/app.js'));v.eval(read('apps/web/public/pos/personnel.js'));
 const wait=async condition=>{for(let i=0;i<100;i++){if(condition())return;await new Promise(r=>setTimeout(r,10))}throw Error('Navigation fixture timeout')};
 try{
  await wait(()=>v.document.getElementById('who').textContent==='Owner');await new Promise(r=>setTimeout(r,0));assert.equal(v.document.body.dataset.posView,'kasse');assert.equal(v.document.querySelector('.personnel-overlay'),null);
  v.document.querySelector('[data-view=artikel]').click();assert.equal(v.document.body.dataset.posView,'artikel');assert.equal(v.document.querySelector('.artikelmanage').style.display,'block');assert.equal(v.document.querySelector('.artikelmanage').dataset.scrolled,'yes');assert(!v.document.getElementById('moduleView').classList.contains('show'));
  await v.showModule('personalmanagement');assert.equal(v.document.querySelector('.personnel-overlay'),null);
  const settings=v.showModule('einstellungen');await wait(()=>v.document.querySelector('.personnel-overlay'));v.document.querySelector('.personnel-overlay [data-close]').click();await settings;assert.equal(v.document.body.dataset.posView,'personalmanagement');
  let finish;const fetch=v.fetch;v.fetch=(url,opt)=>String(url).endsWith('/billing/status')?new Promise(resolve=>finish=()=>resolve({ok:true,status:200,json:async()=>({features})})):fetch(url,opt);
  const stale=v.showModule('tische');await wait(()=>finish);await v.showModule('artikel');finish();await stale;assert.equal(v.document.body.dataset.posView,'artikel');
 }finally{v.close()}
}
console.log('POS navigation passed: Kasse startup for stale URLs/payment returns, first-click article form, PIN only for Settings navigation and stale table response cannot replace Article.');

// Stored business/category names must remain text in the authenticated register.
{
 const dom=new JSDOM(read('apps/web/public/pos/index.html'),{runScripts:'outside-only',url:'https://pos.test/pos/'}),v=dom.window;
 const restaurantName='Café & <img data-pos-injected="restaurant" src=x onerror="alert(1)">',categoryName='Food & </option><option data-pos-injected="category" value="other">Fremd</option>';
 v.eval(read('apps/web/public/pos/app.js')+'\ndata='+JSON.stringify({restaurants:[{id:'r1',name:restaurantName,mode:'restaurant'}],categories:[{id:'c1',restaurantId:'r1',name:categoryName}],products:[],orders:[]})+';render()');
 try{
  assert.equal(v.document.querySelector('[data-pos-injected]'),null);
  assert.equal(v.document.querySelector('#restaurant option').textContent,restaurantName);
  assert.equal(v.document.querySelector('#productCategory option').textContent,categoryName);
  assert.equal(v.document.querySelectorAll('#categories button')[1].textContent,categoryName);
 }finally{v.close()}
 console.log('POS stored names passed: business/category markup renders as literal text without injected elements.');
}

// Avatar regression: exercise the real register script, not a copied renderer.
{
 const dom=new JSDOM(read('apps/web/public/pos/index.html'),{runScripts:'outside-only',url:'https://pos.test/pos/'}),v=dom.window,d=v.document;
 v.console.error=()=>{};v.scrollTo=()=>{};v.Headers=Headers;v.AbortController=AbortController;
 const source=read('apps/web/public/pos/app.js'),pendingProfiles=[];let acceptAvatarSession;v.bnPosAuth={connect(handler){acceptAvatarSession=handler;}};
 const accounts={a:{id:'owner-a',name:'Anna Keller'},b:{id:'owner-b',name:'Yasemin Urban'}};
 v.localStorage.setItem('bringness-pos-token','a');
 const goodAvatar='data:image/png;base64,iVBORw0KGgo=';
 v.fetch=async(url,opt={})=>{
  const key=opt.headers?.authorization?.replace('Bearer ','');
  if(String(url).endsWith('/bootstrap'))return {ok:true,status:200,json:async()=>({user:accounts[key],restaurants:[],categories:[],products:[],orders:[]})};
  if(String(url).endsWith('/billing/status'))return {ok:true,status:200,json:async()=>({features:{pos_base:true}})};
  if(String(url).endsWith('/profile'))return new Promise(resolve=>pendingProfiles.push({key,finish:profile=>resolve({ok:true,status:200,json:async()=>profile})}));
  return {ok:true,status:200,json:async()=>({})};
 };
 const wait=async condition=>{for(let i=0;i<100;i++){if(condition())return;await new Promise(r=>setTimeout(r,5));}throw Error('Avatar fixture timeout');};
 try{
  assert.equal(d.getElementById('userAvatar').textContent,'?');
  v.eval(source);await wait(()=>pendingProfiles.length===1);
  assert.equal(d.getElementById('who').textContent,'Anna Keller');assert.equal(d.getElementById('userAvatar').textContent,'AK');
  // The old request remains in flight while a different user logs in.
  v.localStorage.setItem('bringness-pos-token','b');const newLogin=acceptAvatarSession({token:'b'});
  assert.equal(d.getElementById('userAvatar').textContent,'?');
  await newLogin;await wait(()=>pendingProfiles.length===2);
  assert.equal(d.getElementById('who').textContent,'Yasemin Urban');assert.equal(d.getElementById('userAvatar').textContent,'YU');
  pendingProfiles[0].finish({...accounts.a,avatar:goodAvatar});await new Promise(r=>setTimeout(r,0));
  assert.equal(d.querySelector('#userAvatar img'),null);assert.equal(d.getElementById('userAvatar').textContent,'YU');
  pendingProfiles[1].finish({...accounts.b,avatar:goodAvatar});await wait(()=>d.querySelector('#userAvatar img'));
  assert.equal(d.querySelector('#userAvatar img').getAttribute('src'),goodAvatar);
  // A fresh profile with no image must remove the previous image.
  const refresh=v.load();await refresh;await wait(()=>pendingProfiles.length===3);
  pendingProfiles[2].finish({...accounts.b,avatar:null});await new Promise(r=>setTimeout(r,0));
  assert.equal(d.querySelector('#userAvatar img'),null);assert.equal(d.getElementById('userAvatar').textContent,'YU');
  // Same-user name changes refresh both displayed name and initials.
  accounts.b.name='Zeynep Demir';await v.load();await wait(()=>pendingProfiles.length===4);
  assert.equal(d.getElementById('who').textContent,'Zeynep Demir');assert.equal(d.getElementById('userAvatar').textContent,'ZD');
  // Unsafe images remain text-safe initials. A broken image falls back too.
  pendingProfiles[3].finish({...accounts.b,avatar:'x" onerror="alert(1)'});await new Promise(r=>setTimeout(r,0));
  assert.equal(d.querySelector('#userAvatar img'),null);assert.equal(d.getElementById('userAvatar').textContent,'ZD');
  v.setPosUserAvatar(accounts.b,goodAvatar);d.querySelector('#userAvatar img').dispatchEvent(new v.Event('error'));
  assert.equal(d.getElementById('userAvatar').textContent,'ZD');
  for(const [name,expected]of [['  Yasemin   Urban  ','YU'],['Yasemin','Y'],['İlker Özdemir','İÖ'],['Jose\u0301 Silva','JS'],['李 雷','李雷'],['Anne Marie Meyer','AM'],['','?'],[null,'?']])assert.equal(v.posUserInitials(name),expected);
  // A pending photo must not replace a photo saved more recently.
  await v.load();await wait(()=>pendingProfiles.length===5);v.setPosUserAvatar(accounts.b,null);
  pendingProfiles[4].finish({...accounts.b,avatar:goodAvatar});await new Promise(r=>setTimeout(r,0));assert.equal(d.querySelector('#userAvatar img'),null);
  // Reading a selected file and saving it are both asynchronous. Neither may
  // use the next account's credentials or repaint the next account's header.
  const readers=[];let uploads=0,finishUpload;const normalFetch=v.fetch;
  v.FileReader=class{constructor(){readers.push(this);}readAsDataURL(){}};
  v.fetch=(url,opt)=>{if(String(url).endsWith('/profile/avatar')){uploads++;assert.equal(opt.headers.authorization,'Bearer b');return new Promise(resolve=>{finishUpload=()=>resolve({ok:true,status:200,json:async()=>({avatar:goodAvatar})});});}return normalFetch(url,opt);};
  d.getElementById('profileBtn').click();await wait(()=>pendingProfiles.length===6);
  pendingProfiles[5].finish({...accounts.b,email:'fixture@example.test'});await wait(()=>d.getElementById('avatarForm'));
  Object.defineProperty(d.getElementById('avatarFile'),'files',{value:[{size:10}]});
  d.getElementById('avatarForm').dispatchEvent(new v.Event('submit',{cancelable:true}));
  await acceptAvatarSession({token:'a'});readers[0].result=goodAvatar;await readers[0].onload();assert.equal(uploads,0);
  await acceptAvatarSession({token:'b'});
  const oldAvatarForm=d.getElementById('avatarForm');d.getElementById('profileBtn').click();await wait(()=>pendingProfiles.length===9);
  pendingProfiles[8].finish({...accounts.b,email:'fixture@example.test'});await wait(()=>d.getElementById('avatarForm')&&d.getElementById('avatarForm')!==oldAvatarForm);
  Object.defineProperty(d.getElementById('avatarFile'),'files',{value:[{size:10}]});
  d.getElementById('avatarForm').dispatchEvent(new v.Event('submit',{cancelable:true}));
  readers[1].result=goodAvatar;const saving=readers[1].onload();await wait(()=>finishUpload);
  await acceptAvatarSession({token:'a'});finishUpload();await saving;
  assert.equal(uploads,1);assert.equal(d.querySelector('#userAvatar img'),null);assert.equal(d.getElementById('userAvatar').textContent,'AK');
  // Explicit clearing on loss of session also invalidates older responses.
  await assert.rejects(acceptAvatarSession({token:null}));assert.equal(d.getElementById('userAvatar').textContent,'?');assert.equal(d.getElementById('who').textContent,'');
 }finally{v.close();}
 console.log('POS avatar passed: automatic name initials, Unicode, single names, renamed user, own photo, broken image fallback, no photo inheritance and stale account/photo response isolation.');
}

// A base register must never poll the table/kitchen-only new-order badge.
{
 const v=new JSDOM(read('apps/web/public/pos/index.html'),{url:'https://pos.test/pos/',runScripts:'outside-only'}).window;
 v.console.error=()=>{};v.Headers=Headers;v.AbortController=AbortController;
 let calls=0,finish;
 v.fetch=async url=>{
  if(String(url).includes('/orders/new-count')){calls++;return finish?new Promise(resolve=>{finish=()=>resolve({ok:true,status:200,json:async()=>({count:9})})}):{ok:true,status:200,json:async()=>({count:3})};}
  return {ok:true,status:200,json:async()=>({status:'ok',database:'ok'})};
 };
 try{
  v.eval(read('apps/web/public/pos/app.js')+"\n token='fixture';document.getElementById('restaurant').innerHTML='<option value=fixture-store>Testshop</option>';");
  const badge=v.document.getElementById('newOrderBadge'),kitchenBadge=v.document.getElementById('kitchenOrderBadge');
  for(const features of [undefined,{pos_base:true,table_management:false,kitchen:false},{pos_base:false,table_management:false,kitchen:false}]){
   v.posPackageFeatures=features;badge.hidden=false;kitchenBadge.hidden=false;
   await v.refreshNewOrderBadge();assert.equal(calls,0);assert(badge.hidden);assert(kitchenBadge.hidden);
  }
  for(const features of [{pos_base:true,table_management:true,kitchen:false},{pos_base:true,table_management:false,kitchen:true}]){
   v.posPackageFeatures=features;await v.refreshNewOrderBadge();assert(!badge.hidden);assert(!kitchenBadge.hidden);assert.equal(badge.textContent,'3');
  }
  assert.equal(calls,2);
  finish=true;const pending=v.refreshNewOrderBadge();assert.equal(typeof finish,'function');
  v.posPackageFeatures={pos_base:true,table_management:false,kitchen:false};
  await v.refreshNewOrderBadge();assert(badge.hidden);assert(kitchenBadge.hidden);
  finish();await pending;assert(badge.hidden);assert(kitchenBadge.hidden);
 }finally{v.close()}
 console.log('POS order badge passed: no unlicensed base polling, table/kitchen access and stale response after revocation.');
}

await import("./pos-workflow-ui.mjs");
