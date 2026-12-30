const CACHE="bringness-fahrer-start-push-20261230-v18";
const SHELL=["/assets/bringness-logo.png","/fahrer/","/fahrer/index.html","/fahrer/app.js?v=fahrer-start-push-20261230-v18","/fahrer/preferences.js?v=fahrer-start-push-20261230-v18","/fahrer/navigation.js?v=fahrer-start-push-20261230-v18","/fahrer/install.js?v=fahrer-start-push-20261230-v18","/fahrer/style.css?v=fahrer-start-push-20261230-v18","/fahrer/icon.svg?v=fahrer-design-20261229","/fahrer/manifest.webmanifest"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("bringness-fahrer-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==self.location.origin||!u.pathname.startsWith("/fahrer/"))return;e.respondWith(fetch(e.request).then(r=>{if(!r.ok)return r.status===404?caches.match("/fahrer/index.html"):r;const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match("/fahrer/index.html"))))});

// The installed app already supplies the system app icon. No additional content
// icon: Android/Samsung must not render a second Bringness B on the right.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
self.addEventListener("push",event=>{
 let data;try{data=event.data.json();}catch{return;}
 if(data.event==="test"&&uuid.test(data.testId||'')){
  event.waitUntil((async()=>{
   await self.registration.showNotification("Bringness – Testsignal",{body:"Sperrbildschirm-Test. Die Fahrer-App hat eine Nachricht empfangen.",tag:"driver-push-test",vibrate:[200,150,200]});
   // The receipt is written only after showNotification resolves; it proves the
   // background service worker displayed the notification, not that sound played.
   try{await fetch("/api/v1/driver/push-test-receipt",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({id:data.testId})});}catch{}
  })());return;
 }
 if(!uuid.test(data.orderId||'')||!["new","ready"].includes(data.event))return;
 const title=data.test?"Bringness-Testbestellung":"Bringness-Lieferauftrag";
 const body=(data.event==="ready"?"Bestellung ist zur Abholung bereit.":"Neue Lieferung verfügbar – Fahrer-App öffnen.")+(data.test?" Test – keine Abbuchung.":"");
 event.waitUntil(self.registration.showNotification(title,{body,tag:"driver-order-"+data.orderId+"-"+data.event,vibrate:[200,150,200]}));
});
// Browser-managed subscription renewal can be registered while the app is not open.
// A resumed app also rechecks the subscription after reconnecting.
self.addEventListener("pushsubscriptionchange",event=>{
 if(!event.newSubscription)return;
 event.waitUntil(fetch("/api/v1/driver/push-subscribe",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({subscription:event.newSubscription.toJSON()})}).catch(()=>{}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(async clients=>{
  const client=clients.find(c=>new URL(c.url).pathname.startsWith("/fahrer/")),test=event.notification.tag==='driver-push-test';
  if(client){await client.focus();client.postMessage({type:test?'bringness-driver-push-test':'bringness-driver-orders'});return;}
  return self.clients.openWindow(test?"/fahrer/#signale":"/fahrer/#touren");
 }));
});
