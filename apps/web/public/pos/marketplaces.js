(() => {
  const query = new URLSearchParams(location.search);
  if (document.documentElement.dataset.bringnessEdition === 'download' || query.get('desktop') === '1' || query.get('edition') === 'download' || window.offlinePOS) return;
  // Only a successful provider read proves order access. Configuration, a portal
  // visit or an order header never proves listing/stock/payment readiness.
  const providers = Object.freeze([
    Object.freeze({id:'amazon', name:'Amazon', portal:'https://sellercentral.amazon.de/'}),
    Object.freeze({id:'otto', name:'OTTO', portal:'https://portal.otto.market/'}),     Object.freeze({id:'kaufland', name:'Kaufland', portal:'https://www.kaufland.de/seller/'}),     Object.freeze({id:'tiktok', name:'TikTok Shop', portal:'https://seller-de.tiktok.com/'}),     Object.freeze({id:'aliexpress', name:'AliExpress', portal:'https://seller.aliexpress.com/'}),     Object.freeze({id:'ebay', name:'eBay', portal:'https://www.ebay.de/sh/ovw'}), Object.freeze({id:'etsy', name:'Etsy', portal:'https://www.etsy.com/your/shops/me/dashboard'})
  ]);

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  const session=()=>{try{return localStorage.getItem('bringness-pos-token')||'';}catch{return '';}};
  const restaurant=()=>document.getElementById('restaurant')?.value||'';
  function addConnectionControls(details,provider,status,container=details) {
    status.setAttribute('role','status');if(provider.id!=='amazon'&&provider.id!=='otto'){status.textContent=provider.id==='etsy'?'Etsy: Schnittstelle vorbereitet, noch nicht verbunden. Für den Sync werden ein Händlerkonto und die Etsy-API-OAuth-Freigabe von Ahmet/Yilmaz benötigt.':provider.name+': Schnittstelle vorbereitet. Händlerkonto verbinden, dann Bestellungen und Bestand synchronisieren.';const a=element('a',provider.name+' Händlerportal öffnen →');a.href=provider.portal;a.target='_blank';a.rel='noopener';container.append(a);return;}
    const load=element('button','Verbindungsstatus laden');load.type='button';load.dataset.marketplaceAction='status';
    const check=element('button','Verbindung prüfen');check.type='button';check.disabled=true;check.dataset.marketplaceAction='check';
    const sinceLabel=element('label','Bestellungen ab (Datum, UTC) '),since=element('input');
    since.type='date';since.value=new Date(Date.now()-7*86400000).toISOString().slice(0,10);sinceLabel.append(since);
    const start=element('button','Bestellungen abrufen');start.type='button';start.disabled=true;start.dataset.marketplaceAction='import';
    const next=element('button','Nächste Seite abrufen');next.type='button';next.hidden=true;
    const retry=element('button','Offenen Abruf erneut prüfen');retry.type='button';retry.hidden=true;
    const output=element('div');output.dataset.marketplaceOrders='true';
    container.append(load,check,sinceLabel,start,next,retry,element('p','Der Abruf speichert zunächst Bestellnummer und Lieferstatus. Artikelzuordnung, Inserierung sowie Umsatz-, Zahlungs- und Lagerbuchungen sind noch nicht verfügbar.'),output);
    let version=0,configured=false,runId=null,pending=null,busy=false,lastContext='';
    const context=()=>session()+'|'+restaurant()+'|'+document.body.dataset.posView;
    const clear=()=>{++version;configured=false;runId=null;pending=null;busy=false;output.replaceChildren();status.textContent='Verbindungsstatus bitte neu laden.';buttons();};
    function buttons() {
      load.disabled=busy||!!pending;check.disabled=busy||!configured||!!pending;start.disabled=busy||!configured||!!pending;
      since.disabled=busy||!!pending;next.hidden=!runId||!!pending;next.disabled=busy;
      retry.hidden=!pending;retry.disabled=busy;
    }
    function orders(rows,more) {
      output.replaceChildren(element('h3','Abgerufene Bestellungen · noch nicht gebucht'));
      if(!rows.length)output.append(element('p','Noch keine Bestellköpfe abgerufen.'));
      else {
        const list=element('ul');
        for(const row of rows)list.append(element('li',row.externalId+' · Lieferstatus: '+row.fulfillment+' · '+row.itemCount+' Positionen'));
        output.append(list);
      }
      if(more)output.append(element('p','Hier werden die letzten 50 gespeicherten Bestellköpfe gezeigt.'));
    }
    async function request(action,replay=false) {
      if(busy)return;
      const captured=context();
      if(lastContext&&lastContext!==captured) {
        clear();lastContext=captured;
        if(action!=='status'){status.textContent='Betrieb oder Anmeldung wurde gewechselt. Bitte zuerst den Verbindungsstatus neu laden.';return;}
      }
      const account=session(),rid=restaurant(),id=++version;
      if(!account||!rid){status.textContent='Bitte anmelden und einen Betrieb auswählen.';return;}
      lastContext=captured;busy=true;buttons();
      const valid=()=>id===version&&details.isConnected&&details.open&&context()===captured;
      try {
        if(!await window.ensurePersonnelAccess?.()||!valid())return;
        status.textContent='Marktplatz wird abgefragt…';
        let payload=null;
        if(action!=='status') {
          if(!replay) {
            if(pending)throw Error('Bitte den offenen Abruf zuerst erneut prüfen.');
            if(action==='import'&&!runId&&!/^\d{4}-\d\d-\d\d$/.test(since.value))throw Error('Bitte ein Abrufdatum auswählen.');
            payload={restaurantId:rid,requestId:crypto.randomUUID(),...(action==='import'?(runId?{runId}:{since:since.value+'T00:00:00.000Z'}):{})};
            pending={action,payload};
          } else {action=pending.action;payload=pending.payload;}
        }
        const response=await fetch('/api/v1/pos/marketplaces'+(action==='status'?'?restaurantId='+encodeURIComponent(rid):'/'+provider.id+'/'+action),{
          method:action==='status'?'GET':'POST',headers:{authorization:'Bearer '+account,...(payload?{'content-type':'application/json'}:{})},
          ...(payload?{body:JSON.stringify(payload)}:{}),cache:'no-store'});
        const data=await response.json();
        if(!valid())return;
        if(!response.ok) {
          if(response.status<500||data.code!=='REQUEST')pending=null;
          if(response.status===401||response.status===403) {configured=false;output.replaceChildren();}
          throw Error((data.error||'Marktplatzabfrage fehlgeschlagen.')+(data.responsibility==='merchant'?' Zuständig: Händler / Plattformkonto.':data.responsibility==='bringness'?' Zuständig: Bringness-Anbindung.':''));
        }
        if(data.restaurantId!==rid||action!=='status'&&data.provider!==provider.id)throw Error('Betrieb oder Plattform stimmen nicht überein. Bitte neu laden.');
        pending=null;
        if(action==='status') {
          const channel=data.channels.find(c=>c.provider===provider.id);
          if(!channel)throw Error('Die Plattformantwort fehlt.');
          configured=channel.configured;
          status.textContent=configured?'Verbindung eingerichtet ('+(channel.mode==='live'?'Live':'Sandbox')+'). Den tatsächlichen Zugriff bitte mit „Verbindung prüfen“ testen.':'Noch nicht eingerichtet. Die Bringness-App muss bei der Plattform registriert und vom Händler autorisiert sein.';
          orders(channel.orders,channel.moreOrders);
        } else if(action==='check')status.textContent='Bestellzugriff zuletzt erfolgreich geprüft ('+(data.mode==='live'?'Live':'Sandbox')+'). Inserierung und Buchungen sind noch nicht freigegeben.';
        else {
          runId=data.more?data.runId:null;
          status.textContent=(data.mode==='live'?'Live':'Sandbox')+' · '+data.received+' Bestellköpfe verarbeitet · Seite '+data.page+(data.more?' · Weitere Seite vorhanden.':' · Abruf abgeschlossen.')+' Noch keine Umsatz- oder Lagerbuchung.';
          output.replaceChildren(element('p','Gespeicherte Bestellungen über „Verbindungsstatus laden“ anzeigen.'));
        }
        return true;
      } catch(error) {if(valid())status.textContent=pending?'Die Abrufbestätigung fehlt. Mit „Offenen Abruf erneut prüfen“ denselben Vorgang abgleichen.':error.message;return false;}
      finally {if(id===version){busy=false;buttons();}}
    }
    details.closest('[data-pos-marketplace]').bnMarketplaceCheck=async()=>{container.open=true;return request('check');};
    load.onclick=()=>request('status');check.onclick=()=>request('check');start.onclick=()=>{runId=null;request('import');};
    next.onclick=()=>request('import');retry.onclick=()=>request(pending?.action,true);
    since.onchange=()=>{runId=null;buttons();};
    details.addEventListener('toggle',()=>{if(!details.open)clear();});
    const guard=setInterval(()=>{
      if(!details.isConnected){clearInterval(guard);return;}
      if(lastContext&&context()!==lastContext){clear();lastContext=context();}
    },250);
  }

  window.bnRenderPosMarketplaces = area => {
    if (!area || document.body.dataset.posView !== 'einstellungen') return;
    for (const provider of providers) {
      if (area.querySelector('[data-pos-marketplace="'+provider.id+'"]')) continue;
      const card = element('section');
      card.className = 'modulecard';
      card.dataset.settingsGroup = 'marketplaces';
      card.dataset.posMarketplace = provider.id;
      const details = element('details');
      details.append(element('summary', provider.name));
      details.append(element('p','Richten Sie Ihr Händlerkonto mit unserer Schritt-für-Schritt-Hilfe ein und prüfen Sie anschließend die Verbindung.'));
      card.append(details);
      const setup=window.bnRenderPosMarketplaceSetup?.(card,provider);
      if(setup)details.append(setup);
      const link=element('a',provider.name+'-Händlerportal öffnen');link.href=provider.portal;link.target='_blank';link.rel='noopener noreferrer';details.append(link);
      const operations=element('details');operations.className='marketplace-operations';operations.append(element('summary','Verbindung und Bestellabruf'));
      const status=element('p','Kontoverbindung: Status noch nicht geladen. Ein Besuch im Händlerportal bestätigt keine Verbindung zu Bringness.');
      status.id='marketplace-'+provider.id+'-status';status.dataset.marketplaceTechnicalStatus='true';
      const publish=element('button','Artikel auswählen und inserieren');publish.type='button';publish.disabled=true;publish.dataset.marketplacePublish='true';publish.setAttribute('aria-describedby',status.id);
      operations.append(status);
      addConnectionControls(details,provider,status,operations);
      operations.append(publish);
      details.append(operations);
      area.append(card);
    }
  };
})();
