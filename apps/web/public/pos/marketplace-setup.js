(() => {
  const q=new URLSearchParams(location.search);
  if(document.documentElement.dataset.bringnessEdition==='download'||q.get('desktop')==='1'||q.get('edition')==='download'||window.offlinePOS)return;
  const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
  const session=()=>{try{return localStorage.getItem('bringness-pos-token')||'';}catch{return '';}};
  const context=()=>session()+'|'+(document.getElementById('restaurant')?.value||'')+'|'+document.body.dataset.posView;
  const names=['Konto wählen','Unterlagen','Konto & Freigabe','Versand & Auszahlung','Verbindung'];
  const links={amazon:{register:'https://sell.amazon.de/online-verkaufen/registrierungsleitfaden?mons_sel_locale=de_DE',criteria:'https://sell.amazon.de/online-verkaufen/registrierungsleitfaden?mons_sel_locale=de_DE'},
    otto:{register:'https://www.otto.market/de/registrierungsformular.html',criteria:'https://www.otto.market/de/checkliste.html'}};
  function link(label,url){const n=el('a',label);n.href=url;n.target='_blank';n.rel='noopener noreferrer';return n;}
  function button(label,fn){const n=el('button',label);n.type='button';n.onclick=fn;return n;}

  window.bnRenderPosMarketplaceSetup=(card,provider)=>{
    const root=el('section');root.className='marketplace-setup';root.dataset.marketplaceSetup=provider.id;
    const entry=button('Konto einrichten / fortsetzen',()=>load());entry.dataset.setupOpen='true';entry.className='marketplace-primary';
    const badge=el('p','Einrichtungsstand noch nicht geladen');badge.className='marketplace-state';
    const body=el('div');body.hidden=true;
    const status=el('p');status.setAttribute('role','status');status.dataset.setupStatus='true';
    const hint=el('p');hint.className='marketplace-next';hint.dataset.setupNext='true';
    const nav=el('ol');nav.className='marketplace-steps';
    const pane=el('div');pane.className='marketplace-step';
    const actions=el('div');actions.className='marketplace-actions';
    const save=button('Fortschritt speichern',()=>persist()),reload=button('Gespeicherten Stand neu laden',()=>load()),retry=button('Speichern erneut prüfen',()=>persist(true));
    save.dataset.setupSave='true';reload.dataset.setupReload='true';retry.dataset.setupRetry='true';retry.hidden=true;
    const back=button('Zurück',()=>go(step-1)),next=button('Speichern und weiter',async()=>{if(await persist())go(step===0&&draft.accountKind==='existing'?2:Math.min(4,step+1));});
    back.dataset.setupBack='true';next.dataset.setupNextButton='true';next.className='marketplace-primary';
    actions.append(back,save,next,retry,reload);
    body.append(hint,nav,pane,actions,status,el('p','Hier speichern wir Ihren Vorbereitungsstand. Dokumente, Bankdaten und Passwörter bleiben beim Anbieter.'));
    root.append(entry,badge,body);
    let dto=null,draft=null,step=0,epoch=0,activeContext='',busy=false,pending=null;
    const valid=(id,c)=>id===epoch&&card.isConnected&&!body.hidden&&card.querySelector('details').open&&activeContext===c&&context()===c&&document.body.dataset.posView==='einstellungen';
    function clear(){++epoch;dto=null;draft=null;pending=null;busy=false;pane.replaceChildren();nav.replaceChildren();hint.textContent='';status.textContent='';badge.textContent='Einrichtungsstand bitte neu laden';entry.hidden=false;body.hidden=true;controls();}
    function controls(){
      entry.disabled=busy||!!pending;save.disabled=busy||!dto||!!pending;back.disabled=busy||!dto||step===0||!!pending;
      next.disabled=busy||!dto||step===4||!!pending||step===0&&draft?.accountKind==='undecided';reload.disabled=busy||!!pending;retry.hidden=!pending;retry.disabled=busy;
      for(const n of body.querySelectorAll('input,select,[data-step-index]'))n.disabled=busy||!!pending;
      const test=pane.querySelector('[data-setup-check]');if(test)test.disabled=busy||!!pending||!dto?.connection.configured;
    }
    const changed=()=>{status.textContent='Noch nicht gespeichert. „Fortschritt speichern“ oder „Speichern und weiter“ wählen.';controls();};
    function select(key,label,options){
      const wrapper=el('label',label),n=el('select');n.name=key;
      for(const [value,title]of options){const o=el('option',title);o.value=value;n.append(o);}
      n.value=draft[key];n.onchange=()=>{draft[key]=n.value;changed();};wrapper.append(n);return wrapper;
    }
    function check(key,label){const wrapper=el('label'),n=el('input');n.type='checkbox';n.name=key;n.checked=draft[key];n.onchange=()=>{draft[key]=n.checked;changed();};wrapper.className='marketplace-check';wrapper.append(n,el('span',label));return wrapper;}
    function list(items){const n=el('ul');for(const item of items)n.append(el('li',item));return n;}
    function draw(){
      nav.replaceChildren();pane.replaceChildren();
      if(!dto)return;
      entry.hidden=true;next.hidden=step===4;
      hint.textContent=dto.progress.message;
      badge.textContent=dto.progress.orderReadVerified?'Bestellzugriff geprüft · '+(dto.connection.mode==='live'?'Live':'Sandbox'):
        ['submitted','review'].includes(dto.answers.accountStage)?'Kontoprüfung läuft · Ihre Angabe':dto.answers.accountStage==='approved'?'Kontofreigabe erfasst · Ihre Angabe':'Einrichtung offen';
      for(let i=0;i<names.length;i++) {
        const li=el('li'),b=button((i+1)+'. '+names[i],()=>go(i));b.dataset.stepIndex=String(i);b.setAttribute('aria-current',i===step?'step':'false');
        const s=dto.progress.steps[i].status;
        li.append(b,el('small',s==='verified'?'Technisch geprüft':s==='reported'?'Ihre Angabe erfasst':s==='waiting'?'Plattformprüfung läuft':s==='optional'?'Bei vorhandenem Konto optional':'Offen'));nav.append(li);
      }
      pane.append(el('h3',(step+1)+'. '+names[step]));
      if(step===0) {
        pane.append(el('p','Wir helfen Ihnen bei der Vorbereitung und zeigen den nächsten Schritt. Ein vorhandenes Händlerkonto wird weiterverwendet.'),
          select('accountKind','Ihr Händlerkonto',[['undecided','Bitte auswählen'],['new','Ich möchte ein Konto eröffnen'],['existing','Ich habe bereits ein Händlerkonto']]),
          el('p','Die Plattform entscheidet über Zulassung, Gebühren und Kontofreigabe. Ein Portalbesuch allein verbindet Ihr Konto noch nicht mit Bringness.'));
      } else if(step===1) {
        pane.append(el('p',provider.id==='amazon'?'Halten Sie die Angaben zu Unternehmen und Ansprechpartner, Identitäts- und Adressnachweise sowie die bei Amazon angeforderten Zahlungsangaben bereit.':'Prüfen Sie zuerst die aktuellen Händler- und Sortimentskriterien bei OTTO. Bereiten Sie Unternehmens- und Steuerangaben sowie die angeforderten Nachweise vor.'),
          link('Aktuelle Voraussetzungen beim Anbieter prüfen',links[provider.id].criteria),
          check('businessReady','Unternehmensangaben und benötigte Nachweise liegen mir vor.'),
          check('identityReady','Identitäts- und Adressnachweise für die angefragten Personen liegen mir vor.'),
          check('criteriaReviewed','Ich habe die aktuellen Voraussetzungen und Gebühren beim Anbieter geprüft.'));
        if(dto.company) {
          const company=el('details');company.append(el('summary','Vorhandene Firmendaten aus Bringness anzeigen'));
          const text=[dto.company.name,dto.company.street,[dto.company.postalCode,dto.company.city].filter(Boolean).join(' '),dto.company.country].filter(Boolean).join('\n');
          const preview=el('pre',text||'In Bringness sind noch keine Firmendaten hinterlegt.');company.append(preview);
          company.append(button('Firmendaten kopieren',async()=>{
            const c=context(),id=epoch;if(!valid(id,c))return;
            try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(text);if(valid(id,c))status.textContent='Firmendaten kopiert. Bitte vor der Übernahme beim Anbieter prüfen.';}
            catch{if(valid(id,c)){const field=el('textarea');field.readOnly=true;field.value=text;field.setAttribute('aria-label','Firmendaten zum manuellen Kopieren');company.append(field);field.focus();field.select();status.textContent='Bitte die angezeigten Firmendaten manuell kopieren.';}}
          }));pane.append(company);
        } else pane.append(el('p','Firmendaten können Sie in Bringness unter Lizenz & Abo vervollständigen. Es werden keine Daten automatisch an die Plattform übertragen.'));
      } else if(step===2) {
        pane.append(link(provider.id==='amazon'?'Amazon-Anleitung und Registrierung öffnen':'Bei OTTO als Verkäufer bewerben',links[provider.id].register),
          link('Vorhandenes Händlerkonto öffnen',provider.portal),
          el('p','Füllen Sie die Registrierung direkt beim Anbieter aus. Tarif, Nachweise und Bedingungen bestätigen Sie dort selbst.'),
          select('accountStage','Stand im Händlerportal (Ihre Angabe)',[['not_started','Noch nicht angemeldet'],['submitted','Anmeldung eingereicht'],['review','Konto wird geprüft'],['action_required','Die Plattform fordert eine Klärung'],['approved','Konto ist laut Händlerportal freigeschaltet']]),
          el('p','Der hier gespeicherte Kontostand ist Ihre Angabe. Über die Zulassung entscheidet die Plattform.'));
        const help=el('details');help.append(el('summary','Hilfe bei Prüfung oder Rückfragen'),el('p','Öffnen Sie die Meldung im Händlerportal. Ergänzen Sie dort angeforderte Angaben und prüfen Sie, ob diese mit Ihren Unternehmensunterlagen übereinstimmen. Bei Kontofragen hilft der Plattform-Support; bei Fehlern der Bringness-Verbindung hilft Bringness.'));pane.append(help);
      } else if(step===3) {
        pane.append(el('p',provider.id==='amazon'?'Wählen Sie bei Amazon die passende Versandabwicklung und prüfen Sie Versand-, Retouren- und Auszahlungsangaben.':'Prüfen Sie die Versand- und Retourenanforderungen Ihres Sortiments sowie den Kundenservice und Ihre Auszahlungseinstellungen bei OTTO.'),
          link('Einstellungen im Händlerportal öffnen',provider.portal),
          check('payoutReady','Mein Auszahlungskonto ist laut Händlerportal eingerichtet und geprüft.'),
          check('shippingReady','Versandabwicklung und Lieferangaben sind im Händlerportal eingerichtet.'),
          check('returnsReady','Rücksendeadresse und Retourenabwicklung sind im Händlerportal eingerichtet.'),
          el('p','Diese Angaben bestätigen nur Ihre Vorbereitung im Händlerportal. Bank- und Kartendaten werden hier nicht erfasst.'));
      } else {
        const connection=dto.connection;
        pane.append(el('p',connection.configured?'Technische Verbindung vorhanden · '+(connection.mode==='live'?'Live':'Sandbox')+'. Ein aktueller Zugriffstest ist erforderlich.':'Technische Verbindung noch nicht freigeschaltet. Die Kontovorbereitung können Sie trotzdem speichern und fortsetzen.'));
        if(connection.proof)pane.append(el('p','Letzter erfolgreicher Bestellzugriff: '+new Date(connection.proof.checkedAt).toLocaleString('de-DE')+(connection.proof.fresh?'':' · Bitte erneut prüfen.')));
        const test=button('Bestellzugriff prüfen',async()=>{
          if(!await persist())return;
          const captured=activeContext,id=epoch;busy=true;controls();
          try {
            // Reuse the protected controller and its durable retry identity.
            const ok=await card.bnMarketplaceCheck?.();
            if(!valid(id,captured))return;
            busy=false;
            if(ok)await load();
            else {dto.connection.proof=null;dto.progress.orderReadVerified=false;dto.progress.steps[4].status='open';draw();status.textContent='Der Bestellzugriff wurde nicht bestätigt. Bitte die Meldung unter „Verbindung und Bestellabruf“ prüfen.';}
          } finally {if(id===epoch){busy=false;controls();}}
        });test.dataset.setupCheck='true';test.disabled=!connection.configured||busy;pane.append(test);
        pane.append(el('p','Kontovorbereitung und Bestellzugriff sind getrennte Schritte. Artikelzuordnung, Inserierung sowie Lager-, Umsatz- und Zahlungsabgleich folgen als eigene Funktionen.'));
      }
      controls();
      const test=pane.querySelector('[data-setup-check]');if(test)test.disabled=busy||!!pending||!dto.connection.configured;
    }
    function go(index){if(busy||pending||!dto||index<0||index>4)return;step=index;draw();pane.querySelector('h3').tabIndex=-1;pane.querySelector('h3').focus();}
    function prepare(){
      const c=context();if(activeContext&&activeContext!==c)clear();
      activeContext=c;body.hidden=false;return c;
    }
    async function load(){
      if(busy||pending)return;
      const c=prepare(),id=++epoch,rid=document.getElementById('restaurant')?.value,token=session();
      if(!token||!rid){status.textContent='Bitte anmelden und einen Betrieb auswählen.';return;}
      busy=true;controls();
      try {
        if(!await window.ensurePersonnelAccess?.()||!valid(id,c))return;
        status.textContent='Einrichtungsstand wird geladen…';
        const r=await fetch('/api/v1/pos/marketplaces/'+provider.id+'/setup?restaurantId='+encodeURIComponent(rid),{headers:{authorization:'Bearer '+token},cache:'no-store'}),data=await r.json();
        if(!valid(id,c))return;if(!r.ok)throw Error(data.error||'Einrichtung konnte nicht geladen werden.');
        if(data.restaurantId!==rid||data.provider!==provider.id)throw Error('Betrieb oder Plattform stimmen nicht überein.');
        dto=data;draft={...data.answers};step=data.progress.nextStep;status.textContent='Gespeicherter Stand geladen. Angaben zum Konto stammen von Ihnen.';draw();
      } catch(error){if(valid(id,c)){dto=null;draft=null;pane.replaceChildren();nav.replaceChildren();hint.textContent='';status.textContent=error.message;}}
      finally{if(id===epoch){busy=false;controls();}}
    }
    async function persist(replay=false){
      if(busy||!dto)return false;
      if(context()!==activeContext){clear();status.textContent='Betrieb oder Anmeldung wurde gewechselt. Bitte neu laden.';return false;}
      const c=activeContext,id=++epoch,rid=dto.restaurantId,token=session();busy=true;controls();
      try {
        if(!await window.ensurePersonnelAccess?.()||!valid(id,c))return false;
        if(!replay)pending={restaurantId:rid,requestId:crypto.randomUUID(),expectedRevision:dto.revision,answers:{...draft}};
        if(!pending)return false;
        const r=await fetch('/api/v1/pos/marketplaces/'+provider.id+'/setup',{method:'PUT',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(pending),cache:'no-store'}),data=await r.json();
        if(!valid(id,c))return false;
        if(!r.ok){if(r.status<500)pending=null;if(r.status===401||r.status===403){dto=null;draft=null;pane.replaceChildren();nav.replaceChildren();hint.textContent='';badge.textContent='Einrichtung bitte erneut freigeben';}throw Error(data.error||'Speichern konnte nicht bestätigt werden.');}
        if(data.restaurantId!==rid||data.provider!==provider.id)throw Error('Betrieb oder Plattform stimmen nicht überein.');
        pending=null;dto=data;draft={...data.answers};status.textContent=data.acknowledgedRevision!==null&&data.acknowledgedRevision<data.revision?'Speicherung bestätigt. Angezeigt wird der inzwischen neuere gespeicherte Stand.':'Fortschritt gespeichert. Die Verbindung wird dadurch nicht freigeschaltet.';draw();return true;
      }catch(error){if(valid(id,c))status.textContent=pending?'Die Speicherbestätigung fehlt. Mit „Speichern erneut prüfen“ denselben Vorgang abgleichen.':error.message;return false;}
      finally{if(id===epoch){busy=false;controls();}}
    }
    card.querySelector('details').addEventListener('toggle',()=>{if(!card.querySelector('details').open)clear();});
    const guard=setInterval(()=>{if(!card.isConnected){clearInterval(guard);return;}if(activeContext&&activeContext!==context()){clear();activeContext=context();}
      else if(dto?.connection.proof?.fresh&&Date.now()>=Date.parse(dto.connection.proof.checkedAt)+15*60000){
        dto.connection.proof.fresh=false;dto.progress.orderReadVerified=false;dto.progress.steps[4].status='open';
        if(dto.progress.preparationReported)dto.progress.message='Der letzte Bestellzugriff liegt länger als 15 Minuten zurück. Bitte erneut prüfen.';
        draw();
      }},250);
    card.addEventListener('change',()=>{if(activeContext&&activeContext!==context())clear();});
    return root;
  };
})();
