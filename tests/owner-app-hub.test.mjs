import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const source=path=>readFileSync(new URL(path,root),'utf8');
class Element{
 constructor(tag='div'){this.tagName=tag;this.disabled=false;this.children=[];this.dataset={};this.style={};this.hidden=false;this.value='';this.isConnected=true;}
 append(...nodes){this.children.push(...nodes);if(this.tagName==='select'&&!this.value)this.value=nodes[0]?.value||'';}
 replaceChildren(...nodes){this.children=[...nodes];}
 remove(){this.isConnected=false;}
 reset(){}
 showModal(){this.open=true;this.shown=(this.shown||0)+1;}
 close(){this.open=false;}
 setAttribute(k,v){this[k]=v;}
}
async function mobile({saved='b',requested='',restaurants=[{id:'a',name:'A'},{id:'b',name:'B'}],denied=false,entry='view=lieferungen',hasSession=true,loginRole='owner',loginDenied=false,earlyInstall=false,standalone=false,worker=false,apple=false}={}){
 const nodes=Object.fromEntries(['business','install','orders','controls','login','status','enable','disable','refresh','pushStatus','ownerLogin','ownerLoginSubmit','ownerEmail','ownerPassword','ownerPasswordToggle','retryEntry','installPanel','installStatus','installHelp','installDialog','installSteps','installDialogClose'].map(id=>[id,new Element(id==='business'?'select':'div')]));
 const links=['kasse','belege','einstellungen'].map(view=>Object.assign(new Element('a'),{dataset:{posView:view}}));
 const sessionStorage=new Map(),storage=new Map([['bringness-owner-app-business',saved]]),calls=[],listeners={},redirects=[];if(hasSession)storage.set('bringness-pos-token','synthetic-session');
 const document={hidden:false,head:new Element('head'),getElementById:id=>nodes[id],createElement:tag=>new Element(tag),querySelector:()=>null,querySelectorAll:()=>links,addEventListener:()=>{}};
 const window={addEventListener:(name,fn)=>listeners[name]=fn,matchMedia:()=>({matches:standalone})};
 const registrations=[],prompts=[];const navigator={userAgent:apple?'iPhone':'Chrome',...(worker?{serviceWorker:{register:async(...args)=>{registrations.push(args);return {active:true};}}}:{})};
 const fetch=async(path,opt)=>{calls.push(path);if(path==='/api/v1/auth/login')return {ok:true,json:async()=>({token:'new-owner-session',user:{role:loginRole}})};if(path==='/api/v1/personnel/owner-app-unlock')return {ok:true,json:async()=>({unlockToken:'a'.repeat(64),expiresAt:new Date(Date.now()+3600000).toISOString()})};const blocked=denied||loginDenied&&opt?.headers?.authorization==='Bearer new-owner-session';return {ok:!blocked,status:blocked?403:200,json:async()=>path.endsWith('delivery-push')?{restaurants,publicKey:null}:{orders:[]}};};
 vm.runInNewContext(source('apps/web/public/pos/lieferapp/app.js'),{document,window,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},sessionStorage:{getItem:k=>sessionStorage.get(k),setItem:(k,v)=>sessionStorage.set(k,v),removeItem:k=>sessionStorage.delete(k)},location:{href:'https://example.test/pos/lieferapp/index.html'+'?'+entry+(requested?'&restaurantId='+requested:''),origin:'https://example.test',replace:url=>redirects.push(url),reload:()=>redirects.push('reload')},URL,URLSearchParams,navigator,fetch,setInterval:()=>{},Uint8Array,atob});
 if(earlyInstall)listeners.beforeinstallprompt({preventDefault(){},prompt:async()=>prompts.push('prompt'),userChoice:Promise.resolve({outcome:'accepted'})});
 await new Promise(resolve=>setImmediate(resolve));
 return {nodes,links,storage,sessionStorage,calls,listeners,redirects,registrations,prompts};
}
test('mobile owner entry restores an authorized business and binds cash navigation',async()=>{
 const {nodes,links,calls,storage}=await mobile();
 assert.equal(nodes.business.value,'b');assert.ok(calls.some(p=>p.endsWith('restaurantId=b')));
 assert.equal(links[1].href,'/pos/?view=belege&restaurantId=b&ownerApp=1');
 nodes.business.value='a';nodes.business.onchange();await new Promise(r=>setImmediate(r));
 assert.equal(storage.get('bringness-owner-app-business'),'a');assert.ok(links.every(l=>new URL(l.href,'https://example.test').searchParams.get('restaurantId')==='a'));
 assert.ok([...storage.keys()].every(k=>!k.includes('synthetic-session')));
});
test('explicit authorized business wins; foreign or stale preferences do not',async()=>{
 assert.equal((await mobile({requested:'a'})).nodes.business.value,'a');
 assert.equal((await mobile({saved:'foreign',requested:'foreign'})).nodes.business.value,'a');
});
test('owner denial and local session replacement hide the operational controls',async()=>{
 const denied=await mobile({denied:true});assert.equal(denied.nodes.controls.hidden,true);assert.equal(denied.nodes.login.hidden,false);
 const current=await mobile();current.storage.set('bringness-pos-token','replacement');current.listeners.storage();assert.equal(current.nodes.controls.hidden,true);assert.deepEqual(current.nodes.orders.children,[]);assert.equal(current.nodes.installPanel.hidden,true);
});
test('fresh standalone session authenticates in place and verifies owner access before storing',async()=>{
 const m=await mobile({hasSession:false,entry:''});assert.equal(m.nodes.ownerLogin.hidden,false);assert.deepEqual(m.redirects,[]);
 m.nodes.ownerEmail.value='owner@example.test';m.nodes.ownerPassword.value='synthetic';
 await m.nodes.ownerLogin.onsubmit({preventDefault(){}});
 assert.equal(m.storage.get('bringness-pos-token'),'new-owner-session');assert.deepEqual(m.redirects,['reload']);
 assert.equal(m.nodes.ownerPassword.value,'');assert.ok(m.calls.includes('/api/v1/pos/delivery-push'));
 for(const denied of [{loginRole:'waiter'},{loginDenied:true}]){
  const n=await mobile({hasSession:false,...denied});await n.nodes.ownerLogin.onsubmit({preventDefault(){}});
  assert.equal(n.storage.has('bringness-pos-token'),false);assert.deepEqual(n.redirects,[]);
 }
});
test('settings hub exposes the three existing role entry points only after owner verification',async()=>{
 const area=new Element(),body=new Element('body'),storage=new Map([['bringness-pos-token','synthetic-session']]);body.dataset.posView='einstellungen';
 area.children=[];area.querySelector=()=>null;area.prepend=node=>{area.children.unshift(node);};
 const restaurant=new Element('select');restaurant.value='a';
 const document={documentElement:{dataset:{}},body,getElementById:id=>id==='restaurant'?restaurant:null,createElement:t=>new Element(t)};
 const calls=[],shared=[];
 const context={document,location:{search:''},URL,URLSearchParams,window:{addEventListener:()=>{},ensurePersonnelAccess:async()=>true,open:url=>shared.push(url)},navigator:{clipboard:{writeText:async value=>shared.push(value)}},localStorage:{getItem:k=>storage.get(k)},MutationObserver:class{observe(){}},fetch:async(path,options)=>{calls.push({path,options});return {ok:true,json:async()=>path.endsWith('delivery-push')?{restaurants:[{id:'a'}]}:{invitationLink:'https://bringness.de/'+(path.includes('driver')?'fahrer':'service')+'/#activate='+'a'.repeat(64),expiresAt:new Date(Date.now()+3600000).toISOString()}}}};
 vm.runInNewContext(source('apps/web/public/pos/settings-groups.js'),context);context.window.bnGroupPosSettings(area);await new Promise(r=>setImmediate(r));
 const group=area.children[0].children.find(n=>n.dataset.settingsSection==='apps');assert.ok(group);
 const cards=group.children[1].children;assert.deepEqual(cards.map(c=>c.children[0].textContent),['Betreiber-App','Kellner-App','Fahrer-App']);assert.deepEqual(cards.map(c=>c.children[2].href),['/pos/lieferapp/index.html','/service/','/fahrer/']);
 assert.equal(cards[0].children[4].textContent,'Betreiber-App installieren');assert.equal(cards[0].children[4].href,'/pos/lieferapp/index.html?install=1');assert.equal(cards[0].children[5].href,'/pos/lieferapp/index.html?view=lieferungen');
 for(const [card,path] of [[cards[1],'/api/v1/waiters'],[cards[2],'/api/v1/driver/invite']]){
  const form=card.children[4];assert.equal(form.tagName,'form');const [email,channel,submit]=form.children.slice(-3);
  assert.equal(submit.textContent,'App versenden');email.value='test@example.test';channel.value='email';
  await form.onsubmit({preventDefault(){}});assert.equal(calls.at(-1).path,path);assert.equal(JSON.parse(calls.at(-1).options.body).restaurantId,'a');assert.equal(JSON.parse(calls.at(-1).options.body).delivery,'email');
  channel.value='install';channel.onchange();await form.onsubmit({preventDefault(){}});assert.equal(JSON.parse(calls.at(-1).options.body).delivery,'install');
  channel.value='share';channel.onchange();await form.onsubmit({preventDefault(){}});assert.equal(JSON.parse(calls.at(-1).options.body).delivery,'share');
  const result=card.children[7];assert.equal(result.hidden,false);assert.match(result.children[0].value,/#activate=/);
  await result.children[1].onclick();assert.equal(shared.at(-1),result.children[0].value);
  restaurant.value='foreign';const count=calls.length;await form.onsubmit({preventDefault(){}});assert.equal(calls.length,count);assert.equal(result.hidden,true);restaurant.value='a';
 }
 storage.set('bringness-pos-token','changed');const event={preventDefault(){this.prevented=true;}};cards[1].children[2].onclick(event);assert.equal(event.prevented,true);assert.equal(group.isConnected,false);
});
test('POS entry honors only known views and retains the existing licence gate',async()=>{
 const src=source('apps/web/public/pos/app.js');
 const fn=src.slice(src.indexOf('async function load(preferredRestaurantId)'),src.indexOf('\nfunction render(preferredRestaurantId)'));
 async function entry(view,licensed=true,ownerApp=true){
  const views=[],businesses=[],nodes=new Map();const get=id=>{if(!nodes.has(id))nodes.set(id,{style:{},classList:{add(){},remove(){}}});return nodes.get(id);};
  const context={token:'session',posLoadGeneration:0,posIdentitySession:null,posAvatarRevision:0,initialViewSelected:false,data:null,window:{bnPosAiPrices:{refresh(){}}},document:{body:{classList:{add(){},remove(){}}}},$:get,setPosUserAvatar(){},api:async path=>path==='/bootstrap'?{user:{id:'u',name:'Owner'},restaurants:[]}:path==='/profile'?{id:'u'}:{features:{pos_base:licensed}},render:id=>businesses.push(id),showModule:async v=>views.push(v),location:{href:'https://example.test/pos/?view='+view+'&restaurantId=b'+(ownerApp?'&ownerApp=1':'')},URL,history:{replaceState(){}},console};
  vm.runInNewContext(fn+';globalThis.run=load;',context);assert.equal(await context.run(),true);return {views,businesses};
 }
 assert.deepEqual((await entry('belege')).views,['belege']);assert.deepEqual((await entry('belege')).businesses,['b']);
 assert.deepEqual((await entry('einstellungen',true,false)).views,['kasse']);
 assert.deepEqual((await entry('arbitrary')).views,['kasse']);assert.deepEqual((await entry('belege',false)).views,['lizenz']);
});

test('normal and installed owner app starts in cash only after owner authorization',async()=>{
 const normal=await mobile({entry:''});
 assert.deepEqual(normal.redirects,['/pos/?view=kasse&restaurantId=b&ownerApp=1']);
 assert.ok(!normal.calls.some(p=>p.includes('delivery-app/orders')));
 const denied=await mobile({entry:'',denied:true});assert.deepEqual(denied.redirects,[]);assert.equal(denied.nodes.login.hidden,false);
 const empty=await mobile({entry:'',restaurants:[]});assert.deepEqual(empty.redirects,[]);
 assert.deepEqual((await mobile({entry:'install=1'})).redirects,[]);
 assert.deepEqual((await mobile({entry:'view=lieferungen'})).redirects,[]);
 assert.deepEqual((await mobile({entry:'',requested:'foreign',saved:'foreign'})).redirects,['/pos/?view=kasse&restaurantId=a&ownerApp=1']);
});
test('notification opens delivery overview while normal app launch opens cash',()=>{
 const sw=source('apps/web/public/pos/lieferapp/sw.js');assert.equal(sw.match(/index.html\?view=lieferungen/g)?.length,2);
 const manifest=JSON.parse(source('apps/web/public/pos/lieferapp/manifest.webmanifest'));
 assert.equal(manifest.id,'/pos/lieferapp/index.html');assert.equal(manifest.start_url,'/pos/lieferapp/index.html');assert.equal(manifest.scope,'/pos/');
});

test('owner can invoke real browser installation even if prompt arrived before authentication',async()=>{
 const m=await mobile({entry:'install=1',earlyInstall:true,worker:true});
 assert.equal(m.nodes.installPanel.hidden,false);assert.equal(m.nodes.install.hidden,false);
 assert.equal(m.registrations[0][0],'/pos/owner-app-sw.js');assert.equal(m.registrations[0][1].scope,'/pos/');
 assert.equal(m.registrations[1][0],'./sw.js');
 await m.nodes.install.onclick();assert.deepEqual(m.prompts,['prompt']);assert.equal(m.nodes.install.hidden,true);
});
test('manual installation guidance remains accessible with no browser install prompt',async()=>{
 for(const apple of [false,true]){
  const m=await mobile({entry:'install=1',apple});
  assert.equal(m.nodes.install.hidden,false);await m.nodes.install.onclick();
  assert.equal(m.nodes.installHelp.hidden,false);assert.match(m.nodes.installHelp.textContent,apple?/Safari.*Home-Bildschirm/:/Chrome oder Edge.*installieren/);
 }
 const standalone=await mobile({entry:'install=1',standalone:true});assert.equal(standalone.nodes.install.hidden,true);assert.match(standalone.nodes.installStatus.textContent,/App-Fenster/);
});
test('non-owner cannot invoke installer even if browser exposes an installation prompt',async()=>{
 const m=await mobile({entry:'install=1',denied:true,earlyInstall:true,worker:true});
 assert.equal(m.nodes.installPanel.hidden,true);assert.equal(m.nodes.install.hidden,true);
 await m.nodes.install.onclick();assert.deepEqual(m.prompts,[]);assert.deepEqual(m.registrations,[]);
});
test('POS-wide and legacy push workers are network-only for same-origin navigations',async()=>{
 for(const path of ['apps/web/public/pos/owner-app-sw.js','apps/web/public/pos/lieferapp/sw.js']){
  const listeners={},network=[],self={location:{origin:'https://example.test'},addEventListener:(name,fn)=>listeners[name]=fn};
  vm.runInNewContext(source(path),{self,URL,fetch:req=>{network.push(req);return Promise.resolve('response');}});
  const request={mode:'navigate',url:'https://example.test/pos/'};
  let result;listeners.fetch({request,respondWith:p=>result=p});assert.equal(await result,'response');
  listeners.fetch({request:{mode:'cors',url:'https://example.test/api/v1/bootstrap'},respondWith:()=>assert.fail('API intercepted')});
  listeners.fetch({request:{mode:'navigate',url:'https://other.test/'},respondWith:()=>assert.fail('cross-origin intercepted')});
  assert.deepEqual(network,[request]);assert.doesNotMatch(source(path),/caches\./);
 }
});

test('installed owner login obtains a session-bound administration grant and masks the password',async()=>{
 const m=await mobile({hasSession:false,standalone:true,entry:''});m.nodes.ownerEmail.value='owner@example.test';m.nodes.ownerPassword.type='password';m.nodes.ownerPassword.value='synthetic';
 m.nodes.ownerPasswordToggle.onclick();assert.equal(m.nodes.ownerPassword.type,'text');await m.nodes.ownerLogin.onsubmit({preventDefault(){}});
 assert.equal(m.nodes.ownerPassword.type,'password');assert.equal(m.nodes.ownerPassword.value,'');assert.ok(m.calls.includes('/api/v1/personnel/owner-app-unlock'));assert.ok(m.sessionStorage.get('bringness-owner-app-admin'));assert.equal(m.storage.has('bringness-owner-app-admin'),false);
 const web=await mobile({hasSession:false,standalone:false,entry:''});await web.nodes.ownerLogin.onsubmit({preventDefault(){}});assert.ok(!web.calls.includes('/api/v1/personnel/owner-app-unlock'));
 const staff=await mobile({hasSession:false,standalone:true,loginRole:'waiter',entry:''});await staff.nodes.ownerLogin.onsubmit({preventDefault(){}});assert.ok(!staff.calls.includes('/api/v1/personnel/owner-app-unlock'));
});

test('iPhone installation opens a fresh visible dialog on every tap and closes on session loss',async()=>{
 const m=await mobile({entry:'install=1',apple:true});
 for(let tap=1;tap<=2;tap++){
  await m.nodes.install.onclick();assert.equal(m.nodes.installDialog.open,true);assert.equal(m.nodes.installDialog.shown,tap);
  assert.match(m.nodes.installSteps.children.map(n=>n.textContent).join(' '),/Safari.*Teilen.*Home-Bildschirm.*Hinzufügen/);
  m.nodes.installDialogClose.onclick();assert.equal(m.nodes.installDialog.open,false);
 }
 await m.nodes.install.onclick();m.storage.set('bringness-pos-token','replacement');m.listeners.storage();assert.equal(m.nodes.installDialog.open,false);
});
test('Android prompt remains native and denied owners cannot open installation guidance',async()=>{
 const android=await mobile({entry:'install=1',earlyInstall:true});await android.nodes.install.onclick();assert.deepEqual(android.prompts,['prompt']);assert.notEqual(android.nodes.installDialog.open,true);
 const denied=await mobile({entry:'install=1',apple:true,denied:true});await denied.nodes.install.onclick();assert.notEqual(denied.nodes.installDialog.open,true);
});
