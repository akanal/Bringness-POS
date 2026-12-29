const VERSION="fahrer-ansichten-20261229-v8";
const CACHE="bringness-fahrer-"+VERSION;
const SHELL=["/fahrer/","/fahrer/index.html","/fahrer/app.js?v="+VERSION,"/fahrer/install.js?v=fahrer-passwort-20261228","/fahrer/style.css?v="+VERSION,"/fahrer/icon.svg?v=fahrer-design-20261229","/fahrer/manifest.webmanifest"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("bringness-fahrer-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method!=="GET"||u.origin!==self.location.origin||!u.pathname.startsWith("/fahrer/"))return;e.respondWith(fetch(e.request).then(r=>{const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match("/fahrer/index.html"))))});
