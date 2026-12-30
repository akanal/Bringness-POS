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
        <button type="button" data-section="imprint">Händlerimpressum</button>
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
        <label>PLZ des Betriebs <input name="postcode" inputmode="numeric" pattern="[0-9]{5}"></label>
        <label><input type="checkbox" name="delivery"> Lieferung</label>
        <label>Straße und Hausnummer des Betriebs <input name="deliveryCenter" maxlength="200" placeholder="z. B. Musterstraße 12–14"></label>
        <label>Lieferradius (km) <input name="deliveryRadius" type="number" min="0.1" max="50" step="0.1" placeholder="z. B. 3"></label>
        <p>Die Betriebsadresse ist der Abholort und der Mittelpunkt des Lieferradius.</p><p data-business-city role="status"></p>
        <label>Voraussichtliche Dauer (Min.) <input name="minutes" type="number" min="1" max="1440" required></label>
        <label data-target="fee">Liefergebühr je Bestellung (€) <input name="feeCents" type="number" min="0" max="1000" step="0.01" required></label>
        <label>Steuersatz der Liefergebühr <select name="deliveryTaxRate"><option value="">Bitte auswählen</option><option value="0">0 %</option><option value="7">7 %</option><option value="19">19 %</option></select></label>
        <section data-online-payment-settings></section>
        <label>Mindestbestellwert für Lieferung (€) <input name="minimumCents" type="number" min="0" max="10000" step="0.01" required></label>
        <details data-target="imprint"><summary>Händlerimpressum</summary>
          <p>Firmenname, Anschrift, USt-IdNr. sowie die geschäftliche E-Mail und Telefonnummer werden aus deinen POS-Firmen- und Verkäuferangaben übernommen. Diese Angaben erscheinen öffentlich nur im eigenen Liefershop. Bankverbindung und interne Steuernummer erscheinen nicht.</p>
          <p data-imprint-preview role="status"></p>
          <label>Rechtlicher Anbieter / Inhaber (vollständiger Name) <input name="imprintOperatorName" maxlength="160" autocomplete="off"></label>
          <label>Rechtsform <input name="imprintLegalForm" maxlength="100" placeholder="z. B. Einzelunternehmen" autocomplete="off"></label>
          <label>Vertretungsberechtigte Person(en), falls erforderlich <input name="imprintRepresentative" maxlength="160" autocomplete="off"></label>
          <label>Registergericht, falls vorhanden <input name="imprintRegisterCourt" maxlength="160" autocomplete="off"></label>
          <label>Registernummer, falls vorhanden <input name="imprintRegisterNumber" maxlength="80" autocomplete="off"></label>
          <label>Aufsichtsbehörde, falls erforderlich <input name="imprintSupervisoryAuthority" maxlength="240" autocomplete="off"></label>
          <label>Wirtschafts-Identifikationsnummer, falls vorhanden <input name="imprintEconomicId" maxlength="80" autocomplete="off"></label>
          <p>Bitte prüfe die veröffentlichten Angaben und ergänze die für deine Rechtsform erforderlichen Daten. Der Betreiber des Bringness-Lieferdienstes hat ein getrenntes Impressum.</p>
        </details>
        <details data-target="images"><summary>Titelbild und Logo</summary><div data-shop-images></div></details>
        <details data-target="hours"><summary>Öffnungszeiten</summary>
          <p>Berliner Ortszeit. Ein leeres Feld bedeutet Ruhetag. Ohne Einträge wird kein Öffnungsstatus angezeigt.</p>
          <p data-fashion-hours hidden>Die Öffnungszeiten gelten für dein Ladengeschäft. Onlinebestellungen sind rund um die Uhr möglich.</p>
          <div data-opening-hours></div>
        </details>
        <details data-target="groups"><summary>Kategorien veröffentlichen</summary><div data-rules="groups"></div></details>
        <details data-target="items"><summary>Artikel und Speisen veröffentlichen</summary><div data-rules="items"></div></details>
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
      const {settings,items,groups,version,offerCategories=[],imprint} = await request();
      const imprintKeys=['operatorName','legalForm','representative','registerCourt','registerNumber','supervisoryAuthority','economicId'];
      const imprintField=key=>fields['imprint'+key[0].toUpperCase()+key.slice(1)];
      for(const key of imprintKeys)imprintField(key).value=settings.imprintSupplement?.[key]??'';
      const source=imprint?.details??{};
      const preview=dialog.querySelector('[data-imprint-preview]');
      const automatic=[source.businessName,source.street,[source.postalCode,source.city].filter(Boolean).join(' '),source.country,source.email,source.phone,source.vatId].filter(Boolean);
      preview.textContent=(automatic.length?'Aus POS übernommen: '+automatic.join(' · ')+'. ':'Keine Firmen-/Verkäuferangaben vorhanden. ')+(imprint?.coreComplete?'Basisangaben vorhanden. Rechtliche Vollständigkeit bitte prüfen.':'Angaben noch unvollständig. Fehlende Firmen-/Kontaktdaten in Lizenz & Abo und den Verkäuferangaben ergänzen.');

      let revision = version;
      for (const key of ['enabled','delivery','pickup']) fields[key].checked = settings[key];
      for (const key of ['category','postcode','minutes']) fields[key].value = settings[key];
      fields.deliveryTaxRate.value = settings.deliveryTaxRate == null ? '' : String(settings.deliveryTaxRate);
      window.bnDeliveryOnlineSettings?.(dialog.querySelector('[data-online-payment-settings]'),restaurantId);
      for (const key of ['feeCents','minimumCents']) fields[key].value = (settings[key]/100).toFixed(2);
      const weekdays = ['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];
      let hoursConfigured=Array.isArray(settings.hours);
      const exceptions=new Set();
      const usual=settings.hours?.find(Boolean)||'';
      const toolbar=document.createElement('div'),standard=document.createElement('input'),copyWeek=document.createElement('button');
      standard.placeholder='10:00-20:00';standard.value=usual;standard.setAttribute('aria-label','Standardöffnungszeit');
      copyWeek.type='button';copyWeek.textContent='Für die ganze Woche übernehmen';toolbar.append(standard,copyWeek);
      form.querySelector('[data-opening-hours]').append(toolbar);
      const hours = weekdays.map((day,index) => {
        const row=document.createElement('div'),label=document.createElement('label'),input=document.createElement('input');
        input.type='text';input.placeholder='09:00-22:00';input.pattern='(?:[01][0-9]|2[0-3]):[0-5][0-9]-(?:[01][0-9]|2[0-3]):[0-5][0-9]';input.name='openingHours'+index;input.value=settings.hours?.[index]??'';
        const closed=document.createElement('input');closed.type='checkbox';closed.name='closedDay'+index;closed.checked=hoursConfigured&&!input.value;input.disabled=closed.checked;
        if(hoursConfigured&&(closed.checked||input.value!==usual))exceptions.add(index);
        const closedLabel=document.createElement('label');closedLabel.append(closed,document.createTextNode('Geschlossen'));
        label.append(day,input);row.append(label,closedLabel);form.querySelector('[data-opening-hours]').append(row);
        input.addEventListener('input',()=>{exceptions.add(index);hoursConfigured=true;if(index===0)standard.value=input.value;});
        closed.onchange=()=>{exceptions.add(index);hoursConfigured=true;input.disabled=closed.checked;if(closed.checked){input.dataset.previousHours=input.value;input.value='';}else input.value=input.dataset.previousHours||standard.value;};
        return input;
      });
      copyWeek.onclick=()=>{
        if(!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]-(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(standard.value)||standard.value.slice(0,5)===standard.value.slice(6)){status.textContent='Bitte eine gültige Standardzeit wie 10:00-20:00 eingeben.';return;}
        hoursConfigured=true;hours.forEach((input,index)=>{if(!exceptions.has(index))input.value=standard.value;});status.textContent='Standardzeit übernommen. Geschlossene Tage und individuelle Ausnahmen bleiben erhalten.';
      };
      let savedArea = settings.deliveryArea ?? null;
      fields.deliveryCenter.value = (settings.businessAddress || savedArea?.address || '').replace(/,\s*\d{5}.*$/u,'');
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
      const showVariants = () => {
        variantSection.hidden = fields.category.value !== 'mode';
        form.querySelector('[data-fashion-hours]').hidden = variantSection.hidden;
      };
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
        if (fields.enabled.checked && !fields.pickup.checked && !fields.delivery.checked) {
          const message = 'Wähle mindestens eine Bestellart: Abholung oder Lieferung.';
          invalid.set(fields.pickup,message);
          invalid.set(fields.delivery,message);
        }
        if ((fields.postcode.value && !postcodePattern.test(fields.postcode.value)) ||
            (fields.enabled.checked && !fields.postcode.value)) {
          invalid.set(fields.postcode,'Gib die fünfstellige PLZ des Betriebs ein.');
        }
        const radius = fields.deliveryRadius.valueAsNumber;
        const center = fields.deliveryCenter.value.trim();
        if (!fields.deliveryRadius.validity.valid || (fields.enabled.checked && fields.delivery.checked && !Number.isFinite(radius))) {
          invalid.set(fields.deliveryRadius,'Gib einen Radius zwischen 0,1 und 50 km ein.');
        }
        if ((fields.enabled.checked || center) && !/^.+?\s*\d+[a-z]?(?:\s*[-–—]\s*\d+[a-z]?)?$/iu.test(center)) {
          invalid.set(fields.deliveryCenter,'Gib Straße und Hausnummer ein, z. B. Musterstraße 12–14. Die PLZ steht im eigenen Feld.');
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
      let cityNames=[];
      async function resolveCity(){
        const zip=fields.postcode.value.trim(),out=form.querySelector('[data-business-city]');
        if(!/^\d{5}$/.test(zip)){cityNames=[];out.textContent='';return;}
        try{const response=await fetch('/api/v1/shop/address-reference');const reference=await response.json();if(fields.postcode.value.trim()!==zip)return;cityNames=reference.postcodes?.[zip]||[];out.replaceChildren();
          if(cityNames.length>1){const select=document.createElement('select');select.name='businessCity';select.setAttribute('aria-label','Ort zur Postleitzahl');for(const name of cityNames)select.add(new Option(name,name));out.append('Ort auswählen: ',select);}else out.textContent=cityNames[0]||'Ort wird bei der Adressprüfung ergänzt.';
        }catch{cityNames=[];out.textContent='Ort wird bei der Adressprüfung ergänzt.';}
      }
      fields.postcode.addEventListener('change',resolveCity);void resolveCity();
      async function deliveryArea() {
        const radiusKm=fields.deliveryRadius.valueAsNumber;
        if(!Number.isFinite(radiusKm))return null;
        const streetAddress=fields.deliveryCenter.value.trim().replace(/[–—]/g,'-'),zip=fields.postcode.value.trim();
        const city=fields.businessCity?.value||cityNames[0]||'';
        const address=streetAddress+', '+zip+(city?' '+city:'');
        if(savedArea?.address===address)return {...savedArea,radiusKm};
        const parts=/^(.+?)\s*(\d+[a-z]?(?:\s*-\s*\d+[a-z]?)?)$/iu.exec(streetAddress);
        if(!parts)throw Error('Straße und Hausnummer bitte prüfen.');
        const [,street,houseNumber]=parts;
        const query=new URLSearchParams({q:address,countrycode:'DE',lang:'de',limit:'8'});
        const response=await fetch('https://photon.komoot.io/api/?'+query,{signal:AbortSignal.timeout(6000),referrerPolicy:'no-referrer'});
        if(!response.ok)throw Error('Adresssuche derzeit nicht erreichbar.');
        const {features}=await response.json();const normalize=value=>String(value??'').toLocaleLowerCase('de-DE').replace(/[–—]/g,'-').replace(/\s+/g,'').trim();
        const match=features.find(({properties,geometry})=>properties?.countrycode==='DE'&&properties.postcode===zip&&normalize(properties.street)===normalize(street)&&normalize(properties.housenumber)===normalize(houseNumber)&&geometry?.type==='Point');
        if(!match)throw Error('Betriebsadresse nicht eindeutig gefunden. Straße, Hausnummer und PLZ bitte prüfen.');
        const [longitude,latitude]=match.geometry.coordinates;
        const resolvedCity=match.properties.city||match.properties.town||match.properties.village||city;
        return {address:streetAddress+', '+zip+(resolvedCity?' '+resolvedCity:''),radiusKm,latitude,longitude};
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
        const loyalty = null;
        const draft = {version:revision,offer:offer.value.trim(),offerCategory:offerCategory.value.trim(),loyalty,...images,imprintSupplement:Object.fromEntries(imprintKeys.map(key=>[key,imprintField(key).value.trim()]))};
        for (const key of ['enabled','delivery','pickup']) draft[key] = fields[key].checked;
        for (const key of ['category','postcode']) draft[key] = fields[key].value;
        draft.zones = [];
        draft.businessAddress=fields.deliveryCenter.value.trim();
        const openingHours = hours.map(input => input.value);
        draft.hours = hoursConfigured || openingHours.some(Boolean) ? openingHours : null;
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
          status.textContent = 'Einstellungen gespeichert. Das Händlerimpressum wird aus den aktuellen POS-Angaben erzeugt.';
        } catch (error) {
          if(error.status===422)dialog.querySelector('[data-target=imprint]').open=true;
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
    const locations=document.createElement('div'),reports=document.createElement('div');
    function renderTracking(data){
      locations.replaceChildren();reports.replaceChildren();
      for(const driver of data.drivers||[]){
        const row=document.createElement('p');row.textContent=driver.display_name+' · ';
        const p=driver.location;
        if(p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)){
          const link=document.createElement('a');link.textContent='Standort anzeigen ('+new Date(p.updatedAt).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})+')';link.href='https://www.openstreetmap.org/?mlat='+p.latitude+'&mlon='+p.longitude+'#map=16/'+p.latitude+'/'+p.longitude;link.target='_blank';link.rel='noopener noreferrer';row.append(link);
        }else row.append('Kein aktueller Standort geteilt.');
        locations.append(row);
      }
      if(data.feedback?.length){
        const title=document.createElement('h3');title.textContent='Rückmeldungen zu Lieferungen';reports.append(title);
        const outcomes={present:'Kunde angetroffen',absent:'Kunde nicht angetroffen',unreachable:'Kunde nicht erreichbar',agreed_handover:'Vereinbarte Übergabe'},tones={friendly:'Freundlich',neutral:'Neutral',difficult:'Schwierige Übergabe'};
        for(const entry of data.feedback){const row=document.createElement('p');row.textContent=['Bestellung '+entry.number,entry.display_name,outcomes[entry.contact_outcome],tones[entry.contact_tone]].filter(Boolean).join(' · ');reports.append(row);}
      }
    }

    async function request(action,body={}){if(!current())throw Error('Betrieb hat sich geändert.');const response=await fetch('/api/v1/driver/'+action,{method:'POST',headers:{authorization:'Bearer '+session,'content-type':'application/json'},body:JSON.stringify({restaurantId,...body})});const result=await response.json();if(!response.ok)throw Error(result.error);if(!current())throw Error('Betrieb hat sich geändert.');return result;}
    async function refresh(){list.replaceChildren();try{const data=await request('overview');renderTracking(data);
      for(const driver of data.drivers){
        const revoke=document.createElement('button');revoke.type='button';revoke.textContent=driver.display_name+' · Zugang sperren';
        revoke.onclick=async()=>{
          if(!confirm('Zugang für '+driver.display_name+' sperren? Offene Aufträge anschließend neu zuweisen.'))return;
          revoke.disabled=true;
          try{await request('revoke',{driverId:driver.id});await refresh()}catch(e){status.textContent=e.message;revoke.disabled=false}
        };
        const link=document.createElement('button');link.type='button';link.textContent=driver.display_name+' · Personalprofil / Dienste';
        link.onclick=async()=>{try{if(window.ensurePersonnelAccess&&!await window.ensurePersonnelAccess())return;const result=await request('personnel-link',{driverId:driver.id});const row=document.createElement('div'),select=document.createElement('select'),save=document.createElement('button');select.setAttribute('aria-label','Personalprofil für '+driver.display_name);select.add(new Option('Automatisch über eindeutige Service-E-Mail',''));for(const e of result.employees)select.add(new Option(e.display_name+' · '+e.role,e.id));select.value=result.employeeId||'';save.type='button';save.textContent='Verknüpfung speichern';save.onclick=async()=>{if(!confirm('Dieses Personalprofil mit '+driver.display_name+' verbinden? Der Fahrer sieht dessen Dienstplan und Arbeitszeiten.'))return;try{if(window.ensurePersonnelAccess&&!await window.ensurePersonnelAccess())return;await request('personnel-link',{driverId:driver.id,employeeId:select.value||null});status.textContent='Personalprofil gespeichert.';row.remove();link.disabled=false;}catch(e){status.textContent=e.message;}};row.append(select,save);link.after(row);link.disabled=true;}catch(e){status.textContent=e.message;}};
        list.append(link,revoke);
      }
      for(const order of data.orders){const row=document.createElement('div'),label=document.createElement('strong');label.textContent=order.collection?'Zahlungslink · '+(order.cents/100).toFixed(2)+' € · '+order.id+' · noch kein Küchenauftrag':(order.paid?'Bezahlt · Lieferung ':'Testbestellung ')+(order.number??order.id);row.append(label);if(order.driver_id){const info=document.createElement('p');info.textContent=(data.drivers.find(d=>d.id===order.driver_id)?.display_name||'Fahrer nicht aktiv')+' · '+({assigned:'Zugewiesen',accepted:'Angenommen',dispatched:'Unterwegs',delivered:'Zugestellt'}[order.state]||'');row.append(info);}if(!data.drivers.some(d=>d.id===order.driver_id)){const select=document.createElement('select');select.setAttribute('aria-label','Fahrer auswählen');select.add(new Option('Fahrer auswählen',''));for(const d of data.drivers)select.add(new Option(d.display_name,d.id));const b=document.createElement('button');b.type='button';b.textContent='Zuweisen';b.onclick=async()=>{if(!select.value)return;b.disabled=true;try{await request(order.collection?'collect':'assign',{orderId:order.id,driverId:select.value});await refresh();}catch(e){status.textContent=e.message;b.disabled=false;}};row.append(select,b);}list.append(row);}if(!data.orders.length)list.append('Keine offenen Lieferungen.');;}catch(e){status.textContent=e.message;}}
    form.onsubmit=async e=>{e.preventDefault();if(invite.disabled)return;invite.disabled=true;try{await request('invite',{name:name.value,email:email.value});status.textContent='Einladung zur Mail-Warteschlange hinzugefügt.';form.reset();}catch(e){status.textContent=e.message;}finally{invite.disabled=false;}};
    reload.onclick=refresh;dialog.append(heading,form,reload,locations,list,reports,status,close);document.body.append(dialog);const poll=setInterval(async()=>{if(!current()||!dialog.open){clearInterval(poll);return;}try{renderTracking(await request('overview'));}catch{}},15000);dialog.addEventListener('close',()=>{clearInterval(poll);dialog.remove();},{once:true});dialog.showModal();await refresh();
  }
  window.bnRenderPosDeliveryCatalog = area => {
    if (!area || area.querySelector('[data-pos-delivery-catalog]')) return;
    const card = document.createElement('div');
    card.className = 'modulecard';
    card.dataset.settingsGroup = 'marketplaces';
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.posDeliveryCatalog = '';
    button.textContent = 'Bringness-Liefershop';
    button.onclick = open;
    card.append(button);
    fetch("/api/v1/driver/availability",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(data=>{if(data?.enabled&&card.isConnected){const driver=document.createElement("button");driver.type="button";driver.textContent="Fahrer";driver.onclick=openDriverDispatch;card.append(driver);}}).catch(()=>{});
    area.prepend(card);
    window.bnRenderPosMarketplaces?.(area);
    window.bnRenderSaveTaste?.(area);
  };
})();

