import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','apps/web/public/fahrer');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
test('Fahrer-PWA installierbar und Cache-Version aktualisiert',()=>{const m=JSON.parse(read('manifest.webmanifest'));assert.equal(m.id,'/fahrer/');assert.equal(m.scope,'/fahrer/');assert.equal(m.display,'standalone');assert.ok(m.icons.some(i=>i.type==='image/png'&&i.sizes==='192x192'));assert.ok(m.icons.some(i=>i.type==='image/png'&&i.sizes==='512x512'));assert.match(read('sw.js'),/fetch/);assert.match(read('index.html'),/installApp/);const js=read('install.js');assert.match(js,/beforeinstallprompt/);assert.match(js,/serviceWorker/);assert.match(js,/activate\|login/);assert.match(read('sw.js'),/bringness-fahrer-start-push-20261230-v18/);assert.match(read('sw.js'),/app\.js\?v=fahrer-start-push-20261230-v18/);assert.match(read('sw.js'),/preferences\.js\?v=fahrer-start-push-20261230-v18/);assert.match(read('sw.js'),/navigation\.js\?v=fahrer-start-push-20261230-v18/);assert.match(read('index.html'),/Glocke &amp; Signale/);assert.match(read('index.html'),/Neue Aufträge ansehen/);assert.match(read('index.html'),/Tourenplan/);assert.match(read('index.html'),/Fingerabdruck\/Gesicht/);assert.doesNotMatch(read('index.html'),/<section[^>]*>[\s\S]*?Auftragssignale/)});

test('Fahrerprofil trennt Signale von Profil und bindet eigenen Dienstplan ein',()=>{
 const html=read('index.html'),app=read('app.js'),http=fs.readFileSync(path.join(dir,'../../../../server/driver-http.js'),'utf8');
 const profile=html.slice(html.indexOf('id="profileView"'),html.indexOf('id="signalView"'));
 const signals=html.slice(html.indexOf('id="signalView"'),html.indexOf('id="locationView"'));
 for(const id of ['pushStatus','profileNotificationTest','driverTone','driverTourTone','driverVolume','previewDriverTone','previewSpeech']){assert(!profile.includes('id="'+id+'"'));assert(signals.includes('id="'+id+'"'));}
 for(const id of ['profileEmail','profileBusiness','profileResetPassword','profileRefresh','profileLogout','driverSchedule','profileInstallApp','setupPasskey'])assert(profile.includes('id="'+id+'"'));
 assert.match(profile,/Meine Dienstzeiten/);assert.match(profile,/Geplante Dienste/);assert.match(profile,/keine Meldung an deinen Betrieb/);
 assert.match(html,/id="appSettingsTitle"/);
 assert.match(html,/id="scheduleTitle"/); assert.doesNotMatch(html,/profile-avatar/); assert.doesNotMatch(html,/food-logo/); assert.match(html,/brand-wordmark[^>]*\/assets\/bringness-logo\.png/); assert.match(html,/profile-dropdown/); assert.match(html,/id="profileConnectionStatus"/); assert.match(html,/id="driverHealthStatus"/); assert.match(html,/Krankschreibung/); assert.match(html,/Urlaub/);
 assert.doesNotMatch(html,/Meine Signale|Auftragssignale/);
 assert.match(app,/signalView/);
 assert.match(app,/newOrdersLink/);
 assert.match(app,/speakText/);
 assert.match(app,/unlockSignalAudio/);
 assert.match(app,/loadSchedules/);
 assert.match(http,/action==='schedules'/);
 assert.match(http,/driverSchedules/);
});

test('Touren nach nächster Entfernung mit manuellem Vorrang und echter Kartenprojektion',async()=>{
 const vm=await import('node:vm');const sandbox={window:{}};vm.runInNewContext(read('navigation.js'),sandbox);
 const nav=sandbox.window.BringnessDriverNavigation;
 const origin={latitude:52.5,longitude:13.4},near={id:'near',state:'accepted',destinationPoint:{latitude:52.501,longitude:13.4}},far={id:'far',state:'accepted',destinationPoint:{latitude:52.55,longitude:13.4}},offer={id:'offer',state:'available'};
 assert.equal(nav.sortTours([far,offer,near],origin).map(o=>o.id).join(','),'near,far,offer');
 assert.equal(nav.sortTours([far,offer,near],origin,['far','near']).map(o=>o.id).join(','),'far,near,offer');
 const fit=nav.fitRoute([origin,near.destinationPoint,far.destinationPoint],320,340);
 for(const point of [origin,near.destinationPoint,far.destinationPoint]){const p=nav.project(point,fit.zoom);assert(p.x-fit.x>=0&&p.x-fit.x<=320);assert(p.y-fit.y>=0&&p.y-fit.y<=340);}
 assert.match(read('app.js'),/route-line/);
});

