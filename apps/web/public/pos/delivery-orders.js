(()=>{
 let generation=0,busy=false,badgeBusy=false,badgeContext='',seen=new Set();
 let audio,previous=null,pendingTone=false;
 function unlock(){
   const Audio=window.AudioContext||window.webkitAudioContext;
   if(!Audio)return;
   try{
     if(!audio||audio.state==='closed')audio=new Audio();
     if(audio.state==='suspended')audio.resume().then(()=>{if(pendingTone)chime();}).catch(()=>{});else if(pendingTone)chime();
   }catch{}
 }
 document.addEventListener('pointerdown',unlock,{passive:true});
 document.addEventListener('keydown',unlock);
 document.addEventListener('bringness:pos-view',()=>{if(!previous)refreshBadge()});
 function arrivals(ids,scope){
   const next=new Set(ids);
   const arrived=[...next].some(id=>previous?.scope!==scope||!previous.ids.has(id));
   previous={scope,ids:next};
   if(arrived)chime();
 }
 let lastCount=null;
 window.bnRegisterOrderCount=(count,restaurant)=>{
   if(lastCount?.restaurant===restaurant&&count>lastCount.count&&document.body.dataset.posView==='kasse')chime();
   lastCount={count,restaurant};
 };
 function chime(){
   if(document.hidden||audio?.state!=='running'){pendingTone=true;return;}pendingTone=false;
   try{
     for(const delay of [0,.38]){const tone=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime+delay;
     tone.frequency.value=880;
     gain.gain.setValueAtTime(0,now);
     gain.gain.linearRampToValueAtTime(.12,now+.012);
     gain.gain.exponentialRampToValueAtTime(.0001,now+.24);
     tone.connect(gain);gain.connect(audio.destination);
     tone.start(now);tone.stop(now+.25);}
   }catch{}
 }
 const context=()=>({session:localStorage.getItem('bringness-pos-token'),restaurantId:document.getElementById('restaurant')?.value});
 async function refreshBadge(){
  const dot=document.getElementById('deliveryNewDot');if(!dot||badgeBusy)return;
  const state=context(), scope=state.session+'|'+state.restaurantId;
  if(scope!==badgeContext){badgeContext=scope;previous=null;seen=new Set();dot.hidden=true;}
  if(!state.session||!state.restaurantId){dot.hidden=true;return;}
  badgeBusy=true;
  try{
   const response=await api('/pos/delivery-push?restaurantId='+encodeURIComponent(state.restaurantId));
   if(context().session!==state.session||context().restaurantId!==state.restaurantId){dot.hidden=true;return;}
   arrivals(response.pending,scope);
   if(document.body.dataset.posView==='lieferbestellungen')seen=new Set(response.pending);
   dot.hidden=!response.pending.some(id=>!seen.has(id));
  }catch{dot.hidden=true;}finally{badgeBusy=false;}
 }
 window.bnRenderDeliveryOrders=async host=>{
  if(!host)return;const state=context(),request=++generation;
  const current=()=>request===generation&&host.isConnected&&document.body.dataset.posView==='lieferbestellungen'&&context().session===state.session&&context().restaurantId===state.restaurantId;
  const label=window.bnRegisterText||String;
  const heading=document.getElementById('moduleView')?.querySelector('h2');if(heading)heading.textContent=label('Liefer- und Abholbestellungen');
  if(!state.restaurantId){host.textContent='Bitte unter Einstellungen → Betriebe zuerst einen Betrieb anlegen oder auswählen.';return;}
  try{
   const response=await api('/pos/delivery-orders?restaurantId='+encodeURIComponent(state.restaurantId));if(!current())return;
   host.replaceChildren();const info=document.createElement('p');info.textContent=label('Automatische Aktualisierung alle 5 Sekunden.');host.append(info);
   const reload=document.createElement('button');reload.type='button';reload.textContent=label('Aktualisieren');reload.onclick=()=>window.bnRenderDeliveryOrders(host);host.append(reload);
   const pending=response.orders.filter(o=>o.payment_status==='paid'&&(o.status==='paid'||o.status==='test_paid')&&!o.qr_ready_at&&!o.pickup_collected_at).map(o=>o.id);
   badgeContext=state.session+'|'+state.restaurantId;seen=new Set(pending);const dot=document.getElementById('deliveryNewDot');if(dot)dot.hidden=true;
   if(!response.orders.length){const empty=document.createElement('p');empty.textContent=label('Noch keine Liefer- oder Abholbestellungen eingegangen.');host.append(empty);}
   for(const order of response.orders){
    const card=document.createElement('article');card.className='modulecard';const title=document.createElement('h3');title.textContent=(order.mode==='pickup'?label('Abholung'):label('Lieferung'))+(order.number?' '+order.number:'')+' · '+new Date(order.created_at).toLocaleString(window.BringnessLanguage||'de-DE');
    const status=document.createElement('p');status.textContent=order.payment_mode==='test'?(order.payment_status==='paid'?label('Bezahlt (Test) – keine Abbuchung'):label('Mollie-Testzahlung')+': '+order.payment_status):order.pickup_collected_at?label('Abgeschlossen'):order.payment_status==='paid'?(order.qr_ready_at?label('Bereit'):label('Neu · bezahlt')):label('Zahlungsstatus')+': '+order.payment_status;
    const items=document.createElement('ul');for(const item of order.items||[]){const row=document.createElement('li');row.textContent=item.quantity+' × '+item.name;items.append(row);}
    const address=document.createElement('p');address.textContent=[order.customer_address?.recipient,order.customer_address?.street,order.postcode,order.customer_address?.city].filter(Boolean).join(' · ');
    const total=document.createElement('strong');total.textContent=(order.total_cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});card.append(title,status,items,address,total);if(order.mode==='delivery'&&order.payment_status==='paid'&&['paid','test_paid'].includes(order.status)){const dispatch=document.createElement('p');dispatch.textContent=order.pickup_collected_at?'Zugestellt':({assigned:'Fahrer zugewiesen',accepted:'Fahrer hat angenommen',dispatched:'Fahrer unterwegs',delivered:'Zugestellt'}[order.driver_state]||'Für Fahrer verfügbar')+(order.qr_ready_at&&!order.pickup_collected_at?' · Lieferbereit':'');card.append(dispatch);}if(order.payment_mode==='test'&&order.payment_status==='paid'){const rb=document.createElement('button');rb.type='button';rb.textContent='Testbeleg erzeugen';rb.onclick=()=>{const w=window.open('','_blank');if(!w)return;w.document.write('<title>Testbeleg</title><h1>Testbeleg - keine Abbuchung</h1><p>Mollie-Testzahlung, nicht fiskalisch, kein TSE-Beleg.</p><p>Bestellung: '+order.id+'</p><p>Gesamt: '+(order.total_cents/100).toFixed(2)+' EUR</p>');w.document.close();};card.append(rb);}
    if(order.payment_status==='paid'&&(order.status==='paid'||order.status==='test_paid')&&!order.pickup_collected_at&&(!order.qr_ready_at||!order.driver_state)){const action=document.createElement('button');action.type='button';action.className='primary';action.textContent=!order.qr_ready_at?(order.mode==='pickup'?label('Abholbereit'):label('Lieferbereit')):(order.mode==='pickup'?label('Abgeholt'):label('Geliefert'));
     action.onclick=async()=>{if(busy||!current())return;busy=true;action.disabled=true;try{await api('/pos/delivery-orders/'+encodeURIComponent(order.id)+'/fulfillment',{method:'POST',body:JSON.stringify({status:order.qr_ready_at?'complete':'ready'})});if(current())await window.bnRenderDeliveryOrders(host);}catch(error){if(current())status.textContent=error.message;}finally{busy=false;action.disabled=false;}};card.append(action);}
    host.append(card);
   }
  }catch(error){if(current())host.textContent=error.message;}
 };
 setInterval(()=>{if(!document.hidden)refreshBadge();},5000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshBadge();});
 document.getElementById('restaurant')?.addEventListener('change',()=>{const dot=document.getElementById('deliveryNewDot');if(dot)dot.hidden=true;refreshBadge();});
 setInterval(()=>{if(!document.hidden&&!busy&&document.body.dataset.posView==='lieferbestellungen')window.bnRenderDeliveryOrders(document.getElementById('moduleBody'));},5000);
 document.getElementById('restaurant')?.addEventListener('change',()=>{if(document.body.dataset.posView==='lieferbestellungen')window.bnRenderDeliveryOrders(document.getElementById('moduleBody'));});
})();

