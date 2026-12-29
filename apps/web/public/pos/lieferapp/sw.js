self.addEventListener('push',event=>{
 let orderId='',test=false;
 try{const data=event.data.json();orderId=data.orderId||'';test=data.title==='Neue Bringness-Testbestellung';}catch{}
 if(!/^[a-f0-9-]{36}$/i.test(orderId))return;
 event.waitUntil(self.registration.showNotification(test?'Neue Bringness-Testbestellung':'Neue Bringness-Bestellung',{body:test?'Testbestellung bezahlt – keine Abbuchung.':'Eine bezahlte Liefer- oder Abholbestellung ist eingegangen.',tag:'delivery-'+orderId,icon:'/service/bringness-icon-192.png',data:{url:'/pos/lieferapp/index.html?view=lieferungen'}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const url=new URL('/pos/lieferapp/index.html?view=lieferungen',self.location.origin).href;
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const tab of tabs)if(tab.url===url&&'focus' in tab){await tab.focus();return;}
  await self.clients.openWindow(url);
 })());
});

// Never cache financial, customer or session data. Keep existing push scope.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 if(event.request.mode==='navigate'&&new URL(event.request.url).origin===self.location.origin)event.respondWith(fetch(event.request));
});
