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
  }
  async function open() {
    const restaurantId = restaurant?.value;
    const session = token();
    if (!restaurantId || !session) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'pos-delivery-dialog';
    dialog.innerHTML = `<form novalidate>
      <header><h2>Lieferdienst</h2><button type="button" aria-label="Schließen">×</button></header>
      <p role="status">Einstellungen werden geladen …</p>
      <fieldset disabled>
        <legend>Auf bringness.de anbieten</legend>
        <label><input type="checkbox" name="enabled"> Standort veröffentlichen</label>
        <label>Shopkategorie <select name="category"><option value="essen">Essen</option><option value="lebensmittel">Lebensmittel</option><option value="kiosk">Kiosk &amp; Presse</option><option value="blumen">Blumen</option><option value="mode">Mode</option></select></label>
        <label><input type="checkbox" name="pickup"> Abholung</label>
        <label>PLZ des Abholstandorts <input name="postcode" inputmode="numeric" pattern="[0-9]{5}"></label>
        <label><input type="checkbox" name="delivery"> Lieferung</label>
        <label>Liefer-PLZ (durch Komma oder Leerzeichen getrennt) <textarea name="zones" rows="2" maxlength="4000"></textarea></label>
        <label>Voraussichtliche Dauer (Min.) <input name="minutes" type="number" min="1" max="1440" required></label>
        <label>Liefergebühr (€) <input name="feeCents" type="number" min="0" max="1000" step="0.01" required></label>
        <label>Mindestbestellwert für Lieferung (€) <input name="minimumCents" type="number" min="0" max="10000" step="0.01" required></label>
        <details><summary>Öffnungszeiten</summary>
          <p>Berliner Ortszeit. Ein leeres Feld bedeutet Ruhetag. Ohne Einträge wird kein Öffnungsstatus angezeigt.</p>
          <div data-opening-hours></div>
        </details>
        <details><summary>Kategorien</summary><div data-rules="groups"></div></details>
        <details><summary>Einzelne Artikel</summary><div data-rules="items"></div></details>
        <button type="submit">Speichern</button>
      </fieldset>
    </form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form');
    const fields = form.elements;
    const status = dialog.querySelector('[role=status]');
    const fieldset = dialog.querySelector('fieldset');
    const close = dialog.querySelector('header button');
    close.onclick = () => dialog.close();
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
      if (!response.ok) throw Error(data.error || 'Lieferdienst derzeit nicht verfügbar.');
      if (!current()) throw Error('Bitte den Standort erneut öffnen.');
      return data;
    }
    try {
      const {settings,items,groups,version} = await request();
      let revision = version;
      for (const key of ['enabled','delivery','pickup']) fields[key].checked = settings[key];
      for (const key of ['category','postcode','minutes']) fields[key].value = settings[key];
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
      const containers = Object.fromEntries(['groups','items'].map(key => [key,form.querySelector('[data-rules="'+key+'"]')]));
      const groupNames = new Map(groups.map(group => [group.id,group.name]));
      for (const group of groups) addRule(containers.groups,group,settings.groups[group.id],false);
      for (const item of items) {
        const group = groupNames.get(item.categoryId);
        addRule(containers.items,{...item,name:group ? item.name+' · '+group : item.name},settings.items[item.id],true);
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
        if (zones.length > 500) invalid.set(fields.zones,'Gib höchstens 500 Liefer-PLZ ein.');
        else if (zones.some(zone => !postcodePattern.test(zone)) ||
                 (fields.enabled.checked && fields.delivery.checked && !zones.length)) {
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
      status.textContent = 'Artikelpreise werden aus der Kasse übernommen.';
      fieldset.disabled = false;
      form.onsubmit = async event => {
        event.preventDefault();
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
        const draft = {version:revision};
        for (const key of ['enabled','delivery','pickup']) draft[key] = fields[key].checked;
        for (const key of ['category','postcode']) draft[key] = fields[key].value;
        draft.zones = fields.zones.value.split(/[\s,;]+/).filter(Boolean);
        const openingHours = hours.map(input => input.value);
        draft.hours = openingHours.some(Boolean) ? openingHours : null;
        draft.minutes = fields.minutes.valueAsNumber;
        for (const key of ['feeCents','minimumCents']) draft[key] = Math.round(fields[key].valueAsNumber*100);
        for (const key of ['items','groups']) draft[key] = Object.fromEntries(
          [...containers[key].querySelectorAll('select')].filter(select => select.value).map(select => [select.dataset.id,select.value])
        );
        fieldset.disabled = true;
        status.textContent = 'Wird gespeichert …';
        try {
          revision = (await request(draft)).version;
          status.textContent = 'Einstellungen gespeichert.';
        } catch (error) {
          status.textContent = error.message;
          status.scrollIntoView?.({block:'nearest'});
        } finally {
          fieldset.disabled = false;
        }
      };
    } catch (error) {
      status.textContent = error.message;
    }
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
    area.prepend(card);
  };
})();
