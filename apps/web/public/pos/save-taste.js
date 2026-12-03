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

  let decoderLoading;
  function loadQrDecoder() {
    decoderLoading ??= new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = '/pos/vendor/jsQR-1.4.0.js';
      script.onload = () => typeof window.jsQR === 'function' ? resolve(window.jsQR) : reject();
      script.onerror = reject;
      document.head.append(script);
    }).catch(() => {
      decoderLoading = undefined;
      throw new Error('QR-Scanner konnte nicht geladen werden.');
    });
    return decoderLoading;
  }

  function setupPickupCamera(dialog, form) {
    const toggle = form.querySelector('[data-pickup-camera]');
    const video = form.querySelector('video');
    const status = form.querySelector('[data-scan-status]');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d',{willReadFrequently:true});
    let active;
    const stop = () => {
      if (!active) return;
      clearTimeout(active.timer);
      active.stream?.getTracks().forEach(track => track.stop());
      active = undefined;
      video.srcObject = null;
      video.hidden = true;
      toggle.textContent = 'Mit Kamera scannen';
    };
    form.addEventListener('submit', stop);
    dialog.addEventListener('close', () => {
      stop();
      document.removeEventListener('visibilitychange', stopWhenHidden);
      window.removeEventListener('pagehide', stop);
    }, {once:true});
    const stopWhenHidden = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', stopWhenHidden);
    window.addEventListener('pagehide', stop);

    toggle.onclick = async () => {
      if (active) {
        stop();
        status.textContent = 'Kamera ausgeschaltet.';
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || !context) {
        status.textContent = 'Kamera hier nicht verfügbar. Gib den Abholcode ein.';
        return;
      }
      const session = {};
      active = session;
      toggle.textContent = 'Kamera ausschalten';
      status.textContent = 'Kamera wird geöffnet.';
      try {
        const decode = await loadQrDecoder();
        if (active !== session || !dialog.open) return;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio:false,video:{facingMode:{ideal:'environment'}}
        });
        if (active !== session || !dialog.open) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        session.stream = stream;
        video.srcObject = stream;
        video.hidden = false;
        await video.play();
        if (active !== session) return;
        status.textContent = 'Halte den Abhol-QR-Code vor die Kamera.';
        function readFrame() {
          if (active !== session) return;
          if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
            const scale = Math.min(1,640 / Math.max(video.videoWidth,video.videoHeight));
            canvas.width = Math.max(1,Math.round(video.videoWidth * scale));
            canvas.height = Math.max(1,Math.round(video.videoHeight * scale));
            context.drawImage(video,0,0,canvas.width,canvas.height);
            const frame = context.getImageData(0,0,canvas.width,canvas.height);
            const code = decode(frame.data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'})?.data;
            if (/^[A-Fa-f0-9]{12}$/.test(code ?? '')) {
              form.elements.code.value = code.toUpperCase();
              stop();
              status.textContent = 'Code erkannt. Bestätige jetzt die Abholung.';
              return;
            }
          }
          session.timer = setTimeout(scanFrame,180);
        }
        function scanFrame() {
          try { readFrame(); }
          catch {
            stop();
            status.textContent = 'Kamerascan fehlgeschlagen. Gib den Abholcode ein.';
          }
        }
        scanFrame();
      } catch {
        if (active !== session) return;
        stop();
        status.textContent = 'Kamera konnte nicht geöffnet werden. Prüfe die Kamerafreigabe oder gib den Abholcode ein.';
      }
    };
  }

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
        <small id="save-taste-scan-hint">Scanne den QR-Code mit der Handykamera oder gib den Abholcode ein.</small>
        <button type="button" data-pickup-camera>Mit Kamera scannen</button>
        <video playsinline muted hidden style="width:100%;max-height:240px"></video>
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
      connection.replaceChildren(text('h3','Mollie-Testverbindung für den Lieferdienst'));
      if (!result.configured) {
        connection.append(text('p','Der Mollie-Testzugang ist serverseitig noch nicht eingerichtet.'));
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
    setupPickupCamera(dialog,scan);
    scan.onsubmit = async event => {
      event.preventDefault();
      const input = scan.elements.code;
      const submit = scan.querySelector('button:not([type=button])');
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
    area.querySelector('[data-pos-delivery-catalog]').closest('.modulecard').after(card);
  };
})();
