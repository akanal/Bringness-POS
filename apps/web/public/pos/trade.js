(()=>{
 let lines=[],tiers=[],busy=false,discountMode='quantity';
 const money=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 const regularPrice=id=>{const value=data.products.find(p=>p.id===id)?.price,cents=Math.round(Number(value)*100);return typeof value==='number'&&Number.isSafeInteger(cents)&&cents>0&&cents<=2147483647?cents:undefined;};
 const price=(id,qty)=>tiers.filter(t=>t.product_id===id&&(discountMode==='percent'?t.min_qty===1:t.min_qty<=qty)).sort((a,b)=>b.min_qty-a.min_qty)[0]?.price_cents??(discountMode==='percent'?regularPrice(id):undefined);
 const key=rid=>'bringness.trade.pending.v1:'+rid;
 async function openInvoice(id,number,current=()=>true){
  let blob;
  if(window.bnPosDiagnostics?.pdfRequest)blob=await window.bnPosDiagnostics.pdfRequest('TRADE','/api/v1/receipts/'+id+'/invoice',{headers:{authorization:'Bearer '+token}});
  else{const r=await fetch('/api/v1/receipts/'+id+'/invoice',{headers:{authorization:'Bearer '+token}});if(!r.ok)throw Error('Gespeicherte Rechnung konnte nicht geöffnet werden.');blob=await r.blob();}
  if(!current())return;const url=URL.createObjectURL(blob),dialog=document.createElement('dialog');dialog.className='trade-issued-invoice';
  const title=document.createElement('strong');title.textContent='Rechnung '+number+' · gespeichert';const close=document.createElement('button');close.textContent='Zurück zum Verkauf';close.onclick=()=>dialog.close();
  const link=document.createElement('a');link.href=url;link.download='Rechnung-'+number+'.pdf';link.textContent='PDF herunterladen';const frame=document.createElement('iframe');frame.title='Gespeicherte Rechnung '+number;frame.src=url;
  const reviewButton=document.createElement('button');reviewButton.type='button';reviewButton.dataset.cancellationReview='';reviewButton.textContent='Storno prüfen';
  const reviewArea=document.createElement('section');reviewArea.dataset.cancellationReviewResult='';reviewArea.setAttribute('aria-live','polite');
  reviewButton.onclick=async()=>{reviewButton.disabled=true;reviewArea.textContent='Gespeicherte Rechnung und Zahlungen werden geprüft…';try{
   const {review}=await api('/trade/invoices/'+encodeURIComponent(id)+'/cancellation-review');if(!dialog.isConnected||!dialog.open)return;
   if(review?.status!=='review_only'||review.original?.id!==id||review.canCancel!==false)throw Error('Vorprüfung konnte nicht eindeutig zugeordnet werden.');
   const heading=document.createElement('strong');heading.textContent='Storno-Vorprüfung · '+review.original.number;
   const amount=document.createElement('p');amount.textContent='Ursprünglicher Betrag: '+money(review.original.totalCents)+' · Vorgesehener Gegenbetrag: '+money(review.proposedReversalCents);
   const notice=document.createElement('p');notice.textContent=review.notice;
   const issues=document.createElement('ul');for(const issue of review.issues){const item=document.createElement('li');item.textContent=issue.message;issues.append(item);}
   const next=document.createElement('p');next.textContent=review.issues.length?'Vor einer Stornierung müssen die genannten Punkte geklärt werden.':'Die Beträge sind rechnerisch vollständig zuordenbar. Eine Stornierung mit Gegenbeleg ist hier noch nicht freigeschaltet.';
   reviewArea.replaceChildren(heading,amount,notice,issues,next);
   await window.bnMountCancellationDraft?.(reviewArea,id,review);
  }catch(e){if(dialog.isConnected)reviewArea.textContent=e.message}finally{reviewButton.disabled=false}};
  dialog.append(title,close,link,reviewButton,reviewArea,frame);dialog.addEventListener('close',()=>{URL.revokeObjectURL(url);dialog.remove()},{once:true});document.getElementById('moduleBody').append(dialog);dialog.showModal();void window.bnMountEInvoice?.(dialog,id,number);
 }
 const navigation=enabled=>document.querySelectorAll('[data-view="handel"]').forEach(b=>{b.hidden=!enabled;b.style.display=enabled?'':'none'});
 let navigationRequest=0;
 window.refreshTradeNavigation=async()=>{const request=++navigationRequest,rid=$('restaurant')?.value;navigation(false);if(!rid)return;try{const s=await api('/trade/settings?restaurantId='+encodeURIComponent(rid));if(request===navigationRequest&&$('restaurant').value===rid)navigation(s.enabled===true)}catch{}};
 window.renderTradeSettings=async rid=>{
  const host=$('moduleBody'),s=await api('/trade/settings?restaurantId='+encodeURIComponent(rid));if($('restaurant').value!==rid)return;
  const card=document.createElement('section');card.className='modulecard';card.innerHTML='<h3>Händleroption · kostenlos</h3><p>Zusätzlich zur normalen Kasse: Händlerpreise und große Mengen. Die Rabattart wählst du im Händlerverkauf unter Händlerpreise verwalten.</p><label><input type="checkbox" id="tradeEnabled"> Händler unter Mehr anzeigen</label><p role="status" id="tradeToggleStatus"></p><small>Ausschalten erhält Preise, geparkte Bons und Rechnungen. Vorhandene Rechnungen bleiben unter Belege zugänglich.</small>';
  host.prepend(card);const input=card.querySelector('input'),status=card.querySelector('[role="status"]');input.checked=s.enabled===true;navigation(input.checked);
  input.onchange=async()=>{const previous=s.enabled===true;input.disabled=true;try{if(!await window.ensurePersonnelAccess?.()){input.checked=previous;return;}const saved=await api('/trade/settings',{method:'PUT',body:JSON.stringify({restaurantId:rid,enabled:input.checked})});if($('restaurant').value===rid)navigation(saved.enabled===true);s.enabled=saved.enabled;input.checked=saved.enabled===true;status.textContent='Händleroption '+(saved.enabled?'eingeschaltet.':'ausgeschaltet.')}catch(e){input.checked=previous;status.textContent=e.message+' Gespeicherten Stand bei unklarer Verbindung erneut laden.';}finally{input.disabled=false}};
 };
 window.renderTradeModule=async()=>{
  const rid=$('restaurant').value,host=$('moduleBody');lines=[];
  let setting=await api('/trade/settings?restaurantId='+encodeURIComponent(rid));discountMode=setting.discountMode||'quantity';
  if(!setting.enabled&&!localStorage.getItem(key(rid))){host.textContent='Händleroption ausgeschaltet. In den geschützten Einstellungen kostenlos aktivieren. Rechnungen bleiben unter Belege verfügbar.';return;}
  const result=await api('/trade/prices?restaurantId='+encodeURIComponent(rid));tiers=result.tiers;
  const products=data.products.filter(p=>p.restaurantId===rid);
  host.innerHTML='<div class="trade-layout"><section class="trade-panel"><h3>Produkte</h3><label>Artikel suchen<input id="tradeSearch" type="search" placeholder="Artikelname"></label><div id="tradeProducts"></div><details id="tradePriceSettings"><summary>Händlerpreise verwalten</summary><section class="trade-discount-control" aria-label="Händlerrabatt"><label class="trade-mode-switch"><span>Mengenrabatt</span><input id="tradeDiscountMode" type="checkbox" role="switch" aria-label="Prozentrabatt statt Mengenrabatt"><span class="trade-switch-track" aria-hidden="true"></span><span>Prozent</span></label><div id="tradePercentInput"></div><p id="tradeDiscountStatus" role="status" class="muted"></p><button id="tradeDiscountReload" type="button" hidden>Rabattart erneut laden</button></section><div id="tradePriceEditor"><label>Artikel<select id="tradePriceProduct">'+products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label><div id="tradeTiers" class="trade-tiers" aria-label="Preisstaffeln"></div><button type="button" id="tradeAddTier">+ Staffel hinzufügen</button><button type="button" id="tradeSavePrices">Speichern</button><small>Mindestmenge, Euro und Cent getrennt eingeben. Maximal 20 Staffeln. Zum Löschen alle Staffeln entfernen und speichern.</small></div></details></section><section class="trade-panel"><h3>Verkauf</h3><input type="hidden" id="trade-merchantId"><div id="tradeLines"></div><p id="tradeModeLabel" class="muted"></p><div class="trade-total"><span>Brutto</span><strong id="tradeTotal">0,00 €</strong></div><details class="trade-recipient"><summary>Empfänger</summary><div class="trade-address">'+[['name','Firma / Empfänger'],['street','Straße und Hausnummer'],['postalCode','Postleitzahl'],['city','Ort'],['country','Land'],['vatId','USt-IdNr. (optional)'],['taxNumber','Steuernummer (optional)']].map(([id,label])=>'<label>'+label+'<input id="trade-'+id+'" maxlength="'+(id==='postalCode'?20:id==='taxNumber'?80:id==='vatId'?40:id==='country'?80:id==='city'?100:160)+'" '+(id==='country'?'value="Deutschland"':'')+'></label>').join('')+'</div></details><p>Barverkauf: Erst nach tatsächlich erhaltener Zahlung bestätigen. Karten- und Rechnungskauf werden hier nicht gebucht.</p><button class="primary" id="tradePay">Barzahlung erhalten</button><button id="tradeResume" hidden>Unterbrochene Zahlung abgleichen</button><p id="tradeStatus" class="trade-status" role="status"></p><div id="tradeDocuments"></div></section></div>';
  if(!setting.enabled){const notice=document.createElement('p');notice.textContent='Händleroption ausgeschaltet: Nur die gespeicherte Zahlung abgleichen. Neue Verkäufe erst nach Aktivierung in den Einstellungen.';host.prepend(notice);}
  window.bnTradeCustomerDisplay=restaurantId=>{if(restaurantId!==rid||!host.isConnected||document.body.dataset.posView!=='handel')return null;const subtotal=lines.reduce((n,l)=>n+(price(l.id,l.qty)||0)*l.qty,0);if(lines.some(l=>!price(l.id,l.qty))||window.bnDepositLocked?.(rid))throw Error('Betrag prüfen');const discount=subtotal-(tools&&subtotal?window.bnDiscountTotal(subtotal,tools.extras().discount):subtotal);return {business:String(data.restaurants.find(r=>r.id===rid)?.name||'Bringness').slice(0,120),state:lines.length?'cart':'idle',items:lines.map(l=>({name:l.name,qty:l.qty,totalCents:price(l.id,l.qty)*l.qty})),adjustments:[...(discount?[{name:'Rabatt',totalCents:-discount}]:[]),...(window.bnDepositBreakdown?.(rid,lines.map(l=>({productId:l.id,qty:l.qty})))||[]).map(l=>({name:l.label,totalCents:l.totalCents}))],totalCents:tools?tools.total(subtotal):subtotal};};
  let pending=null,storageOK=true,addressCheck=null,savingPrices=false,switchingMode=false,modeUncertain=false,requestedMode=null;
  try{const raw=localStorage.getItem(key(rid));if(raw){pending=JSON.parse(raw);if(!pending||pending.restaurantId!==rid||pending.salesMode!=='trade'||!Array.isArray(pending.items)||typeof pending.requestKey!=='string')throw Error('invalid');}}catch{storageOK=false;$('tradeStatus').textContent='Zahlungsspeicher nicht verfügbar oder beschädigt. Bitte Belege prüfen; keine neue Zahlung möglich.'}
  if(pending){lines=pending.items.map(i=>({id:i.productId,qty:i.qty,name:products.find(p=>p.id===i.productId)?.name||'Gespeicherter Artikel'}));for(const [k,v]of Object.entries(pending.recipient||{})){const el=$('trade-'+k);if(el)el.value=v;}}
  let lastStatus='';const status=text=>{lastStatus=text;if($('tradeStatus'))$('tradeStatus').textContent=text};
  let tools=null;
  function draw(){
   $('tradeLines').innerHTML=lines.map(l=>'<div class="trade-line"><span>'+esc(l.name)+'<small>'+(price(l.id,l.qty)?money(price(l.id,l.qty))+' pro Stück brutto':'Grundpreis fehlt')+'</small></span><input data-qty="'+l.id+'" aria-label="Menge '+esc(l.name)+'" type="number" min="1" max="999999" step="1" value="'+l.qty+'"><strong>'+(price(l.id,l.qty)?money(price(l.id,l.qty)*l.qty):'Preis fehlt')+'</strong><button data-remove="'+l.id+'" aria-label="Entfernen">×</button></div>').join('')||'<p>Artikel mit Händlerpreis auswählen.</p>';
   const total=lines.reduce((s,l)=>s+(price(l.id,l.qty)||0)*l.qty,0);$('tradeModeLabel').textContent=discountMode==='percent'?'Prozentrabatt · auf den Artikelpreis, ohne Mengenstaffeln':'Mengenrabatt · hinterlegte Preisstaffeln';try{$('tradeTotal').textContent=!pending&&lines.some(l=>!price(l.id,l.qty))?'Grundpreis fehlt':money(pending?pending.payments.reduce((n,p)=>n+p.amountCents,0):tools?tools.total(total):total)}catch{$('tradeTotal').textContent='Rabatt prüfen'}tools?.refresh();
   lockTierEditor();const modeSwitch=$('tradeDiscountMode');modeSwitch.checked=(requestedMode||discountMode)==='percent';modeSwitch.disabled=busy||!!pending||savingPrices||switchingMode||modeUncertain||!setting.enabled;modeSwitch.setAttribute('aria-busy',String(switchingMode));$('tradePriceEditor').hidden=discountMode==='percent';$('tradeDiscountReload').hidden=!modeUncertain;
   $('tradePay').disabled=!!window.bnDepositLocked?.(rid)||!setting.enabled||busy||savingPrices||switchingMode||modeUncertain||!!pending||!storageOK||!lines.length||tools?.valid?.()===false||lines.some(l=>!price(l.id,l.qty))||total>2147483647;
   $('tradeResume').hidden=!pending;$('tradeResume').disabled=busy;
   host.querySelectorAll('[data-qty]').forEach(el=>{el.disabled=busy||savingPrices||!!pending;el.onchange=()=>{const l=lines.find(l=>l.id===el.dataset.qty),n=Number(el.value);if(Number.isSafeInteger(n)&&n>=1&&n<=999999)l.qty=n;draw()}});
   host.querySelectorAll('[data-remove]').forEach(el=>{el.disabled=busy||savingPrices||!!pending;el.onclick=()=>{lines=lines.filter(l=>l.id!==el.dataset.remove);draw()}});
   document.dispatchEvent(new CustomEvent('bringness:cart-changed'));
  }
  let openCategory=null;
  function catalog(){
   const search=$('tradeSearch').value.trim().toLocaleLowerCase();
   const categories=(data.categories||[]).filter(c=>c.restaurantId===rid);
   const known=new Set(categories.map(c=>c.id));
   const groups=categories.map(c=>({id:c.id,name:c.name,items:products.filter(p=>p.categoryId===c.id)}));
   const unassigned=products.filter(p=>!known.has(p.categoryId));
   if(unassigned.length)groups.push({id:null,name:'Ohne Kategorie',items:unassigned});
   const visible=groups.map(g=>({...g,items:g.items.filter(p=>p.name.toLocaleLowerCase().includes(search))})).filter(g=>!search||g.items.length);
   $('tradeProducts').innerHTML=visible.map(g=>{
    const groupIndex=groups.findIndex(x=>x.id===g.id);
    const rows=g.items.map(p=>{const list=tiers.filter(t=>t.product_id===p.id),active=discountMode==='percent'?list.some(t=>t.min_qty===1)?list.filter(t=>t.min_qty===1):regularPrice(p.id)?[{price_cents:regularPrice(p.id)}]:[]:list;return '<div class="trade-product"><span>'+esc(p.name)+'<small>'+esc(active.map(t=>discountMode==='percent'?money(t.price_cents):'ab '+t.min_qty+': '+money(t.price_cents)).join(' · ')||(discountMode==='percent'?'Artikelpreis fehlt':'Kein Händlerpreis hinterlegt'))+'</small></span><input data-addqty="'+p.id+'" aria-label="Hinzufügen Menge '+esc(p.name)+'" type="number" min="1" max="999999" step="1" value="'+(discountMode==='percent'?1:list[0]?.min_qty||1)+'"><button data-add="'+p.id+'" '+'>'+(!active.length?'Preis festlegen':'Hinzufügen')+'</button></div>'}).join('');
    return '<details class="trade-category" data-trade-category="'+groupIndex+'"'+(openCategory===groupIndex?' open':'')+'><summary>'+esc(g.name)+' <span class="trade-category-count">('+g.items.length+')</span></summary><div class="trade-category-products">'+(rows||'<p class="muted">Keine Produkte in dieser Kategorie.</p>')+'</div></details>';
   }).join('')||'<p class="muted">'+(search?'Keine passenden Produkte.':'Noch keine Produkte vorhanden.')+'</p>';
   const folders=[...$('tradeProducts').querySelectorAll('.trade-category')];
   folders.forEach(folder=>{
    folder.querySelector('summary').onclick=()=>{
     if(!folder.open){folders.forEach(other=>{if(other!==folder)other.open=false;});openCategory=Number(folder.dataset.tradeCategory);}
     else openCategory=null;
    };
    folder.ontoggle=()=>{
     if(!folder.isConnected)return;
     if(folder.open){folders.forEach(other=>{if(other!==folder)other.open=false;});openCategory=Number(folder.dataset.tradeCategory);}
     else if(openCategory===Number(folder.dataset.tradeCategory))openCategory=null;
    };
   });
   host.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{if(busy||pending||savingPrices||switchingMode||modeUncertain)return;const p=products.find(p=>p.id===b.dataset.add);if(discountMode==='percent'?!price(p.id,1):!tiers.some(t=>t.product_id===p.id)){if(discountMode==='percent')return status('Artikelpreis fehlt. Bitte den Preis dieses Artikels hinterlegen.');$('tradePriceProduct').value=p.id;loadTiers();$('tradeTiers').closest('details').open=true;$('tradeTiers').querySelector('input')?.focus();status(discountMode==='percent'?'Für diesen Artikel zuerst einen Grundpreis ab Menge 1 mit Verwaltungs-PIN speichern.':'Für diesen Artikel zuerst einen Händlerpreis mit Verwaltungs-PIN speichern.');return;}const n=Number(host.querySelector('[data-addqty="'+p.id+'"]').value),existing=lines.find(l=>l.id===p.id),qty=n+(existing?.qty||0);if(!Number.isSafeInteger(n)||n<1||qty>999999||!price(p.id,qty))return status('Gültige Menge mit hinterlegtem Händlerpreis wählen.');if(existing)existing.qty=qty;else if(lines.length<100)lines.push({id:p.id,name:p.name,qty});draw()})}
  const tierEditor=$('tradeTiers');
  function lockTierEditor(){
   const locked=busy||!!pending||savingPrices||switchingMode||modeUncertain;
   tierEditor.querySelectorAll('input,button').forEach(el=>el.disabled=locked);
   $('tradePriceProduct').disabled=locked;$('tradeSavePrices').disabled=locked||!products.length;
   $('tradeAddTier').disabled=locked||!products.length||tierEditor.children.length>=20;
  }
  function addTier(tier){
   if(tierEditor.children.length>=20)return;
   const row=document.createElement('div');row.className='trade-tier-row';
   row.innerHTML='<label>Mindestmenge<input data-tier-qty type="text" inputmode="numeric" maxlength="6" autocomplete="off"></label><fieldset class="trade-tier-price"><legend>Bruttopreis EUR</legend><label>Euro<input data-tier-euro type="text" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="0"></label><label>Cent<input data-tier-cent type="text" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="00"></label></fieldset><button type="button" data-tier-remove aria-label="Staffel entfernen">×</button>';
   row.querySelector('[data-tier-qty]').value=tier?.min_qty??(tierEditor.children.length?'':1);
   row.querySelector('[data-tier-euro]').value=tier?Math.floor(tier.price_cents/100):'';
   row.querySelector('[data-tier-cent]').value=tier?String(tier.price_cents%100).padStart(2,'0'):'00';
   row.querySelectorAll('input').forEach(input=>{input.onfocus=()=>input.select();input.oninput=()=>input.removeAttribute('aria-invalid');});
   row.querySelector('[data-tier-remove]').onclick=()=>{if(busy||pending||savingPrices||switchingMode||modeUncertain)return;row.remove();lockTierEditor();};
   tierEditor.append(row);lockTierEditor();return row;
  }
  function loadTiers(){
   tierEditor.replaceChildren();const saved=tiers.filter(t=>t.product_id===$('tradePriceProduct').value).sort((a,b)=>a.min_qty-b.min_qty);
   saved.forEach(addTier);if(!saved.length&&products.length)addTier();lockTierEditor();
  }
  $('tradeAddTier').onclick=()=>{if(busy||pending||savingPrices||switchingMode||modeUncertain)return;addTier()?.querySelector('input').focus();};
  $('tradePriceProduct').onchange=loadTiers;loadTiers();$('tradeSearch').oninput=catalog;
  $('tradeSavePrices').onclick=async()=>{
   if(busy||pending||savingPrices||switchingMode||modeUncertain)return status('Zuerst die laufende Zahlung oder Speicherung abschließen.');
   try{
    const seen=new Set(),invalid=(input,message)=>{input.setAttribute('aria-invalid','true');input.focus();throw Error(message);};
    const parsed=[...tierEditor.children].map(row=>{
     const qty=row.querySelector('[data-tier-qty]'),euro=row.querySelector('[data-tier-euro]'),cent=row.querySelector('[data-tier-cent]');
     if(!/^\d+$/.test(qty.value.trim())||Number(qty.value)<1||Number(qty.value)>999999)invalid(qty,'Mindestmenge: ganze Zahl zwischen 1 und 999999 eingeben.');
     const minQty=Number(qty.value);if(seen.has(minQty))invalid(qty,'Jede Mindestmenge nur einmal angeben.');seen.add(minQty);
     if(!/^\d+$/.test(euro.value.trim()))invalid(euro,'Euro als ganze Zahl eingeben; Cent stehen im eigenen Feld.');
     if(!/^\d{0,2}$/.test(cent.value.trim()))invalid(cent,'Cent: Zahl zwischen 0 und 99 eingeben.');
     const priceCents=Number(euro.value)*100+Number(cent.value||0);
     if(!Number.isSafeInteger(priceCents)||priceCents<1||priceCents>2147483647)invalid(euro,'Bruttopreis zwischen 0 Euro 01 Cent und 21474836 Euro 47 Cent eingeben.');
     return {minQty,priceCents};
    });
    const productId=$('tradePriceProduct').value;savingPrices=true;draw();
    await api('/trade/prices',{method:'PUT',body:JSON.stringify({productId,tiers:parsed})});
    const updated=await api('/trade/prices?restaurantId='+encodeURIComponent(rid));
    if(!tierEditor.isConnected||$('tradeTiers')!==tierEditor||$('restaurant').value!==rid)return;
    tiers=updated.tiers;loadTiers();catalog();draw();status('Händlerpreise gespeichert.');
   }catch(e){status(e.message)}finally{savingPrices=false;if(tierEditor.isConnected&&$('tradeTiers')===tierEditor)draw();}
  };
  async function pay(){if(busy||savingPrices||switchingMode||modeUncertain||!storageOK){const message='Zahlung derzeit gesperrt. Laufenden Vorgang oder Zahlungsspeicher prüfen.';status(message);return {ok:false,message};}try{
   if(!pending){if($('tradePay').disabled)throw Error('Zahlung noch nicht möglich. Artikelpreise, Mengen und Pfanddaten prüfen; offene Zahlung zuerst abgleichen.');await addressCheck?.check?.({complete:true});const recipient=Object.fromEntries(['name','street','postalCode','city','country','vatId','taxNumber','email','phone','merchantId'].map(k=>[k,($('trade-'+k)?.value||'').trim()]));if(['name','street','postalCode','city','country'].some(k=>!recipient[k])){host.querySelector('.trade-recipient').open=true;throw Error('Vollständigen Rechnungsempfänger eingeben.');}Object.assign(recipient,{merchantId:addressCheck.merchantRecipient().merchantId});pending={requestKey:crypto.randomUUID(),restaurantId:rid,salesMode:'trade',tradeDiscountMode:discountMode,recipient,...(tools?.extras()||{}),items:lines.map(l=>({productId:l.id,qty:l.qty})),payments:[{method:'cash',amountCents:tools?tools.total(lines.reduce((s,l)=>s+price(l.id,l.qty)*l.qty,0)):lines.reduce((s,l)=>s+price(l.id,l.qty)*l.qty,0)}]};}
   localStorage.setItem(key(rid),JSON.stringify(pending));busy=true;draw();status('Barverkauf wird sicher abgeglichen …');
   const result=await api('/orders/checkout',{method:'POST',body:JSON.stringify(pending)});
   if(result.requestKey!==pending.requestKey||result.restaurantId!==rid||result.status!=='paid'||result.totalCents!==pending.payments.reduce((s,p)=>s+p.amountCents,0)||typeof result.receiptNumber!=='string'||!/^[-a-f0-9]{36}$/i.test(result.receiptId||''))throw Error('Zahlungsbestätigung nicht eindeutig. Ursprünglichen Verkauf abgleichen.');
   // Retain the immutable request on any uncertain response or failed local cleanup.
   localStorage.removeItem(key(rid));pending=null;lines=[];tools?.reset();status('Barverkauf gespeichert: '+result.receiptNumber+'. Nicht TSE-signiert; Fiskalstatus im Beleg prüfen.');
   try{window.bnCustomerDisplayPaid?.(result)}catch{}
   const receipt=result.receiptId?{id:result.receiptId}:null;
   if(receipt){const b=document.createElement('button');b.textContent='Letzte Rechnung '+result.receiptNumber+' öffnen';b.onclick=()=>openInvoice(receipt.id,result.receiptNumber).catch(e=>status(e.message));$('tradeDocuments').replaceChildren(b);loadInvoices();try{await openInvoice(receipt.id,result.receiptNumber)}catch{status('Rechnung '+result.receiptNumber+' gespeichert. Anzeige nicht verfügbar; über gespeicherte Rechnungen erneut öffnen.');}}
   return {ok:true};
  }catch(e){if(e.status===400){try{localStorage.removeItem(key(rid));pending=null;setting=await api('/trade/settings?restaurantId='+encodeURIComponent(rid));discountMode=setting.discountMode||'quantity';tools?.setTradeDiscountMode?.(discountMode);tiers=(await api('/trade/prices?restaurantId='+encodeURIComponent(rid))).tiers;catalog();}catch{storageOK=false;}status(e.message+'\nNicht gebucht. Daten und aktuellen Betrag prüfen, dann erneut ausdrücklich bestätigen.')}else status(e.message+'\nBei unklarem Ergebnis dieselbe Zahlung abgleichen. Keine neue Verkaufskennung erzeugen.');return {ok:false,message:lastStatus};}finally{busy=false;draw()}}
  $('tradePay').onclick=pay;$('tradeResume').onclick=pay;
  const invoiceArchiveHost=document.createElement('section');invoiceArchiveHost.className='trade-invoice-search';host.querySelector('.trade-layout > section:last-child').append(invoiceArchiveHost);
  async function loadInvoices(target=invoiceArchiveHost){
   if(!target||!target.isConnected)return false;if(target!==invoiceArchiveHost){target.textContent='Rechnungen über das sichtbare Kassenscanner-Suchfeld oberhalb der Pfandrückgabe suchen.';invoiceArchiveHost.scrollIntoView?.({block:'center'});invoiceArchiveHost.querySelector('[data-invoice-search]')?.focus();return true;}
   target.innerHTML='<label>Rechnung mit Kassenscanner suchen · Nummer / Barcode<input type="search" data-invoice-search maxlength="80" placeholder="z. B. HR-2026-000001" autocomplete="off"></label><button type="button" data-invoice-find>Rechnung suchen</button><p data-invoice-feedback role="status" aria-live="polite">Nummer eingeben oder Strichcode ins Suchfeld scannen, dann Enter drücken.</p><div data-invoice-results></div>';
   const input=target.querySelector('[data-invoice-search]'),feedback=target.querySelector('[data-invoice-feedback]'),results=target.querySelector('[data-invoice-results]');let sequence=0;
   const search=async()=>{
    const request=++sequence,query=input.value.trim(),current=()=>target.isConnected&&request===sequence&&input.value.trim()===query;
    results.replaceChildren();if(!query){feedback.textContent='Bitte Rechnungsnummer eingeben oder Barcode scannen.';input.focus();return;}
    feedback.textContent='Rechnung wird gesucht …';
    try{
     const response=await api('/trade/invoices?restaurantId='+encodeURIComponent(rid)+'&q='+encodeURIComponent(query));if(!current())return;
     const rows=response.invoices;
     results.replaceChildren(...rows.map(invoice=>{const button=document.createElement('button');button.type='button';button.dataset.invoiceResult='';button.textContent=invoice.receipt_number+' · '+new Date(invoice.issued_at).toLocaleDateString('de-DE')+' · '+money(invoice.total_cents);button.onclick=()=>openInvoice(invoice.id,invoice.receipt_number,current).catch(error=>{if(current())feedback.textContent=error.message;});return button;}));
     feedback.textContent=rows.length?(rows.length===20?'Bis zu 20 Treffer. Bitte die Nummer weiter eingrenzen.':rows.length+' Rechnung(en) gefunden.'):'Keine Rechnung mit dieser Nummer gefunden.';
     const exact=rows.filter(invoice=>invoice.receipt_number.toLowerCase()===query.toLowerCase());if(exact.length===1)await openInvoice(exact[0].id,exact[0].receipt_number,current);
    }catch(error){if(current())feedback.textContent='Rechnungen konnten nicht geladen werden. Bitte erneut suchen. '+error.message;}
   };
   input.oninput=()=>{sequence++;results.replaceChildren();feedback.textContent='Nummer eingeben oder Strichcode ins Suchfeld scannen, dann Enter drücken.';};
   input.onfocus=()=>input.select();
   input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();return search();}};target.querySelector('[data-invoice-find]').onclick=search;return true;
  }

  if(window.bnCreateSaleTools)tools=window.bnCreateSaleTools(host.querySelector('.trade-layout > section:last-child'),{discountHost:$('tradePercentInput'),inlineTradeDiscount:true,rid,mode:'trade',tradeDiscountMode:discountMode,hideSaleTools:discountMode!=='percent',locked:()=>busy||switchingMode||modeUncertain||!!pending||!storageOK,hasPayment:()=>!!pending,subtotal:()=>lines.reduce((s,l)=>s+(price(l.id,l.qty)||0)*l.qty,0),draft:()=>({items:lines.map(l=>({productId:l.id,qty:l.qty})),recipient:Object.fromEntries(['name','street','postalCode','city','country','vatId','taxNumber','email','phone','merchantId'].map(k=>[k,($('trade-'+k)?.value||'').trim()]))}),load:d=>{const next=d.items.map(i=>{const p=products.find(p=>p.id===i.productId);if(!p)throw Error('Artikel nicht verfügbar. Bon bleibt erhalten.');return {id:p.id,name:p.name,qty:i.qty}});lines=next;for(const k of ['name','street','postalCode','city','country','vatId','taxNumber','email','phone','merchantId'])$('trade-'+k).value=d.recipient?.[k]||(k==='country'?'Deutschland':'');},changed:()=>draw()});
  const modeNotice=$('tradeDiscountStatus'),modeControl=$('tradeDiscountMode'),currentModeView=()=>modeControl.isConnected&&$('tradeDiscountMode')===modeControl&&$('restaurant').value===rid;
  function applySetting(fresh){setting=fresh;discountMode=fresh.discountMode||'quantity';tools?.setTradeDiscountMode?.(discountMode);loadTiers();catalog();draw();}
  $('tradeDiscountReload').onclick=async()=>{if(switchingMode||busy||pending)return;switchingMode=true;draw();try{const fresh=await api('/trade/settings?restaurantId='+encodeURIComponent(rid));if(!currentModeView())return;modeUncertain=false;applySetting(fresh);modeNotice.textContent='Gespeicherte Rabattart geladen.';}catch(e){modeNotice.textContent=e.message;}finally{requestedMode=null;switchingMode=false;if(currentModeView())draw();}};
  $('tradeDiscountMode').onchange=async()=>{
   const next=$('tradeDiscountMode').checked?'percent':'quantity';if(busy||pending||savingPrices||switchingMode||modeUncertain){draw();return;}
   requestedMode=next;switchingMode=true;draw();try{if(!await window.ensurePersonnelAccess?.()||!currentModeView())return;
    const saved=await api('/trade/settings',{method:'PUT',body:JSON.stringify({restaurantId:rid,enabled:setting.enabled,discountMode:next,version:setting.version||0})});
    if(!currentModeView())return;applySetting(saved);modeNotice.textContent='Rabattart gespeichert.';
   }catch(e){if(!currentModeView())return;modeNotice.textContent=e.message;try{const fresh=await api('/trade/settings?restaurantId='+encodeURIComponent(rid));if(!currentModeView())return;applySetting(fresh);}catch{modeUncertain=true;modeNotice.textContent+=' Gespeicherte Rabattart zuerst erneut laden.';}}finally{requestedMode=null;switchingMode=false;if(currentModeView())draw();}
  };
  if(pending)tools?.restore(pending);
  addressCheck=window.bnMountCustomerDelivery?.(host.querySelector('.trade-layout > section:last-child'),{rid,merchantMode:true,confirmPayment:pay,invoiceArchive:loadInvoices,invoice:async()=>{const profile=await api('/billing/profile'),subtotal=lines.reduce((sum,l)=>sum+(price(l.id,l.qty)||0)*l.qty,0),totalCents=tools?tools.total(subtotal):subtotal;return {seller:profile.profile||{},items:lines.map(l=>({productId:l.id,unitCents:price(l.id,l.qty)||0})),totalCents,discountCents:subtotal-(tools&&subtotal?window.bnDiscountTotal(subtotal,tools.extras().discount):subtotal),depositLines:window.bnDepositBreakdown?.(rid,lines.map(l=>({productId:l.id,qty:l.qty})))||[]};},editItem:(id,qty)=>{if(busy||switchingMode||modeUncertain||pending||!storageOK)throw Error('Zuerst Zahlung abgleichen.');const p=products.find(p=>p.id===id),existing=lines.find(l=>l.id===id),next=(existing?.qty||0)+qty;if(!p||!price(id,next))throw Error('Zuerst Händlerpreis festlegen.');if(next>999999||(!existing&&lines.length>=100))throw Error('Mengenlimit erreicht.');if(existing)existing.qty=next;else lines.push({id,name:p.name,qty});draw();},locked:()=>busy||switchingMode||modeUncertain||!!pending||!storageOK,draft:()=>({items:lines.map(l=>({productId:l.id,qty:l.qty})),recipient:Object.fromEntries(['name','street','postalCode','city','country','vatId','taxNumber','email','phone','merchantId'].map(k=>[k,($('trade-'+k)?.value||'').trim()]))})});
  if(pending)for(const k of ['email','phone']){const input=$('trade-'+k);if(input)input.value=pending.recipient?.[k]||'';}
  loadInvoices();catalog();draw();if(!tiers.length&&!pending&&discountMode!=='percent'){$('tradeTiers').closest('details').open=true;status(products.length?'Bitte zuerst Händlerpreise festlegen. Artikel bleiben bis dahin ohne Verkaufsbuchung auswählbar.':'Keine Artikel vorhanden. Bitte unter Mehr → Artikel anlegen.');}if(pending)status('Unterbrochene Barzahlung vorhanden. Zuerst abgleichen; die ursprünglichen Daten werden unverändert verwendet.');
 };
})();
