(()=>{
 let generation=0,busy=false;
 const context=()=>({session:localStorage.getItem('bringness-pos-token'),restaurantId:document.getElementById('restaurant')?.value});
 window.bnRenderDeliveryOrders=async host=>{
  if(!host)return;const state=context(),request=++generation;
  const current=()=>request===generation&&host.isConnected&&document.body.dataset.posView==='lieferbestellungen'&&context().session===state.session&&context().restaurantId===state.restaurantId;
  const heading=document.getElementById('moduleView')?.querySelector('h2');if(heading)heading.textContent='Liefer- und Abholbestellungen';
  if(!state.restaurantId){host.textContent='Bitte unter Einstellungen → Betriebe zuerst einen Betrieb anlegen oder auswählen.';return;}
  try{
   const response=await api('/pos/delivery-orders?restaurantId='+encodeURIComponent(state.restaurantId));if(!current())return;
   host.replaceChildren();const info=document.createElement('p');info.textContent='Automatische Aktualisierung alle 12 Sekunden.';host.append(info);
   const reload=document.createElement('button');reload.type='button';reload.textContent='Aktualisieren';reload.onclick=()=>window.bnRenderDeliveryOrders(host);host.append(reload);
   if(!response.orders.length){const empty=document.createElement('p');empty.textContent='Noch keine Liefer- oder Abholbestellungen eingegangen.';host.append(empty);}
   for(const order of response.orders){
    const card=document.createElement('article');card.className='modulecard';const title=document.createElement('h3');title.textContent=(order.mode==='pickup'?'Abholung':'Lieferung')+' · '+new Date(order.created_at).toLocaleString('de-DE');
    const status=document.createElement('p');status.textContent=order.pickup_collected_at?'Abgeschlossen':order.payment_status==='paid'?(order.qr_ready_at?'Bereit':'Neu · bezahlt'):'Zahlungsstatus: '+order.payment_status;
    const items=document.createElement('ul');for(const item of order.items||[]){const row=document.createElement('li');row.textContent=item.quantity+' × '+item.name;items.append(row);}
    const address=document.createElement('p');address.textContent=[order.customer_address?.recipient,order.customer_address?.street,order.postcode,order.customer_address?.city].filter(Boolean).join(' · ');
    const total=document.createElement('strong');total.textContent=(order.total_cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});card.append(title,status,items,address,total);
    if(order.issue||order.previous_issue){
     const warning=document.createElement('p');
     warning.textContent=order.issue?'⚠ Lieferproblem · '+[order.issue.reason,order.issue.note].filter(Boolean).join(' · '):'⚠ Frühere Lieferung · '+order.previous_issue;
     card.insertBefore(warning,items);
    }
    if(order.payment_status==='paid'&&order.status==='paid'&&!order.pickup_collected_at){const action=document.createElement('button');action.type='button';action.className='primary';action.textContent=!order.qr_ready_at?(order.mode==='pickup'?'Abholbereit':'Lieferbereit'):(order.mode==='pickup'?'Abgeholt':'Geliefert');
     action.onclick=async()=>{if(busy||!current())return;busy=true;action.disabled=true;try{await api('/pos/delivery-orders/'+encodeURIComponent(order.id)+'/fulfillment',{method:'POST',body:JSON.stringify({status:order.qr_ready_at?'complete':'ready'})});if(current())await window.bnRenderDeliveryOrders(host);}catch(error){if(current())status.textContent=error.message;}finally{busy=false;action.disabled=false;}};card.append(action);}
    host.append(card);
   }
  }catch(error){if(current())host.textContent=error.message;}
 };
 setInterval(()=>{if(!document.hidden&&!busy&&document.body.dataset.posView==='lieferbestellungen')window.bnRenderDeliveryOrders(document.getElementById('moduleBody'));},12000);
 document.getElementById('restaurant')?.addEventListener('change',()=>{if(document.body.dataset.posView==='lieferbestellungen')window.bnRenderDeliveryOrders(document.getElementById('moduleBody'));});
})();
