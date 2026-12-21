import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import {Readable} from 'node:stream';
import {PGlite} from '@electric-sql/pglite';
import {JSDOM} from 'jsdom';
import webpush from 'web-push';
import {createQrGuestPush,migrateQrGuestPush} from '../qr-guest-push.js';
const db=new PGlite();await db.waitReady;const id=()=>crypto.randomUUID(),rid=id(),table=id(),order1=id(),order2=id(),key1=id(),key2=id();
await db.exec(`CREATE TABLE pos_displays(restaurant_id uuid,mode text); CREATE TABLE restaurants(id uuid PRIMARY KEY,name text);CREATE TABLE dining_tables(id uuid PRIMARY KEY,qr_token text);CREATE TABLE orders(id uuid PRIMARY KEY,restaurant_id uuid,table_id uuid,guest_request_id uuid,source text,qr_service_mode text,status text,qr_ready_at timestamptz,created_at timestamptz DEFAULT now());`);
await db.query("INSERT INTO restaurants VALUES($1,'Testbetrieb')",[rid]);await db.query('INSERT INTO dining_tables VALUES($1,$2)',[table,'a'.repeat(48)]);await db.query("INSERT INTO orders(id,restaurant_id,table_id,guest_request_id,source,qr_service_mode,status) VALUES($1,$3,$4,$5,'qr','pickup','paid'),($2,$3,$4,$6,'qr','pickup','open')",[order1,order2,rid,table,key1,key2]);
const pool={query:async(sql,args)=>{const r=await db.query(sql,args);return {...r,rowCount:r.affectedRows||r.rows.length}}};await migrateQrGuestPush(pool);
const keys=webpush.generateVAPIDKeys(),env={VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey};const sent=[];const worker=createQrGuestPush(pool,{env,sender:async(sub,payload)=>sent.push({sub,payload:JSON.parse(payload)})});
const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/example',keys:{p256dh:Buffer.alloc(65,1).toString('base64url'),auth:Buffer.alloc(16,2).toString('base64url')}};
async function request(url,options={}){const req=Readable.from(options.body?[options.body]:[]);req.url=url;req.method=options.method||'GET';let status,headers,value;const res={writeHead(s,h){status=s;headers=h},end(text){value=JSON.parse(text)}};assert(await worker.handle(req,res));return {ok:status<400,status,headers,json:async()=>value}}
async function post(orderId,requestId,extra){return request('/api/v1/guest/collection-push',{method:'POST',body:JSON.stringify({orderId,requestId,subscription,...extra})})}
assert.equal((await post(order1,key2,{consent:true})).status,404);assert.equal((await post(order1,key1,{consent:false})).status,400);
assert.equal((await post(order1,key1,{consent:true,subscription:{...subscription,endpoint:'https://127.0.0.1/private'}})).status,400);
assert.equal((await post(order1,key1,{consent:true})).status,200);assert.equal((await worker.tick()),0);await db.query('UPDATE orders SET qr_ready_at=now() WHERE id=$1',[order1]);await Promise.all([worker.tick(),worker.tick()]);assert.equal(sent.length,1);assert.match(sent[0].payload.body,/am Tresen abholen/);assert.match(sent[0].payload.url,new RegExp(key1));
const restarted=createQrGuestPush(pool,{env,sender:async()=>{throw Error('Already sent must not resend')}});assert.equal(await restarted.tick(),0);
await post(order2,key2,{consent:true});await db.query('UPDATE orders SET qr_ready_at=now() WHERE id=$1',[order2]);let attempts=0;const retry=createQrGuestPush(pool,{env,sender:async()=>{if(++attempts===1)throw Error('temporary')}});await retry.tick();await retry.tick();assert.equal(attempts,2);assert.equal((await db.query('SELECT state FROM qr_guest_push WHERE order_id=$1',[order2])).rows[0].state,'sent');
await post(order1,key1,{action:'disable'});assert.equal((await db.query('SELECT count(*)::int n FROM qr_guest_push')).rows[0].n,1);await db.query("UPDATE orders SET created_at=now()-interval '25 hours' WHERE id=$1",[order2]);await worker.tick();assert.equal((await db.query('SELECT count(*)::int n FROM qr_guest_push')).rows[0].n,0);
// Permission is requested only by the customer's explicit click, never on page load.
const clientSource=fs.readFileSync(new URL('../../apps/web/public/tisch/push.js',import.meta.url),'utf8');
function page(iphone=false,fetcher=request){const w=new JSDOM('<head></head><main><div><p id="status"></p></div></main>',{url:'https://example/tisch/?collection='+'a'.repeat(48)+'&orderId='+order1+'&requestId='+key1,runScripts:'outside-only',pretendToBeVisual:true}).window;let permissions=0;w.fetch=fetcher;w.PushManager=class{};w.Notification={permission:'default',requestPermission:async()=>{permissions++;w.Notification.permission='granted';return 'granted'}};const reg={pushManager:{getSubscription:async()=>null,subscribe:async()=>({toJSON:()=>subscription})}};Object.defineProperty(w.navigator,'serviceWorker',{value:{register:async()=>reg,ready:Promise.resolve(reg),getRegistration:async()=>reg}});if(iphone)Object.defineProperty(w.navigator,'userAgent',{value:'iPhone'});w.eval(clientSource);return {w,permissions:()=>permissions}}
const flush=()=>new Promise(r=>setTimeout(r,20));const android=page();await flush();assert.equal(android.permissions(),0);assert.equal(android.w.document.getElementById('guestPushInstall'),null);assert.equal(android.w.document.querySelector('[rel=manifest]'),null);await android.w.document.getElementById('guestPushEnable').onclick();assert.equal(android.permissions(),1);assert.match(android.w.document.getElementById('guestPushStatus').textContent,/aktiviert/);assert.equal((await db.query('SELECT count(*)::int n FROM qr_guest_push')).rows[0].n,1);await android.w.document.getElementById('guestPushDisable').onclick();assert.equal((await db.query('SELECT count(*)::int n FROM qr_guest_push')).rows[0].n,0);android.w.close();
for(const failure of ['network','key','status']){
  let first=true;
  const client=page(false,async(url,init)=>{
    if(first){
      first=false;
      if(failure==='network')throw Error('offline');
      if(failure==='key')return {ok:true,json:async()=>({publicKey:null})};
      return {ok:false,status:502};
    }
    return request(url,init);
  });
  await flush();
  const button=client.w.document.getElementById('guestPushEnable');
  assert.equal(button.disabled,false);
  assert.equal(client.permissions(),0);
  await button.onclick();
  assert.equal(client.permissions(),1);
  assert.equal(button.hidden,true);
  await client.w.document.getElementById('guestPushDisable').onclick();
  client.w.close();
}
const blocked=page();await flush();
blocked.w.Notification.permission='denied';
await blocked.w.document.getElementById('guestPushEnable').onclick();
assert.match(blocked.w.document.getElementById('guestPushStatus').textContent,/Browsereinstellungen/);
assert.equal(blocked.w.document.getElementById('guestPushEnable').disabled,false);
assert.match(blocked.w.document.getElementById('guestPushEnable').textContent,/erneut prüfen/);
assert.match(blocked.w.document.getElementById('guestPushStatus').textContent,/bringness.de/);
assert.equal(blocked.permissions(),0,'a browser block must not pretend to request permission');
blocked.w.Notification.permission='granted';
await blocked.w.document.getElementById('guestPushEnable').onclick();
assert.equal(blocked.w.document.getElementById('guestPushEnable').hidden,true);
assert.match(blocked.w.document.getElementById('guestPushStatus').textContent,/aktiviert/);
await blocked.w.document.getElementById('guestPushDisable').onclick();
blocked.w.close();
const iphone=page(true);await flush();await iphone.w.document.getElementById('guestPushEnable').onclick();assert.equal(iphone.permissions(),0);assert.equal(iphone.w.document.getElementById('guestPushEnable').hidden,true);assert.match(iphone.w.document.getElementById('guestPushStatus').textContent,/geöffnet lassen/);iphone.w.close();
// Service worker displays the notification while the page and LCD are asleep.
const handlers={},shown=[],opened=[];const self={addEventListener:(event,fn)=>handlers[event]=fn,skipWaiting:async()=>{},registration:{showNotification:async(title,options)=>shown.push({title,options})},clients:{claim:async()=>{},matchAll:async()=>[],openWindow:async url=>opened.push(url)}};vm.runInNewContext(fs.readFileSync(new URL('../../apps/web/public/tisch/sw.js',import.meta.url),'utf8'),{self,URL});let waiting;handlers.push({data:{json:()=>sent[0].payload},waitUntil:p=>waiting=p});await waiting;assert.equal(shown.length,1);assert.equal(shown[0].options.requireInteraction,true);handlers.notificationclick({notification:{close(){},data:shown[0].options.data},waitUntil:p=>waiting=p});await waiting;assert.equal(opened[0],sent[0].payload.url);
// A table QR can opt in only at a venue with a shared pickup screen.
await db.exec("UPDATE orders SET qr_service_mode='restaurant',qr_ready_at=NULL,created_at=now(); ALTER TABLE orders ADD COLUMN pickup_number bigint; UPDATE orders SET pickup_number=75");
assert.equal((await post(order1,key1,{consent:true})).status,404);
await db.query("INSERT INTO pos_displays VALUES($1,'pickup')",[rid]);
assert.equal((await post(order1,key2,{consent:true})).status,404);
assert.equal((await post(order1,key1,{consent:true,language:'en'})).status,200);
assert.equal(await worker.tick(),0);
await db.query('UPDATE orders SET qr_ready_at=now() WHERE id=$1',[order1]);
assert.equal(await worker.tick(),1);
assert.equal(sent.at(-1).payload.body,'075 · Please collect at the counter');
assert.equal(await worker.tick(),0);
await db.close();console.log('QR guest background push passed: explicit consent, capability isolation, safe endpoints, durable readiness dispatch, paid pickup, single-flight, restart/deduplication, retry, per-order revocation, automatic expiry, Android click-only permission, iPhone browser fallback without install prompt and sleeping-page service-worker notification.');
