(() => {
  const restaurant = document.getElementById('restaurant');
  const token = () => localStorage.getItem('bringness-pos-token');
  const choices = [
    ['off','Nicht anzeigen'], ['both','Lieferung und Abholung'],
    ['delivery','Nur Lieferung'], ['pickup','Nur Abholung']
  ];
  function addRule(host, entry, value, inherit) {
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.dataset.id = entry.id;
    const options = inherit ? [['','Kategorie übernehmen'], ...choices] : choices;
    for (const [key,text] of options) select.add(new Option(text,key));
    select.value = value ?? options[0][0];
    label.append(entry.name + (entry.active === false ? ' (in der Kasse deaktiviert)' : ''), select);
    host.append(label);
    if (inherit && window.bnProductPhotos) {
      const photoButton = document.createElement('button');
      photoButton.type = 'button';
      photoButton.textContent = 'Foto bearbeiten';
      photoButton.setAttribute('aria-label','Foto bearbeiten: ' + entry.name);
      photoButton.addEventListener('click', () => window.bnProductPhotos.open(entry.id));
      label.after(photoButton);
    }
  }
  async function prepareImage(file, size) {
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8000000) {
      throw Error('Wähle ein JPEG-, PNG- oder WebP-Bild bis 8 MB.');
    }
    const image = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1,size / Math.max(image.width,image.height));
      canvas.width = Math.max(1,Math.round(image.width * scale));
      canvas.height = Math.max(1,Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      for (const quality of [.84,.68,.5,.32]) {
        const imageData = canvas.toDataURL('image/webp',quality);
        if (imageData.length <= 195000) return imageData;
      }
      throw Error('Das Bild ist zu groß. Wähle eine kleinere Datei.');
    } finally {
      image.close();
    }
  }

  async function open() {
    const restaurantId = restaurant?.value;
    const session = token();
    if (!restaurantId || !session) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'pos-delivery-dialog';
    dialog.innerHTML = `<form novalidate>
      <div class="pos-delivery-heading"><h2>Lieferdienst</h2><button type="button" aria-label="Schließen">×</button></div>
      <nav class="pos-delivery-sections" aria-label="Lieferdienst-Einstellungen">
        <button type="button" data-section="location">Standort</button>
        <button type="button" data-section="fee">Lieferkosten</button>
        <button type="button" data-section="images">Titelbild und Logo</button>
        <button type="button" data-section="hours">Öffnungszeiten</button>
        <button type="button" data-section="groups">Kategorien</button>
        <button type="button" data-section="items">Artikel und Speisen</button>
      </nav>
      <div class="pos-delivery-scroll">
      <fieldset disabled class="pos-delivery-fields">
        <legend>Auf bringness.de anbieten</legend>
        <label data-target="location"><input type="checkbox" name="enabled"> Standort veröffentlichen</label>
        <label>Shopkategorie <select name="category"><option value="essen">Essen</option><option value="lebensmittel">Lebensmittel</option><option value="kiosk">Kiosk &amp; Presse</option><option value="blumen">Blumen</option><option value="mode">Mode</option></select></label>
        <label><input type="checkbox" name="pickup"> Abholung</label>
        <label>PLZ des Abholstandorts <input name="postcode" inputmode="numeric" pattern="[0-9]{5}"></label>
        <label><input type="checkbox" name="delivery"> Lieferung</label>
        <label>Lieferadresse des Betriebs <input name="deliveryCenter" maxlength="200" placeholder="Straße Hausnummer, PLZ Ort"></label>
        <label>Lieferradius (km) <input name="deliveryRadius" type="number" min="0.1" max="50" step="0.1" placeholder="z. B. 3"></label>
        <p>Mit Radius wird die Entfernung zur ausgewählten Kundenadresse geprüft. Ohne Radius gelten die Liefer-PLZ.</p>
        <label>Liefer-PLZ (durch Komma oder Leerzeichen getrennt) <textarea name="zones" rows="2" maxlength="4000"></textarea></label>
        <label>Voraussichtliche Dauer (Min.) <input name="minutes" type="number" min="1" max="1440" required></label>
        <label data-target="fee">Liefergebühr je Bestellung (€) <input name="feeCents" type="number" min="0" max="1000" step="0.01" required></label>
        <label>Steuersatz der Liefergebühr <select name="deliveryTaxRate"><option value="">Bitte auswählen</option><option value="0">0 %</option><option value="7">7 %</option><option value="19">19 %</option></select></label>
        <section data-online-payment-settings></section>
        <label>Mindestbestellwert für Lieferung (€) <input name="minimumCents" type="number" min="0" max="10000" step="0.01" required></label>
        <details data-target="images"><summary>Titelbild und Logo</summary><div data-shop-images></div></details>
        <details data-target="hours"><summary>Öffnungszeiten</summary>
          <p>Berliner Ortszeit. Ein leeres Feld bedeutet Ruhetag. Ohne Einträge wird kein Öffnungsstatus angezeigt.</p>
          <div data-opening-hours></div>
        </details>
        <details data-target="groups"><summary>Kategorien veröffentlichen</summary><div data-rules="groups"></div></details>
        <details data-target="items"><summary>Artikel und Speisen veröffentlichen</summary><div data-rules="items"></div></details>
        <details><summary>Stempelkarte und Prämie</summary>
          <label><input type="checkbox" name="loyaltyEnabled"> Stempelkarte anbieten</label>
          <label>Stempel pro Karte <input type="number" name="loyaltyTarget" min="1" max="100" step="1"></label>
          <label>Prämie für eine volle Karte <input name="loyaltyReward" maxlength="160"></label>
        </details>
        <details><summary>Prämie einlösen</summary>
          <label>Prämiencode <input name="rewardCode" maxlength="20" autocomplete="off"></label>
          <label>Prämienwert in Euro (optional) <input name="rewardValue" inputmode="decimal" maxlength="10"></label>
          <button type="button" data-redeem-reward>Code einlösen</button>
          <p role="status" data-reward-result></p>
        </details>
      </fieldset>
      </div>
      <div class="pos-delivery-footer">
        <p role="status">Einstellungen werden geladen …</p>
        <button class="primary" type="submit" disabled>Speichern</button>
      </div>
    </form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    const fields = form.elements;
    const status = dialog.querySelector('.pos-delivery-footer [role=status]');
    const fieldset = dialog.querySelector('fieldset');
    const close = dialog.querySelector('.pos-delivery-heading button');
    const save = form.querySelector('button[type=submit]');
    close.onclick = () => dialog.close();
    const redeem = form.querySelector('[data-redeem-reward]');
    const rewardResult = form.querySelector('[data-reward-result]');
    fields.rewardCode.addEventListener('keydown',event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      redeem.click();
    });
    redeem.onclick = async () => {
      const code = fields.rewardCode.value.trim().toUpperCase();
      if (!/^[A-F0-9]{20}$/.test(code)) {
        rewardResult.textContent = 'Gib den 20-stelligen Prämiencode ein.';
        return;
      }
      const value = fields.rewardValue.value.trim();
      if (value && !/^\d{1,7}([.,]\d{1,2})?$/.test(value)) {
        rewardResult.textContent = 'Gib den Prämienwert mit höchstens zwei Nachkommastellen ein.';
        return;
      }
      const [euros,cents=''] = value.split(/[.,]/);
      const valueCents = value ? Number(euros)*100 + Number(cents.padEnd(2,'0')) : null;
      redeem.disabled = true;
      rewardResult.textContent = 'Code wird geprüft …';
      try {
        if (window.ensurePersonnelAccess && !await window.ensurePersonnelAccess()) {
          rewardResult.textContent = 'Verwaltungs-PIN erforderlich.';
          return;
        }
        if (!current()) return;
        const response = await fetch('/api/v1/pos/delivery-reward',{
          method:'POST',headers:{authorization:'Bearer '+session,'content-type':'application/json'},
          body:JSON.stringify({restaurantId,code,valueCents})
        });
        const result = await response.json();
        if (!current()) return;
        if (!response.ok) throw Error(result.error);
        rewardResult.textContent = (result.alreadyRedeemed ? 'Bereits eingelöst: ' : 'Eingelöst: ') + result.reward;
        fields.rewardCode.value = '';
        fields.rewardValue.value = '';
      } catch (error) {
        rewardResult.textContent = error.message || 'Einlösung konnte nicht geprüft werden.';
      } finally { redeem.disabled = false; }
    };
    for (const button of form.querySelectorAll('[data-section]')) {
      const section = fieldset.querySelector('[data-target="' + button.dataset.section + '"]');
      button.addEventListener('click', () => {
        if (section.matches('details')) section.open = true;
        section.scrollIntoView({block:'start'});
        section.querySelector('summary,input')?.focus({preventScroll:true});
      });
    }
    let saving = false;
    dialog.addEventListener('close',() => dialog.remove(),{once:true});
    dialog.showModal();
    const current = () => dialog.isConnected && restaurant.value === restaurantId && token() === session;
    async function request(settings) {
      if (!current()) throw Error('Bitte den Standort erneut öffnen.');
      const response = await fetch('/api/v1/pos/delivery-catalog?'+new URLSearchParams({restaurantId}),{
        method:settings ? 'PUT' : 'GET',
        headers:{authorization:'Bearer '+session,'content-type':'application/json'},
        body:settings ? JSON.stringify(settings) : undefined
      });
      const data = await response.json();
      if (!response.ok) throw Object.assign(Error(data.error || 'Lieferdienst derzeit nicht verfügbar.'),{status:response.status});
      if (!current()) throw Error('Bitte den Standort erneut öffnen.');
      return data;
    }
    try {
      const {settings,items,groups,version,offerCategories=[]} = await request();
      let revision = version;
      fields.loyaltyEnabled.checked = Boolean(settings.loyalty);
      fields.loyaltyTarget.value = settings.loyalty?.target ?? '';
      fields.loyaltyReward.value = settings.loyalty?.reward ?? '';
      for (const key of ['enabled','delivery','pickup']) fields[key].checked = settings[key];
      for (const key of ['category','postcode','minutes']) fields[key].value = settings[key];
      fields.deliveryTaxRate.value = settings.deliveryTaxRate == null ? '' : String(settings.deliveryTaxRate);
      window.bnDeliveryOnlineSettings?.(dialog.querySelector('[data-online-payment-settings]'),restaurantId);
      for (const key of ['feeCents','minimumCents']) fields[key].value = (settings[key]/100).toFixed(2);
      const weekdays = ['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];
      const hours = weekdays.map((day,index) => {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'text';
        input.placeholder = '09:00-22:00';
        input.pattern = '(?:[01][0-9]|2[0-3]):[0-5][0-9]\\-(?:[01][0-9]|2[0-3]):[0-5][0-9]';
        input.name = "openingHours" + index;
        input.value = settings.hours?.[index] ?? '';
        label.append(day,input);
        form.querySelector('[data-opening-hours]').append(label);
        return input;
      });
      fields.zones.value = settings.zones.join(', ');
      let savedArea = settings.deliveryArea ?? null;
      fields.deliveryCenter.value = savedArea?.address ?? '';
      fields.deliveryRadius.value = savedArea?.radiusKm ?? '';
      const containers = Object.fromEntries(['groups','items'].map(key => [key,form.querySelector('[data-rules="'+key+'"]')]));
      const groupNames = new Map(groups.map(group => [group.id,group.name]));
      for (const group of groups) addRule(containers.groups,group,settings.groups[group.id],false);
      for (const item of items) {
        const group = groupNames.get(item.categoryId);
        addRule(containers.items,{...item,name:group ? item.name+' · '+group : item.name},settings.items[item.id],true);
      }
      const variantInputs = new Map();
      const variantSection = document.createElement('details');
      const variantSummary = document.createElement('summary');
      variantSummary.textContent = 'Mode: Produktvarianten';
      variantSection.append(variantSummary);
      const hint = document.createElement('p');
      hint.textContent = 'Jede Variante muss als eigener Kassenartikel existieren. Gleiche Produktfamilie fasst Artikel zusammen; Variante z. B. Blau / M.';
      variantSection.append(hint);
      for (const item of items) {
        const row = document.createElement('div');
        const title = document.createElement('strong'); title.textContent = item.name; row.append(title);
        const inputs = {};
        for (const [key,labelText] of [['family','Produktfamilie'],['label','Farbe / Größe']]) {
          const label = document.createElement('label'), input = document.createElement('input');
          input.type = 'text'; input.maxLength = 80;
          input.value = settings.modeVariants?.[item.id]?.[key] ?? '';
          label.append(labelText,input); row.append(label); inputs[key] = input;
        }
        variantInputs.set(item.id,inputs); variantSection.append(row);
      }
      containers.items.closest('details')?.after(variantSection);
      if (!variantSection.isConnected) containers.items.after(variantSection);
      const showVariants = () => { variantSection.hidden = fields.category.value !== 'mode'; };
      fields.category.addEventListener('change',showVariants); showVariants();
      const offerLabel = document.createElement('label');
      const offer = document.createElement('input');
      offer.type = 'text';
      offer.maxLength = 180;
      offer.value = settings.offer ?? '';
      offerLabel.append('Aktuelles Angebot (Hinweis im Shop)',offer);
      form.querySelector('[data-shop-images]').append(offerLabel);
      const categoryLabel = document.createElement('label');
      const offerCategory = document.createElement('select');
      const updateOfferCategories = preferred => {
        offerCategory.replaceChildren(new Option('Keine Rubrik',''));
        for (const entry of offerCategories) {
          if (entry.shopType === fields.category.value) offerCategory.add(new Option(entry.name,entry.name));
        }
        offerCategory.value = [...offerCategory.options].some(option => option.value === preferred) ? preferred : '';
      };
      updateOfferCategories(settings.offerCategory);
      fields.category.addEventListener('change',() => updateOfferCategories(offerCategory.value));
      categoryLabel.append('Angebotsrubrik',offerCategory);
      offerLabel.after(categoryLabel);
      const images = {};
      let processingImages = 0;
      for (const [key,labelText,size] of [['cover','Titelbild',1280],['logo','Logo',400]]) {
        const row = document.createElement('div');
        row.className = 'pos-delivery-image';
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/jpeg,image/png,image/webp';
        label.append(labelText,input);
        const preview = document.createElement('img');
        preview.alt = labelText + ' – Vorschau';
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = labelText + ' entfernen';
        const message = document.createElement('p');
        message.className = 'pos-delivery-field-error';
        message.setAttribute('role','status');
        function showImage(value) {
          preview.hidden = remove.hidden = !value;
          if (value) preview.src = value;
          else preview.removeAttribute('src');
        }
        showImage(settings[key]);
        input.onchange = async () => {
          const file = input.files[0];
          if (!file) return;
          processingImages++;
          save.disabled = true;
          input.disabled = remove.disabled = true;
          message.textContent = '';
          try {
            images[key] = await prepareImage(file,size);
            showImage(images[key]);
          } catch (error) {
            message.textContent = error.message || 'Das Bild konnte nicht geöffnet werden.';
          } finally {
            processingImages--;
            save.disabled = processingImages > 0;
            input.disabled = remove.disabled = false;
            input.value = '';
          }
        };
        remove.onclick = () => {
          images[key] = null;
          showImage(null);
          message.textContent = '';
        };
        row.append(label,preview,remove,message);
        form.querySelector('[data-shop-images]').append(row);
      }
      const errors = new Map();
      function validate() {
        const invalid = new Map();
        const postcodePattern = /^[0-9]{5}$/;
        const zones = fields.zones.value.split(/[\s,;]+/).filter(Boolean);
        if (fields.enabled.checked && !fields.pickup.checked && !fields.delivery.checked) {
          const message = 'Wähle mindestens eine Bestellart: Abholung oder Lieferung.';
          invalid.set(fields.pickup,message);
          invalid.set(fields.delivery,message);
        }
        if ((fields.postcode.value && !postcodePattern.test(fields.postcode.value)) ||
            (fields.enabled.checked && fields.pickup.checked && !fields.postcode.value)) {
          invalid.set(fields.postcode,'Gib die fünfstellige PLZ des Abholstandorts ein.');
        }
        const radius = fields.deliveryRadius.valueAsNumber;
        const center = fields.deliveryCenter.value.trim();
        if (!fields.deliveryRadius.validity.valid || (center && !Number.isFinite(radius))) {
          invalid.set(fields.deliveryRadius,'Gib einen Radius zwischen 0,1 und 50 km ein.');
        }
        if (Number.isFinite(radius) && !/^.+\s+\d+[a-z]?\s*,\s*\d{5}\s+.+$/iu.test(center)) {
          invalid.set(fields.deliveryCenter,'Gib Straße und Hausnummer, danach PLZ und Ort ein.');
        }
        if (zones.length > 500) invalid.set(fields.zones,'Gib höchstens 500 Liefer-PLZ ein.');
        else if (zones.some(zone => !postcodePattern.test(zone)) ||
                 (fields.enabled.checked && fields.delivery.checked && !zones.length && !Number.isFinite(radius))) {
          invalid.set(fields.zones,'Gib fünfstellige PLZ ein, getrennt durch Kommas oder Leerzeichen.');
        }
        for (const [key,message] of [
          ['minutes','Gib eine ganze Zahl zwischen 1 und 1440 ein.'],
          ['feeCents','Gib einen Betrag zwischen 0 und 1.000 € mit höchstens zwei Nachkommastellen ein.'],
          ['minimumCents','Gib einen Betrag zwischen 0 und 10.000 € mit höchstens zwei Nachkommastellen ein.']
        ]) {
          if (!fields[key].validity.valid) invalid.set(fields[key],message);
        }
        for (const input of hours) {
          const [start,end] = input.value.split('-');
          if (!input.validity.valid) invalid.set(input,'Verwende das Format 09:00-22:00 oder lass das Feld leer.');
          else if (input.value && start === end) invalid.set(input,'Öffnungs- und Schließzeit müssen verschieden sein.');
        }
        for (const [field,hint] of errors) {
          if (invalid.has(field)) continue;
          hint.remove();
          field.removeAttribute('aria-invalid');
          field.removeAttribute('aria-describedby');
          errors.delete(field);
        }
        for (const [field,message] of invalid) {
          let hint = errors.get(field);
          if (!hint) {
            hint = document.createElement('span');
            hint.className = 'pos-delivery-field-error';
            hint.id = 'pos-delivery-error-' + field.name;
            field.closest('label').append(hint);
            errors.set(field,hint);
          }
          hint.textContent = message;
          field.setAttribute('aria-invalid','true');
          field.setAttribute('aria-describedby',hint.id);
        }
        return invalid;
      }
      const validationStatus = 'Bitte korrigiere die rot markierten Felder.';
      let validationStarted = false;
      function refreshErrors() {
        if (!validationStarted) return;
        status.textContent = validate().size ? validationStatus : '';
      }
      form.addEventListener('input',refreshErrors);
      form.addEventListener('change',refreshErrors);
      status.textContent = 'Artikelpreise entsprechen den Kassenpreisen. Die Liefergebühr kommt pro Lieferbestellung hinzu.';
      fieldset.disabled = false;
      save.disabled = false;
      async function deliveryArea() {
        const radiusKm = fields.deliveryRadius.valueAsNumber;
        if (!Number.isFinite(radiusKm)) return null;
        const address = fields.deliveryCenter.value.trim();
        if (savedArea?.address === address) return {...savedArea,radiusKm};
        const [,street,houseNumber,zip] = address.match(/^(.+)\s+(\d+[a-z]?)\s*,\s*(\d{5})\s+.+$/iu);
        const query = new URLSearchParams({q:address,countrycode:'DE',lang:'de',limit:'8'});
        const response = await fetch('https://photon.komoot.io/api/?'+query,{
          signal:AbortSignal.timeout(6000),referrerPolicy:'no-referrer'
        });
        if (!response.ok) throw Error('Adresssuche derzeit nicht erreichbar.');
        const {features} = await response.json();
        const normalize = value => String(value ?? '').toLocaleLowerCase('de-DE').replace(/\s+/g,' ').trim();
        const match = features.find(({properties,geometry}) => properties?.countrycode === 'DE' &&
          properties.postcode === zip && normalize(properties.street) === normalize(street) &&
          normalize(properties.housenumber) === normalize(houseNumber) && geometry?.type === 'Point');
        if (!match) throw Error('Betriebsadresse nicht eindeutig gefunden. Prüfe Straße, Hausnummer und PLZ.');
        const [longitude,latitude] = match.geometry.coordinates;
        return {address,radiusKm,latitude,longitude};
      }

      form.onsubmit = async event => {
        if (event.target !== form) return;
        event.preventDefault();
        if (saving || processingImages) return;
        validationStarted = true;
        const invalid = validate();
        if (invalid.size) {
          status.textContent = validationStatus;
          const first = [...form.elements].find(field => invalid.has(field));
          const section = first.closest('details');
          if (section) section.open = true;
          first.focus();
          return;
        }
        validationStarted = false;
        const loyalty = fields.loyaltyEnabled.checked
          ? {target:fields.loyaltyTarget.valueAsNumber,reward:fields.loyaltyReward.value.trim()} : null;
        if (loyalty && (!Number.isInteger(loyalty.target) || loyalty.target<1 || loyalty.target>100 || !loyalty.reward)) {
          status.textContent = 'Gib für die Stempelkarte eine Stempelanzahl von 1 bis 100 und eine Prämie ein.';
          fields.loyaltyTarget.closest('details').open = true;
          fields.loyaltyTarget.focus();
          return;
        }
        const draft = {version:revision,offer:offer.value.trim(),offerCategory:offerCategory.value.trim(),loyalty,...images};
        for (const key of ['enabled','delivery','pickup']) draft[key] = fields[key].checked;
        for (const key of ['category','postcode']) draft[key] = fields[key].value;
        draft.zones = fields.zones.value.split(/[\s,;]+/).filter(Boolean);
        const openingHours = hours.map(input => input.value);
        draft.hours = openingHours.some(Boolean) ? openingHours : null;
        draft.minutes = fields.minutes.valueAsNumber;
        draft.deliveryTaxRate = fields.deliveryTaxRate.value === '' ? null : Number(fields.deliveryTaxRate.value);
        for (const key of ['feeCents','minimumCents']) draft[key] = Math.round(fields[key].valueAsNumber*100);
        for (const key of ['items','groups']) draft[key] = Object.fromEntries(
          [...containers[key].querySelectorAll('select')].filter(select => select.value).map(select => [select.dataset.id,select.value])
        );
        if (fields.category.value === 'mode') {
          draft.modeVariants = {};
          for (const [id,inputs] of variantInputs) {
            const family = inputs.family.value.trim(), label = inputs.label.value.trim();
            if (!family && !label) continue;
            if (!family || !label) {
              variantSection.open = true;
              status.textContent = 'Bitte Produktfamilie und Variante gemeinsam ausfüllen.';
              (family ? inputs.label : inputs.family).focus(); return;
            }
            draft.modeVariants[id] = {family,label};
          }
        }
        saving = true;
        fieldset.disabled = save.disabled = true;
        try {
          if (window.ensurePersonnelAccess && !await window.ensurePersonnelAccess()) {
            status.textContent = 'Zum Speichern ist die Verwaltungs-PIN erforderlich.';
            return;
          }
          status.textContent = 'Wird gespeichert …';
          draft.deliveryArea = await deliveryArea();
          revision = (await request(draft)).version;
          savedArea = draft.deliveryArea;
          status.textContent = 'Einstellungen gespeichert.';
        } catch (error) {
          status.textContent = error.status === 409
            ? 'Die Einstellungen wurden inzwischen geändert. Deine Eingaben stehen noch im Dialog. Öffne den Lieferdienst erneut, um den gespeicherten Stand zu laden.'
            : error.message;
          status.scrollIntoView?.({block:'nearest'});
        } finally {
          saving = false;
          fieldset.disabled = save.disabled = false;
        }
      };
    } catch (error) {
      status.textContent = error.message;
    }
  }
  async function openDriverDispatch() {
    const restaurantId=restaurant?.value, session=token();
    if(!restaurantId||!session)return;
    if(window.ensurePersonnelAccess&&!await window.ensurePersonnelAccess())return;
    const dialog=document.createElement('dialog');dialog.className='pos-delivery-dialog';
    const heading=document.createElement('h2');heading.textContent='Fahrer';
    const status=document.createElement('p');status.setAttribute('role','status');
    const close=document.createElement('button');close.type='button';close.textContent='Schließen';close.onclick=()=>dialog.close();
    const form=document.createElement('form'),name=document.createElement('input'),email=document.createElement('input'),invite=document.createElement('button');
    name.required=true;name.placeholder='Name des Fahrers';name.setAttribute('aria-label','Name des Fahrers');name.maxLength=100;
    email.required=true;email.type='email';email.placeholder='E-Mail des Fahrers';email.setAttribute('aria-label','E-Mail des Fahrers');
    invite.textContent='Einladung senden';form.append(name,email,invite);
    const list=document.createElement('div'),reload=document.createElement('button');reload.type='button';reload.textContent='Aktualisieren';
    const current=()=>dialog.isConnected&&restaurant.value===restaurantId&&token()===session;
    async function request(action,body={}){if(!current())throw Error('Betrieb hat sich geändert.');const response=await fetch('/api/v1/driver/'+action,{method:'POST',headers:{authorization:'Bearer '+session,'content-type':'application/json'},body:JSON.stringify({restaurantId,...body})});const result=await response.json();if(!response.ok)throw Error(result.error);if(!current())throw Error('Betrieb hat sich geändert.');return result;}
    async function refresh(){list.replaceChildren();try{const data=await request('overview');
      for(const driver of data.drivers){
        const revoke=document.createElement('button');revoke.type='button';revoke.textContent=driver.display_name+' · Zugang sperren';
        revoke.onclick=async()=>{
          if(!confirm('Zugang für '+driver.display_name+' sperren? Offene Aufträge anschließend neu zuweisen.'))return;
          revoke.disabled=true;
          try{await request('revoke',{driverId:driver.id});await refresh()}catch(e){status.textContent=e.message;revoke.disabled=false}
        };
        list.append(revoke);
      }
      for(const order of data.orders){const row=document.createElement('div'),label=document.createElement('strong');label.textContent=order.collection?'Zahlungslink · '+(order.cents/100).toFixed(2)+' € · '+order.id+' · noch kein Küchenauftrag':(order.paid?'Bezahlt · Lieferung ':'Testbestellung ')+(order.number??order.id);row.append(label);if(order.driver_id){const info=document.createElement('p');info.textContent=(data.drivers.find(d=>d.id===order.driver_id)?.display_name||'Fahrer nicht aktiv')+' · '+({assigned:'Zugewiesen',accepted:'Angenommen',dispatched:'Unterwegs',delivered:'Zugestellt'}[order.state]||'');row.append(info);}if(!data.drivers.some(d=>d.id===order.driver_id)){const select=document.createElement('select');select.setAttribute('aria-label','Fahrer auswählen');select.add(new Option('Fahrer auswählen',''));for(const d of data.drivers)select.add(new Option(d.display_name,d.id));const b=document.createElement('button');b.type='button';b.textContent='Zuweisen';b.onclick=async()=>{if(!select.value)return;b.disabled=true;try{await request(order.collection?'collect':'assign',{orderId:order.id,driverId:select.value});await refresh();}catch(e){status.textContent=e.message;b.disabled=false;}};row.append(select,b);}list.append(row);}if(!data.orders.length)list.append('Keine offenen Lieferungen.');;}catch(e){status.textContent=e.message;}}
    form.onsubmit=async e=>{e.preventDefault();if(invite.disabled)return;invite.disabled=true;try{await request('invite',{name:name.value,email:email.value});status.textContent='Einladung zur Mail-Warteschlange hinzugefügt.';form.reset();}catch(e){status.textContent=e.message;}finally{invite.disabled=false;}};
    reload.onclick=refresh;dialog.append(heading,form,reload,list,status,close);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();await refresh();
  }
  window.bnRenderPosDeliveryCatalog = area => {
    if (!area || area.querySelector('[data-pos-delivery-catalog]')) return;
    const card = document.createElement('div');
    card.className = 'modulecard';
    card.dataset.settingsGroup = 'business';
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.posDeliveryCatalog = '';
    button.textContent = 'Lieferdienst';
    button.onclick = open;
    card.append(button);
    fetch("/api/v1/driver/availability",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(data=>{if(data?.enabled&&card.isConnected){const driver=document.createElement("button");driver.type="button";driver.textContent="Fahrer";driver.onclick=openDriverDispatch;card.append(driver);}}).catch(()=>{});
    area.prepend(card);
    window.bnRenderSaveTaste?.(area);
  };
})();
