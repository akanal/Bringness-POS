(()=>{
 const query=new URLSearchParams(location.search);
 if(document.documentElement.dataset.bringnessEdition==='download'||query.get('desktop')==='1'||query.get('edition')==='download'||window.offlinePOS)return;
 const token=()=>localStorage.getItem('bringness-pos-token');
 const day=d=>d.toLocaleDateString('sv-SE');
 function mount(){
  const area=document.getElementById('moduleBody');
  if(document.body.dataset.posView!=='einstellungen'||!area||area.querySelector('#dsfinvkSettings'))return;
  const card=document.createElement('div');card.className='modulecard';card.id='dsfinvkSettings';card.dataset.settingsGroup='finance';
  card.innerHTML='<h3>Steuerberater & Finanzamt – DSFinV-K</h3><p>Kassendaten als DSFinV-K-2.4-ZIP für eine Prüfung bereitstellen. Keine automatische Übermittlung ans Finanzamt.</p><p>Zeitraum nach Kassenabschlussdatum (Europe/Berlin).</p><label>Von <input type="date" data-from aria-label="DSFinV-K von"></label> <label>Bis <input type="date" data-to aria-label="DSFinV-K bis"></label><p><button type="button" data-check>Daten prüfen</button> <button type="button" data-export disabled>DSFinV-K als ZIP herunterladen</button></p><p data-status role="status" aria-live="polite">Bitte den gewünschten Zeitraum prüfen.</p><ul data-blockers></ul>';
  const from=card.querySelector('[data-from]'),to=card.querySelector('[data-to]'),check=card.querySelector('[data-check]'),download=card.querySelector('[data-export]'),status=card.querySelector('[data-status]'),blockers=card.querySelector('[data-blockers]');
  const now=new Date();from.value=day(new Date(now.getFullYear(),now.getMonth(),1));to.value=day(now);
  let revision=0,request=0,approved=null;
  const context=()=>({token:token(),rid:document.getElementById('restaurant')?.value,from:from.value,to:to.value,revision});
  const same=c=>card.isConnected&&document.body.dataset.posView==='einstellungen'&&JSON.stringify(c)===JSON.stringify(context());
  const reset=()=>{revision++;approved=null;download.disabled=true;check.disabled=false;blockers.replaceChildren();status.textContent='Betrieb, Zeitraum oder Anmeldung geändert. Bitte erneut prüfen.';};
  from.addEventListener('input',reset);to.addEventListener('input',reset);from.addEventListener('change',reset);to.addEventListener('change',reset);
  document.getElementById('restaurant')?.addEventListener('change',reset);
  addEventListener('storage',e=>{if(!e.key||e.key==='bringness-pos-token')reset();});
  async function response(action,c){
   if(!c.token||!c.rid||!c.from||!c.to||c.from>c.to)throw Error('Bitte Betrieb und gültigen Zeitraum auswählen.');
   const params=new URLSearchParams({restaurantId:c.rid,from:c.from,to:c.to});
   const r=await fetch('/api/v1/accountant/dsfinvk/'+action+'?'+params,{headers:{authorization:'Bearer '+c.token},cache:'no-store',credentials:'same-origin'});
   if(!same(c))throw Error('Auswahl oder Anmeldung geändert. Bitte erneut prüfen.');return r;
  }
  function show(data,c){
   if(data.restaurantId!==c.rid||data.from!==c.from||data.to!==c.to||data.version!=='2.4'||typeof data.ready!=='boolean'||!Array.isArray(data.blockers))throw Error('Exportdaten konnten nicht eindeutig zugeordnet werden.');
   blockers.replaceChildren(...data.blockers.map(b=>{const li=document.createElement('li');li.textContent=b.message;return li;}));
   approved=data.ready&&data.blockers.length===0?c:null;download.disabled=!approved;
   status.textContent=approved?'Datenprüfung bestanden. '+data.closingCount+' Kassenabschlüsse, '+data.receiptCount+' Belege. ZIP kann heruntergeladen werden.':'Export noch nicht vollständig möglich. Die folgenden Daten fehlen oder müssen geprüft werden:';
  }
  check.onclick=async()=>{
   const c=context(),run=++request;approved=null;download.disabled=true;check.disabled=true;blockers.replaceChildren();status.textContent='Abschlussdaten werden geprüft…';
   try{const r=await response('status',c),data=await r.json();if(!same(c)||run!==request)return;if(!r.ok)throw Error(data.error||'Datenprüfung fehlgeschlagen.');show(data,c);}
   catch(e){if(same(c)&&run===request)status.textContent=e.message;}
   finally{if(same(c)&&run===request)check.disabled=false;}
  };
  download.onclick=async()=>{
   const c=approved;if(!c||!same(c)){reset();return;}const run=++request;download.disabled=true;check.disabled=true;status.textContent='DSFinV-K-Paket wird erstellt und erneut geprüft…';
   try{
    const r=await response('export',c);
    if(!r.ok){const data=await r.json();if(!same(c)||run!==request)return;approved=null;if(Array.isArray(data.blockers))show(data,c);throw Error(data.error||'Export fehlgeschlagen.');}
    if(!/^application\/zip(?:;|$)/i.test(r.headers.get('content-type')||''))throw Error('Server hat kein ZIP-Exportpaket geliefert.');
    const blob=await r.blob();if(!same(c)||run!==request)return;if(!blob.size)throw Error('Exportpaket ist leer.');
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Bringness-DSFinV-K-'+c.from+'-'+c.to+'.zip';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    status.textContent='DSFinV-K-ZIP heruntergeladen. Keine Übermittlung ans Finanzamt erfolgt.';
   }catch(e){if(same(c)&&run===request){approved=null;status.textContent=e.message;}}
   finally{if(same(c)&&run===request){check.disabled=false;download.disabled=!approved;}}
  };
  area.append(card);window.bnGroupPosSettings?.(area);
 }
 new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});mount();
})();
