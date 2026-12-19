(()=>{
 const q=new URLSearchParams(location.search);if(document.documentElement.dataset.bringnessEdition==='download'||q.get('edition')==='download'||q.get('desktop')==='1'||window.offlinePOS)return;
 const token=()=>localStorage.getItem('bringness-pos-token'),rid=()=>document.getElementById('restaurant')?.value;
 function context(){return {token:token(),rid:rid()};}
 const current=c=>c.token===token()&&c.rid===rid();
 async function api(path,c,body){if(!current(c))throw Error('Anmeldung oder Betrieb geändert.');const r=await fetch('/api/v1'+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+c.token,...(body?{'content-type':'application/json'}:{})},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});if(!current(c))throw Error('Anmeldung oder Betrieb geändert.');const j=await r.json();if(!r.ok)throw Error(j.error||'E-Rechnung nicht verfügbar.');return j;}
 window.bnMountEInvoice=async(host,id,number)=>{
  const c=context(),area=document.createElement('section');area.className='modulecard';area.innerHTML='<h3>XRechnung</h3><p>Strukturierte XML zur vorhandenen Firmenrechnung. Rechnungsnummer, Positionen und Beträge bleiben erhalten. Nach erfolgreicher offizieller Prüfung wird die Datei unveränderlich gespeichert.</p><p data-status role="status">Rechnungsstand wird geladen…</p>';
  host.append(area);const status=area.querySelector('[data-status]');let busy=false;
  const valid=()=>area.isConnected&&current(c);
  async function showDownload(meta){
   if(meta.receiptId!==id||meta.archived!==true)throw Error('E-Rechnung nicht eindeutig zugeordnet.');
   area.querySelector('form')?.remove();const b=document.createElement('button');b.type='button';b.textContent='Gespeicherte XRechnung herunterladen';
   b.onclick=async()=>{if(busy||!valid())return;busy=true;b.disabled=true;try{
    const r=await fetch('/api/v1/trade/e-invoices/'+encodeURIComponent(id)+'/xml',{headers:{authorization:'Bearer '+c.token},cache:'no-store'});if(!valid())return;if(!r.ok){const j=await r.json();throw Error(j.error||'Download fehlgeschlagen.');}if(!/^application\/xml/.test(r.headers.get('content-type')||''))throw Error('Server hat keine XML-Rechnung geliefert.');const blob=await r.blob();if(!valid())return;const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='XRechnung-'+String(number).replace(/[^A-Za-z0-9_.-]/g,'_')+'.xml';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
   }catch(e){if(valid())status.textContent=e.message;}finally{busy=false;if(valid())b.disabled=false;}};
   area.append(b);status.textContent='Offiziell geprüft und gespeichert. Diese Datei ist eine Darstellung derselben Rechnung; es wurde kein neuer Verkauf gebucht.';
  }
  try{
   const meta=await api('/trade/e-invoices/'+encodeURIComponent(id),c);if(!valid())return;if(meta.receiptId!==id||meta.number!==number)throw Error('Rechnung nicht eindeutig zugeordnet.');if(meta.archived)return await showDownload(meta);
   const form=document.createElement('form');
   for(const [name,label,type,max] of [['buyerReference','Käuferreferenz / Bestellreferenz des Empfängers','text',100],['buyerEmail','E-Mail des Empfängers (elektronische Adresse)','email',254],['sellerContact','Kontaktname des Rechnungsstellers','text',200],['sellerPhone','Telefon des Rechnungsstellers','tel',60],['sellerEmail','E-Mail des Rechnungsstellers','email',254]]){
    const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');input.name=name;input.type=type;input.required=true;input.maxLength=max;input.value=meta.defaults?.[name]||'';if(input.value&&name!=='buyerReference')input.readOnly=true;l.append(input);form.append(l);
   }
   const l=document.createElement('label'),country=document.createElement('input');country.type='checkbox';country.required=true;l.append(country,document.createTextNode(' Rechnungssteller und Empfänger sind Unternehmen in Deutschland.'));form.append(l);
   const submit=document.createElement('button');submit.type='submit';submit.textContent='XRechnung prüfen und dauerhaft speichern';form.append(submit);area.append(form);
   status.textContent='Ergänzende Angaben prüfen. Unterstützt: bereits bezahlte deutsche Firmenrechnungen mit 7 % oder 19 % Umsatzsteuer.';
   form.onsubmit=async e=>{e.preventDefault();if(busy||!valid()||!form.reportValidity())return;busy=true;submit.disabled=true;status.textContent='Offizielle XRechnungsprüfung läuft…';const body={sellerCountry:'DE'};for(const input of form.querySelectorAll('input[name]'))body[input.name]=input.value.trim();
    try{const saved=await api('/trade/e-invoices/'+encodeURIComponent(id),c,body);if(valid())await showDownload(saved);}catch(e){if(valid())status.textContent=e.message+' Bei einer unterbrochenen Antwort den Rechnungsstand erneut laden.';}finally{busy=false;if(valid())submit.disabled=false;}
   };
  }catch(e){if(valid())status.textContent=e.message;}
 };
 function mount(){
  const host=document.getElementById('moduleBody');if(document.body.dataset.posView!=='einstellungen'||!host||host.querySelector('#einvoiceSettings'))return;
  const card=document.createElement('div');card.className='modulecard';card.id='einvoiceSettings';card.dataset.settingsGroup='finance';card.innerHTML='<h3>E-Rechnungen – XRechnung</h3><p>Gespeicherte Firmenrechnung suchen und als geprüfte XML speichern oder herunterladen. PDF-Rechnungen bleiben verfügbar.</p><label>Rechnungsnummer <input type="search" data-search maxlength="80" placeholder="HR-2026-000001"></label> <button type="button" data-find>Rechnung suchen</button><p data-status role="status"></p><div data-results></div>';
  const search=card.querySelector('[data-search]'),status=card.querySelector('[data-status]'),results=card.querySelector('[data-results]'),button=card.querySelector('[data-find]');let epoch=0;
  const reset=()=>{epoch++;button.disabled=false;results.replaceChildren();status.textContent='Bitte Rechnung erneut suchen.';};document.getElementById('restaurant')?.addEventListener('change',reset);addEventListener('storage',reset);search.addEventListener('input',reset);
  const find=async()=>{const c=context(),query=search.value.trim(),run=++epoch;if(!query){results.replaceChildren();status.textContent='Bitte eine Rechnungsnummer eingeben.';return;}button.disabled=true;try{const data=await api('/trade/invoices?'+new URLSearchParams({restaurantId:c.rid,q:query}),c);if(!card.isConnected||!current(c)||run!==epoch)return;results.replaceChildren();status.textContent=data.invoices.length?'Rechnung auswählen.':'Keine eigene Firmenrechnung gefunden.';for(const invoice of data.invoices){const b=document.createElement('button');b.type='button';b.textContent=invoice.receipt_number;b.onclick=()=>{if(!current(c)||run!==epoch)return;const d=document.createElement('dialog'),close=document.createElement('button');close.type='button';close.textContent='Schließen';close.onclick=()=>d.close();d.append(close);card.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();void window.bnMountEInvoice(d,invoice.id,invoice.receipt_number);};results.append(b);}}catch(e){if(current(c)&&run===epoch)status.textContent=e.message;}finally{if(run===epoch)button.disabled=false;}};
  button.onclick=find;search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void find();}};host.append(card);window.bnGroupPosSettings?.(host);
 }
 new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});mount();
})();
