(() => {
  function text(tag,value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }
  function button(label,action) {
    const element = text('button',label);
    element.type = 'button';
    element.onclick = action;
    return element;
  }
  const euros = new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
  const priceTiers = [
    {retailValue:1190,price:390},
    {retailValue:1490,price:490},
    {retailValue:1790,price:590},
    {retailValue:2390,price:790},
    {retailValue:2990,price:990},
    {retailValue:3590,price:1190},
    {retailValue:4190,price:1390},
    {retailValue:4790,price:1590},
    {retailValue:5000,price:1650}
  ];
  function priceOptions(field) {
    return '<option value="">Bitte auswählen</option>' + priceTiers.map(tier =>
      `<option value="${tier[field]}">${euros.format(tier[field] / 100)}</option>`
    ).join('');
  }
  const time = new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'});

  async function open() {
    const restaurantId = document.getElementById('restaurant')?.value;
    const token = localStorage.getItem('bringness-pos-token');
    if (!restaurantId || !token) return;
    if (window.ensurePersonnelAccess && !await window.ensurePersonnelAccess()) return;
    const url = '/api/v1/pos/save-taste?restaurantId='+encodeURIComponent(restaurantId);
    const dialog = document.createElement('dialog');
    dialog.className = 'pos-delivery-dialog pos-save-taste-dialog';
    dialog.innerHTML = `
      <div class="pos-delivery-heading"><h2>Save &amp; Taste</h2><button type="button" aria-label="Schließen">×</button></div>
      <section data-delivery-mollie></section>
      <form>
        <p>Biete überschüssige Lebensmittel als Überraschungstüte zur Abholung an. Im isolierten Testbetrieb wird der Abholpreis vorgemerkt. Ein Scan simuliert die Abbuchung und bestätigt die Abholung.</p>
        <label>Titel <input name="title" required maxlength="100" placeholder="Überraschungstüte"></label>
        <label>Beschreibung und Hinweise für die Abholung <textarea name="details" required maxlength="1000" placeholder="z. B. Art der Lebensmittel und Allergenhinweise"></textarea></label>
        <label>Abholadresse <input name="address" required maxlength="220"></label>
        <label>Postleitzahl <input name="postcode" required inputmode="numeric" pattern="[0-9]{5}" maxlength="5"></label>
        <label>Regulärer Warenwert pro Tüte <select name="retailValue" required>${priceOptions('retailValue')}</select></label>
        <label>Abholpreis pro Tüte <select name="price" required>${priceOptions('price')}</select></label>
        <small>Wähle einen Betrag. Der passende zweite Betrag wird automatisch übernommen.</small>
        <p data-fee-preview></p>
        <p>Lege Tagesmenge und Zeiten für jedes Tagesangebot neu fest. Angebote wiederholen sich nicht automatisch.</p>
        <label>Tüten für diesen Tag <input name="quantity" type="number" min="1" max="200" required></label>
        <label>Bestellschluss (Datum und Uhrzeit) <input name="salesEnd" type="datetime-local" required></label>
        <label>Abholung ab (Ortszeit) <input name="start" type="datetime-local" required></label>
        <label>Abholung bis (Ortszeit) <input name="end" type="datetime-local" required></label>
        <button>Veröffentlichen</button>
      </form>
      <p role="status"></p>
      <h3>Angebote und Reservierungen</h3>
      <form data-pickup-scan>
        <label>Abholcode scannen oder eingeben
          <input name="code" required autocomplete="off" autocapitalize="characters" spellcheck="false" pattern="[A-Fa-f0-9]{12}" aria-describedby="save-taste-scan-hint">
        </label>
        <small id="save-taste-scan-hint">Verwende einen QR-Scanner mit Tastatureingabe. Ohne Scanner kannst du den Code eingeben oder den Eintrag in der Liste bestätigen.</small>
        <p data-scan-status role="status"></p>
        <button>Abholung bestätigen</button>
      </form>
      <button type="button" data-refresh>Aktualisieren</button>
      <section data-save-taste-offers></section>`;
    dialog.querySelector('.pos-delivery-heading button').onclick = () => dialog.close();
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
    const status = dialog.querySelector('[role=status]');
    const list = dialog.querySelector('[data-save-taste-offers]');
    const form = dialog.querySelector('form');

    const retailValue = form.elements.retailValue;
    const price = form.elements.price;
    const feePreview = form.querySelector('[data-fee-preview]');
    function updatePricePreview() {
      const cents = Number(price.value);
      const fee = Math.max(1,Math.round(cents*10/390));
      feePreview.textContent = cents
        ? `Pro Tüte: ${euros.format((cents - fee) / 100)} Händleranteil · ${euros.format(fee / 100)} Bringness-Anteil`
        : '';
    }
    function syncPrice(event) {
      const field = event.currentTarget;
      const tier = priceTiers.find(tier => tier[field.name] === Number(field.value));
      retailValue.value = tier?.retailValue ?? '';
      price.value = tier?.price ?? '';
      updatePricePreview();
    }
    retailValue.addEventListener('change',syncPrice);
    price.addEventListener('change',syncPrice);

    const connection = dialog.querySelector('[data-delivery-mollie]');
    const connectionUrl = '/api/v1/pos/delivery/mollie?restaurantId='+encodeURIComponent(restaurantId);
    async function connectionRequest(body) {
      const response = await fetch(connectionUrl, {
        headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      return result;
    }
    function connectionError(error) {
      connection.append(text('p',error.message || 'Mollie-Teststatus konnte nicht geladen werden.'));
    }
    async function refreshConnection() {
      const result = await connectionRequest();
      connection.replaceChildren(text('h3','Mollie-Testverbindung für den Lieferdienst')); connection.append(text('p','Modus: Test vor Live-Freigabe. Webhook-URL: '+location.origin+'/api/v1/delivery-portal/payment-notification'));
      if (!result.configured) {
        connection.append(text('p','BRG-PAY-01 – Online-Zahlung für diesen Betrieb noch nicht eingerichtet: Der Mollie-Testzugang ist serverseitig noch nicht eingerichtet. Nächster Schritt: Mollie-Konto des Betriebs hier per OAuth verbinden (kein API-Key nötig), Testzahlung prüfen, danach Live-Profil und Freigabe.'));
      } else if (result.status === 'verified') {
        connection.append(text('p','Mollie-Testprofil verifiziert: '+result.profileId));
        const availability = text('p','');
        connection.append(button('Kartenfreigabe im Mollie-Liveprofil anzeigen',async event=>{
          const control = event.currentTarget;
          control.disabled = true;
          availability.textContent = 'Wird geladen…';
          try {
            const {liveCardAvailable} = await connectionRequest({action:'live-card-availability'});
            availability.textContent = liveCardAvailable
              ? 'Mollie führt Kartenzahlung für dieses Profil als aktiv.'
              : 'Mollie führt Kartenzahlung für dieses Profil nicht als aktiv.';
          } catch(error) {
            availability.textContent = error.message || 'Kartenfreigabe konnte nicht gelesen werden.';
          } finally {
            control.disabled = false;
          }
        }),availability);
        const readiness=text('p','');
        connection.append(button('Live-Zahlungsempfang prüfen',async event=>{
          const control=event.currentTarget;control.disabled=true;readiness.textContent='Anbieterstatus wird gelesen…';
          try{
            const result=await connectionRequest({action:'live-payment-readiness'});
            const payment=result.canReceivePayments===true?'Zahlungsempfang vom Anbieter bestätigt':result.canReceivePayments===false?'Zahlungsempfang vom Anbieter noch nicht freigegeben':'Anbieterstatus nicht verfügbar (ggf. erneute Mollie-Autorisierung erforderlich)';
            readiness.textContent=payment+' · '+(result.liveCardAvailable?'Kartenmethode verfügbar':'Kartenmethode nicht verfügbar')+'. Keine Auszahlung oder produktive Bringness-Freischaltung durch diese Prüfung nachgewiesen.';
          }catch(error){readiness.textContent=error.message||'Live-Zahlungsempfang nicht bestätigt.';}
          finally{control.disabled=false;}
        }),readiness);
      } else if (result.status === 'pending') {
        const profile = document.createElement('input');
        profile.placeholder = 'pfl_…';
        const label = text('label','Mollie-Profil-ID');
        label.append(profile);
        connection.append(label,button('Testprofil prüfen',async event=>{
          const control=event.currentTarget;
          control.disabled=true;
          try {
            await connectionRequest({action:'verify',profileId:profile.value.trim()});
            await refreshConnection();
          } catch(error) { connectionError(error); }
          finally {control.disabled=false;}
        }));
      } else {
        connection.append(button('Mollie-Konto für den Lieferdienst verbinden',async event=>{
          const control=event.currentTarget;
          control.disabled=true;
          try {
            const {authorizationUrl} = await connectionRequest({action:'connect'});
            const target = new URL(authorizationUrl);
            if (target.origin !== 'https://my.mollie.com' || target.pathname !== '/oauth2/authorize') {
              throw Error('Ungültiger Mollie-Link.');
            }
            location.assign(target.href);
          } catch(error) { connectionError(error);control.disabled=false; }
        }));
      }
    }
    void refreshConnection().catch(connectionError);

    async function request(body) {
      const options = {headers:{Authorization:'Bearer '+token}};
      if (body) {
        options.method = 'POST';
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
      }
      const response = await fetch(url,options);
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      return data;
    }
    async function refresh() {
      const {offers} = await request();
      list.replaceChildren();
      if (!offers.length) list.append(text('p','Keine Angebote.'));
      for (const offer of offers) {
        const card = document.createElement('article');
        card.append(text('h4',offer.title),
          text('p',`${time.formatRange(new Date(offer.pickup_start),new Date(offer.pickup_end))} · ${offer.remaining}${offer.daily_quantity ? ' von '+offer.daily_quantity : ''} verfügbar`));
        if (offer.sales_end) card.append(text('p','Bestellschluss: '+time.format(new Date(offer.sales_end))));
        if (offer.paused) card.append(text('p','Für neue Reservierungen geschlossen.'));
        else if (Date.parse(offer.sales_end ?? offer.pickup_end) > Date.now() && offer.remaining) {
          card.append(button('Neue Reservierungen stoppen',event=>save({action:'pause',offerId:offer.id},event.currentTarget)));
        }
        for (const entry of offer.reservations) {
          const line = text('p',entry.code+' ');
          if (entry.collected) line.append('· Abgeholt');
          else line.append(button('Als abgeholt markieren',event=>save({action:'collect',code:entry.code},event.currentTarget)));
          card.append(line);
        }
        list.append(card);
      }
    }
    async function save(body,control,message = status) {
      control.disabled = true;
      message.textContent = '';
      try {
        if (window.ensurePersonnelAccess && !await window.ensurePersonnelAccess()) {
          message.textContent = 'Bitte den Einstellungsbereich erneut mit der PIN freigeben.';
          return;
        }
        const result = await request(body);
        if (body.action === 'publish') { form.reset(); updatePricePreview(); }
        message.textContent = body.action === 'publish' ? 'Angebot veröffentlicht.' : body.action === 'collect' ? (result.paymentMode === 'live' ? 'Abholung und Kartenzahlung bestätigt.' : result.testPayment ? 'Abholung und Mollie-Testabbuchung bestätigt.' : 'Abholung bestätigt · Abbuchung simuliert.') : 'Gespeichert.';
        await refresh();
        return true;
      } catch (error) {
        message.textContent = error.message || 'Speichern fehlgeschlagen.';
      } finally {
        control.disabled = false;
      }
    }
    form.onsubmit = event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      save({...values,action:'publish',priceCents:Number(values.price),retailValueCents:Number(values.retailValue),quantity:Number(values.quantity),
        salesEnd:new Date(values.salesEnd).toISOString(),start:new Date(values.start).toISOString(),end:new Date(values.end).toISOString()},form.querySelector('button'));
    };
    const scan = dialog.querySelector('[data-pickup-scan]');
    scan.onsubmit = async event => {
      event.preventDefault();
      const input = scan.elements.code;
      const submit = scan.querySelector('button');
      if (submit.disabled) return;
      const code = input.value.toUpperCase();
      const saved = await save({action:'collect',code},submit,scan.querySelector('[data-scan-status]'));
      if (saved && input.value.toUpperCase() === code) scan.reset();
      input.focus();
    };
    const load = () => refresh().catch(error=>{status.textContent = error.message;});
    dialog.querySelector('[data-refresh]').onclick = load;
    await load();
  }

  window.bnRenderSaveTaste = area => {
    if (area.querySelector('[data-pos-save-taste]')) return;
    const card = document.createElement('div');
    card.className = 'modulecard';
    card.dataset.settingsGroup = 'business';
    card.dataset.posSaveTaste = '';
    card.append(button('Save & Taste',open));
    area.querySelector('[data-pos-delivery-catalog]').closest('.modulecard').after(card); const mollie=document.createElement('div'); mollie.className='modulecard'; mollie.dataset.settingsGroup='payment'; mollie.dataset.posMollie=''; mollie.append(text('h3','Mollie-Testverbindung für den Lieferdienst'),text('p','Online-Zahlung je Betrieb über dessen eigenes Mollie-Konto. Testmodus zuerst, Live erst nach ausdrücklicher Freigabe.'),button('Mollie-Testverbindung öffnen',open)); area.append(mollie);
  };
})();

// Mollie-Karte sicher in Zahlung & Buchhaltung anzeigen (bnRenderSaveTaste laeuft nicht in jeder Ansicht).
(()=>{const inject=()=>{if(document.querySelector("[data-pos-mollie]"))return;const heads=[...document.querySelectorAll("summary,h3")];const target=heads.find(e=>e.textContent.includes("Abrechnung · Lieferdienst"));if(!target)return;const card=document.createElement("div");card.className="modulecard";card.dataset.posMollie="";card.dataset.settingsGroup="payment";card.append(text("h3","Mollie-Testverbindung für den Lieferdienst"),text("p","Online-Zahlung je Betrieb über dessen eigenes Mollie-Konto. Testmodus zuerst, Live erst nach ausdrücklicher Freigabe."),button("Mollie-Testverbindung öffnen",open));target.closest("details")?.after(card);};new MutationObserver(inject).observe(document.body,{childList:true,subtree:true});inject();})();