test('Fahrer-Design hält Glocke, fünf feste Navigationstabs und kompakte Rückmeldungen beim Update',()=>{
 const css=read('style.css'),html=read('index.html'),sw=read('sw.js'),install=read('install.js');
 assert.match(css,/\.bottom-bar\{[^}]*position:fixed/);
 assert.match(css,/\.bottom-bar\{[^}]*grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(css,/\.bell\{[^}]*margin-left:auto/);
 assert.match(css,/\.bell \.badge\{[^}]*min-width:18px/);
 assert.match(css,/\.delivery-feedback select\{/);
 assert.match(css,/\.route-line\{[^}]*stroke:/);
 const nav=html.match(/<nav class="bottom-bar"[\s\S]*?<\/nav>/)?.[0];
 assert.equal((nav.match(/data-view=/g)||[]).length,5);
 const version=html.match(/\/fahrer\/style\.css\?v=([^"]+)/)?.[1];
 assert.ok(version);
 assert.ok(sw.includes('/fahrer/style.css?v='+version));
 assert.ok(install.includes('/fahrer/sw.js?v='+version));
});

test('Tourenplan hat Original-Logo, Karte und keine Werbegrafik oder große Pfeilanzeige',()=>{const html=read('index.html'),app=read('app.js');assert.doesNotMatch(html,/<section class="hero"/);assert.doesNotMatch(html,/id="navigationArrow"/);assert.match(html,/id="navigationStops"/);assert.match(app,/route-marker-label/);assert.match(app,/Kunde nicht angetroffen/);assert.match(app,/request\('tour'/);});

test('Startseite zeigt echte Aufträge, erste Push-Freigabe und unveränderte Touren-Ansichten',()=>{
 const html=read('index.html'),app=read('app.js'),css=read('style.css');
 for(const id of ['driverPushSetup','homePushEnable','homeGreeting','homeOnline','homeAssignedCount','homeDrivingCount','startOrders','homeCurrentOrders','pushLockTest','pushLockStatus'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(app,/Notification\.requestPermission\(\)/);assert.match(app,/request\('push-test'/);assert.match(app,/request\('push-test-status'/);assert.match(app,/request\('home'/);assert.match(app,/renderHome\(orders\)/);
 assert.match(css,/#dashboard\.driver-home\{/);assert.doesNotMatch(html,/Burger House Essen|4,80 €|Alex!/);
});
test('Web Push zeigt nur das Systemlogo und quittiert einen Hintergrundtest erst nach Anzeige',async()=>{
 const vm=await import('node:vm');const events={},notifications=[],receipts=[];let task,displayed=false;
 const sandbox={self:{addEventListener:(name,fn)=>events[name]=fn,registration:{showNotification:async(...args)=>{notifications.push(args);displayed=true;}},clients:{}},fetch:async(url,opt)=>{assert.equal(displayed,true);receipts.push({url,opt});return{ok:true};}};
 vm.runInNewContext(read('sw.js'),sandbox);
 const emit=data=>{task=null;events.push({data:{json:()=>data},waitUntil:p=>{task=p;}});return task;};
 const id='12345678-1234-1234-1234-123456789abc';
 await emit({orderId:id,event:'new',test:true});assert.equal(notifications.length,1);assert.equal(notifications[0][1].icon,undefined);assert.equal(notifications[0][1].badge,undefined);
 displayed=false;await emit({event:'test',testId:id});assert.equal(notifications.length,2);assert.equal(notifications[1][1].icon,undefined);assert.equal(receipts[0].url,'/api/v1/driver/push-test-receipt');assert.equal(JSON.parse(receipts[0].opt.body).id,id);
 assert.equal(emit({event:'test',testId:'invalid'}),null);
 assert.ok(events.pushsubscriptionchange);
});
