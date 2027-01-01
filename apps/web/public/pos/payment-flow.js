(()=>{
  const cents=value=>Math.round(Number(String(value).replace(',','.'))*100);
  const euro=value=>(Number(value||0)/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
  const storageKey=id=>'bringness.checkout.pending.v1:'+id;
  const signature=(items,restaurantId)=>JSON.stringify({restaurantId,items:items.map(item=>({productId:item.id,qty:item.qty,...(item.extraIds?.length?{extraIds:[...item.extraIds].sort()}:{})})).sort((a,b)=>a.productId.localeCompare(b.productId)),...(window.bnRetailSales?.extras()||{})});
  const basketSnapshot=items=>JSON.stringify(items.map(item=>({productId:item.id,qty:item.qty,...(item.extraIds?.length?{extraIds:[...item.extraIds].sort()}:{}),price:item.price})).sort((a,b)=>a.productId.localeCompare(b.productId)));
  let busy=false;

  // Recompute availability after async deposit loading and every basket change.
  window.bnRefreshPaymentState=()=>{
    const button=document.getElementById('pay'),status=document.getElementById('saleMsg'),rid=document.getElementById('restaurant')?.value;if(!button)return;
    if(busy){button.disabled=true;return;}
    try{
      const raw=localStorage.getItem(storageKey(rid));let pending;try{pending=raw?JSON.parse(raw):null}catch{button.disabled=false;return;}
      if(window.bnPosPaymentLocked?.(rid)){button.disabled=!pending;if(status)status.textContent=pending?'Rufbetrieb: nur vorhandenen Zahlungsstatus abgleichen.':'Zahlung gesperrt – produktive TSE fehlt.';return;}
      if(pending&&!(pending.correctable&&cart.length)){button.disabled=false;return;}
      if(!cart.length){button.disabled=true;return;}
      if(window.bnDepositLocked?.(rid)){button.disabled=true;if(status)status.textContent=window.bnDepositStatus?.(rid)||'Pfanddaten werden geladen. Bitte kurz warten.';return;}
      const subtotal=Math.round(cart.reduce((sum,item)=>sum+Number(item.qty)*Number(item.price),0)*100),total=window.bnRetailSales?window.bnRetailSales.total(subtotal):subtotal;
      button.disabled=!Number.isSafeInteger(total)||total<=0;
      if(status&&/^Pfanddaten werden geladen/.test(status.textContent))status.textContent='';
    }catch(error){button.disabled=true;if(status)status.textContent=error.message;}
  };

  async function completeSale(lookupOnly=false){
    if(busy)return;
    const button=document.getElementById('pay'),status=document.getElementById('saleMsg');
    const restaurantId=document.getElementById('restaurant').value;
    let pending;
    try{
      const raw=localStorage.getItem(storageKey(restaurantId));
      pending=raw?JSON.parse(raw):null;
      if(pending&&(!pending.body||pending.body.restaurantId!==restaurantId||typeof pending.body.requestKey!=='string'||!Array.isArray(pending.body.items)||!Array.isArray(pending.body.payments)))throw Error('Ungültige Wiederherstellungsdaten');
    }catch{
      status.textContent='Zahlungsspeicher nicht verfügbar oder ungültig. Keine neue Zahlung ausgelöst. Bitte vorhandene Belege prüfen und Speicherzugriff wiederherstellen.';return;
    }
    if(window.bnPosPaymentLocked?.(restaurantId)){if(!pending){status.textContent='Zahlung gesperrt – produktive TSE fehlt.';return;}lookupOnly=true;}
    if(lookupOnly&&(!pending||pending.correctable))return;
    if(!pending&&!cart.length)return;
    const resuming=!!pending;
    if(!pending||pending.correctable&&cart.length){
      const method=document.getElementById('paymentMethod').value;
      if(method==='card'){
        const before=signature(cart,restaurantId),basket=basketSnapshot(cart);
        busy=true;button.disabled=true;
        let ready=false;
        try{ready=(await api('/pos/terminal-ready?restaurantId='+encodeURIComponent(restaurantId),{method:'GET',signal:window.AbortSignal?.timeout?.(10000)}))?.ready===true;}catch{}
        finally{busy=false;window.bnRefreshPaymentState();}
        if(document.getElementById('restaurant').value!==restaurantId||document.getElementById('paymentMethod').value!==method)return;
        if(before!==signature(cart,restaurantId)||basket!==basketSnapshot(cart)||localStorage.getItem(storageKey(restaurantId))!== (pending?JSON.stringify(pending):null))return;
        if(!ready){status.textContent='Kartenzahlung erst nach serverseitig verifizierter Terminalanbindung verfügbar. Es wurde keine Zahlung ausgelöst.';return;}
      }else if(method!=='cash'){
        status.textContent='Kartenzahlung erst nach serverseitig verifizierter Terminalanbindung verfügbar. Es wurde keine Zahlung ausgelöst.';return;
      }
      let total;try{const subtotal=Math.round(cart.reduce((sum,item)=>sum+Number(item.qty)*Number(item.price),0)*100);total=window.bnRetailSales?window.bnRetailSales.total(subtotal):subtotal}catch(error){status.textContent=error.message;return;}
      const given=method==='cash'&&window.bnCashTenderValue?cents(window.bnCashTenderValue):total;
      if(!Number.isSafeInteger(total)||total<=0||!Number.isFinite(given)||given<total){
        status.textContent='Gegebener Betrag zu niedrig oder Warenkorb ungültig. Bitte Betrag und Artikel prüfen.';return;
      }
      if(!pending&&!crypto.randomUUID){status.textContent='Sichere Zahlungskennung nicht verfügbar. Bitte Kasse über HTTPS öffnen.';return;}
      pending={body:{requestKey:pending?.body.requestKey||crypto.randomUUID(),restaurantId,...(window.bnRetailSales?.extras()||{}),items:cart.map(item=>({productId:item.id,qty:item.qty,...(item.extraIds?.length?{extraIds:[...item.extraIds].sort()}:{})})),payments:[{method,amountCents:total}]},given,cartSignature:signature(cart,restaurantId),basketSnapshot:basketSnapshot(cart)};
    }
    // Persist the immutable key and payload before sending. No token or secret is stored here.
    try{if(!lookupOnly)localStorage.setItem(storageKey(restaurantId),JSON.stringify(pending));}
    catch{status.textContent='Zahlung kann nicht sicher gespeichert werden. Keine neue Zahlung ausgelöst.';return;}
    busy=true;button.disabled=true;window.bnRetailSales?.refresh();
    status.textContent=resuming?'Vorherige Zahlung wird mit derselben Kennung abgeglichen…':'Zahlung wird gespeichert…';
    try{
      const card=pending.body.payments[0]?.method==='card';
      const submit=()=>api(lookupOnly?'/orders/checkout/status':'/orders/checkout',{
        method:'POST',body:JSON.stringify(pending.body),signal:window.AbortSignal?.timeout?.(20000)
      });
      let result=await submit();
      if(card&&!lookupOnly){
        for(let poll=0;poll<25&&result.status==='processing';poll++){
          status.textContent='Bitte Karte am Terminal verwenden. Zahlung wird geprüft …';
          await new Promise(resolve=>setTimeout(resolve,2000));
          if(document.getElementById('restaurant').value!==restaurantId||localStorage.getItem(storageKey(restaurantId))!==JSON.stringify(pending))return;
          result=await submit();
        }
        if(['declined','busy','unavailable'].includes(result.status)&&result.requestKey===pending.body.requestKey&&result.restaurantId===restaurantId){
          if(localStorage.getItem(storageKey(restaurantId))===JSON.stringify(pending))localStorage.removeItem(storageKey(restaurantId));
          status.textContent=result.status==='declined'?'Kartenzahlung abgelehnt oder abgebrochen.':'Terminal belegt oder nicht verfügbar.';
          return;
        }
      }
      if(lookupOnly&&result?.replayed!==true)throw Error('Noch kein bestätigter Beleg vorhanden.');
      if(localStorage.getItem(storageKey(restaurantId))!==JSON.stringify(pending))return;
      if(!result||typeof result.id!=='string'||typeof result.receiptNumber!=='string'||!result.receiptNumber.trim()||result.status!=='paid'||result.restaurantId!==restaurantId||result.requestKey!==pending.body.requestKey||!Number.isSafeInteger(result.totalCents)||result.totalCents!==pending.body.payments.reduce((sum,p)=>sum+p.amountCents,0))throw Error('Unvollständige Zahlungsbestätigung');
      // Retire only the confirmed request. Never show its receipt in a different venue.
      localStorage.removeItem(storageKey(restaurantId));
      if(document.getElementById('restaurant').value!==restaurantId)return;
      // Preserve any new basket edits made while the earlier request was uncertain.
      if(document.getElementById('restaurant').value===restaurantId&&signature(cart,restaurantId)===pending.cartSignature&&(!pending.basketSnapshot||basketSnapshot(cart)===pending.basketSnapshot)){cart=[];window.bnRetailSales?.reset();renderCart();if(window.bnResetTender)window.bnResetTender();}
      try{window.bnCustomerDisplayPaid?.(result)}catch{}
      const total=pending.body.payments.reduce((sum,p)=>sum+p.amountCents,0);
      const label=window.bnRegisterText||String;
      status.textContent=label('Verkauf gespeichert')+': '+result.receiptNumber+'. '+label('Rückgeld')+': '+euro(pending.given-total)+'. '+label('Beleg unter „Belege“.');
    }catch(error){
      if(document.getElementById('restaurant').value!==restaurantId)return;
      // Validation fixes may change the payload, but must never replace the request key.
      if(!lookupOnly&&pending.body.payments[0]?.method==='cash'&&error.status===400){pending.correctable=true;try{localStorage.setItem(storageKey(restaurantId),JSON.stringify(pending));}catch{}}
      if(pending.body.payments[0]?.method==='card'){
        status.textContent='Kartenzahlung ungeklärt. Mit derselben Kennung abgleichen. Keine weitere Zahlung starten.';return;
      }
      const label=window.bnRegisterText||String;
      status.textContent=label('Zahlungsstatus ungeklärt oder abgelehnt')+': '+error.message+' '+label('Erneut mit derselben Kennung abgleichen; Bargeld nicht nochmals kassieren.');
    }finally{busy=false;window.bnRetailSales?.refresh();window.bnRefreshPaymentState();}
  }

  function bind(){
    const button=document.getElementById('pay'),method=document.getElementById('paymentMethod');
    if(!button||!method)return;
    method.hidden=false;
    const basket=button.closest('.basket');if(basket)basket.hidden=false;
    button.onclick=()=>completeSale();
    window.addEventListener('bringness:pos-restored',()=>completeSale(true));
    window.addEventListener('online',()=>{
      if(typeof window.checkConnection!=='function')void completeSale(true);
    });
    method.addEventListener('change',window.bnRefreshPaymentState);window.bnRefreshPaymentState();
  }
  document.readyState==='loading'?document.addEventListener('DOMContentLoaded',bind):bind();
})();
