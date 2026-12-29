const CACHE="bringness-fahrer-reliable-route-20261229-v15";
const SHELL=["/fahrer/","/fahrer/index.html","/fahrer/app.js?v=fahrer-reliable-route-20261229-v15","/fahrer/preferences.js?v=fahrer-reliable-route-20261229-v15","/fahrer/navigation.js?v=fahrer-reliable-route-20261229-v15","/fahrer/install.js?v=fahrer-reliable-route-20261229-v15","/fahrer/style.css?v=fahrer-reliable-route-20261229-v15","/fahrer/icon.svg?v=fahrer-design-20261229","/fahrer/manifest.webmanifest"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("bringness-fahrer-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==self.location.origin||!u.pathname.startsWith("/fahrer/"))return;e.respondWith(fetch(e.request).then(r=>{if(!r.ok)return r.status===404?caches.match("/fahrer/index.html"):r;const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match("/fahrer/index.html"))))});

// No customer details in notifications, even on a locked device.
self.addEventListener("push",event=>{
 let data;try{data=event.data.json();}catch{return;}
 if(!/^[a-f0-9-]{36}$/i.test(data.orderId)||!["new","ready"].includes(data.event))return;
 const title=data.test?"Bringness-Testbestellung":"Bringness-Lieferauftrag";
 const body=(data.event==="ready"?"Bestellung ist zur Abholung bereit.":"Neue Lieferung verfügbar – Fahrer-App öffnen.")+(data.test?" Test – keine Abbuchung.":"");
 event.waitUntil(self.registration.showNotification(title,{body,tag:"driver-order-"+data.orderId+"-"+data.event,icon:"/fahrer/icon.svg",vibrate:[200,150,200]}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(async clients=>{
  const client=clients.find(c=>new URL(c.url).pathname.startsWith("/fahrer/"));
  if(client){await client.focus();client.postMessage({type:'bringness-driver-orders'});return;}
  return self.clients.openWindow("/fahrer/#touren");
 }));
});
