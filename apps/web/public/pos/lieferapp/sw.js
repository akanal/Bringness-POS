self.addEventListener('push',event=>{
 let orderId='';
 try{orderId=event.data.json().orderId||'';}catch{}
 if(!/^[a-f0-9-]{36}$/i.test(orderId))return;
 event.waitUntil(self.registration.showNotification('Neue Bringness-Bestellung',{body:'Eine bezahlte Liefer- oder Abholbestellung ist eingegangen.',tag:'delivery-'+orderId,icon:'/service/bringness-icon-192.png',data:{url:'/pos/lieferapp/index.html?view=lieferungen'}}));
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
