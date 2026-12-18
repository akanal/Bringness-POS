import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const source=path=>readFileSync(new URL(path,root),'utf8');
class Element{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.hidden=false;this.value='';this.isConnected=true;}
 append(...nodes){this.children.push(...nodes);if(this.tagName==='select'&&!this.value)this.value=nodes[0]?.value||'';}
 setAttribute(name,value){this[name]=value;}
 replaceChildren(...nodes){this.children=[...nodes];}
 remove(){this.isConnected=false;}
}
async function mobile({saved='b',requested='',restaurants=[{id:'a',name:'A'},{id:'b',name:'B'}],denied=false,entry='view=lieferungen'}={}){
 const nodes=Object.fromEntries(['business','install','orders','controls','login','status','enable','disable','refresh','pushStatus'].map(id=>[id,new Element(id==='business'?'select':'div')]));
 const links=['kasse','belege','einstellungen'].map(view=>Object.assign(new Element('a'),{dataset:{posView:view}}));
 const storage=new Map([['bringness-pos-token','synthetic-session'],['bringness-owner-app-business',saved]]),calls=[],listeners={},redirects=[];
 const document={hidden:false,head:new Element('head'),getElementById:id=>nodes[id],createElement:tag=>new Element(tag),querySelector:()=>null,querySelectorAll:()=>links,addEventListener:()=>{}};
 const window={addEventListener:(name,fn)=>listeners[name]=fn};
 const fetch=async path=>{calls.push(path);return {ok:!denied,status:denied?403:200,json:async()=>path.endsWith('delivery-push')?{restaurants,publicKey:null}:{orders:[]}};};
 vm.runInNewContext(source('apps/web/public/pos/lieferapp/app.js'),{document,window,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},location:{href:'https://example.test/pos/lieferapp/index.html'+'?'+entry+(requested?'&restaurantId='+requested:''),origin:'https://example.test',replace:url=>redirects.push(url)},URL,URLSearchParams,navigator:{},fetch,setInterval:()=>{},Uint8Array,atob});
 await new Promise(resolve=>setImmediate(resolve));
 return {nodes,links,storage,calls,listeners,redirects};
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
 const current=await mobile();current.storage.set('bringness-pos-token','replacement');current.listeners.storage();assert.equal(current.nodes.controls.hidden,true);assert.deepEqual(current.nodes.orders.children,[]);
});
test('settings hub exposes the three existing role entry points only after owner verification',async()=>{
 const area=new Element(),body=new Element('body'),storage=new Map([['bringness-pos-token','synthetic-session']]);body.dataset.posView='einstellungen';
 area.children=[];area.querySelector=()=>null;area.prepend=node=>{area.children.unshift(node);};
 const document={documentElement:{dataset:{}},body,getElementById:()=>null,createElement:t=>new Element(t)};
 const context={document,location:{search:''},URLSearchParams,window:{addEventListener:()=>{}},localStorage:{getItem:k=>storage.get(k)},MutationObserver:class{observe(){}},fetch:async()=>({ok:true,json:async()=>({restaurants:[]})})};
 vm.runInNewContext(source('apps/web/public/pos/settings-groups.js'),context);context.window.bnGroupPosSettings(area);await new Promise(r=>setImmediate(r));
 const group=area.children[0].children.find(n=>n.dataset.settingsSection==='apps');assert.ok(group);
 const cards=group.children[1].children;assert.deepEqual(cards.map(c=>c.children[0].textContent),['Betreiber-App','Kellner-App','Fahrer-App']);assert.deepEqual(cards.map(c=>c.children[2].href),['/pos/lieferapp/index.html','/service/','/fahrer/']);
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

test('normal and installed owner app stays on its authorized overview without bouncing through cash',async()=>{
 const normal=await mobile({entry:''});
 assert.deepEqual(normal.redirects,[]);assert.equal(normal.nodes.controls.hidden,false);
 assert.ok(normal.calls.some(p=>p.includes('delivery-app/orders')));
 const denied=await mobile({entry:'',denied:true});assert.deepEqual(denied.redirects,[]);assert.equal(denied.nodes.login.hidden,false);
 const empty=await mobile({entry:'',restaurants:[]});assert.deepEqual(empty.redirects,[]);
 assert.deepEqual((await mobile({entry:'install=1'})).redirects,[]);
 assert.deepEqual((await mobile({entry:'view=lieferungen'})).redirects,[]);
 assert.deepEqual((await mobile({entry:'',requested:'foreign',saved:'foreign'})).redirects,[]);
});
test('notification and normal app entry retain the owner app overview',()=>{
 const sw=source('apps/web/public/pos/lieferapp/sw.js');assert.equal(sw.match(/index.html\?view=lieferungen/g)?.length,2);
 const manifest=JSON.parse(source('apps/web/public/pos/lieferapp/manifest.webmanifest'));
 assert.equal(manifest.id,'/pos/lieferapp/index.html');assert.equal(manifest.start_url,'/pos/lieferapp/index.html');assert.equal(manifest.scope,'/pos/');
});
