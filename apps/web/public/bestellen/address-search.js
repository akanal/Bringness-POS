(() => {
  if (!['sandbox-bestellen.bringness.de', 'bringness-pos.de', 'www.bringness-pos.de', 'bringness.de', 'www.bringness.de'].includes(location.hostname)) return;

  const form = document.getElementById('search');
  const postcode = form.elements.postcode;
  const input = document.getElementById('addressSearch');
  const suggestions = document.getElementById('addressSuggestions');
  const message = document.getElementById('addressMessage');
  const locate = document.getElementById('useLocation');
  const isPostcode = value => /^\d{5}$/.test(value);
  const readPostcode = value => value.match(/(?:^|[\s,])(\d{5})(?=$|[\s,])/)?.[1] ?? '';
  let request;
  let timer;
  let revision = 0;
  let chosen;
  const deliveryPointKey = 'bringness-delivery-point';

  const searchParams = new URLSearchParams(location.search);
  const fromSearch = isPostcode(searchParams.get('postcode') || '') && (['delivery','pickup'].includes(searchParams.get('mode') || '') || searchParams.get('category') === 'save-taste');
  if (!fromSearch) postcode.value = '';
  if (!input.value.trim()) input.value = postcode.value;
  // A deliberately selected alternative survives same-tab shop navigation.
  try {
    const saved=JSON.parse(sessionStorage.getItem(deliveryPointKey));
    if(saved?.postcode===postcode.value && saved.label && !saved.fromMainAddress &&
       Number.isFinite(saved.latitude) && Number.isFinite(saved.longitude)){
      chosen={label:saved.label,zip:saved.postcode,point:{latitude:saved.latitude,longitude:saved.longitude}};
      input.value=saved.label;
    }
  }catch{}
  postcode.required = false;
  document.getElementById('postcodeField').hidden = true;
  document.getElementById('addressField').hidden = false;
  document.getElementById('addressTools').hidden = false;

  function reset() {
    revision += 1;
    request?.abort();
    clearTimeout(timer);
    if (suggestions.childNodes.length) suggestions.replaceChildren();
    suggestions.hidden = true;
    locate.disabled = false;
    if (message.textContent) message.textContent = '';
    return revision;
  }

  async function lookup(path, params, current) {
    const controller = new AbortController();
    request?.abort();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const url = new URL(path, 'https://photon.komoot.io');
      url.search = new URLSearchParams({...params, lang:'de', limit:'6'});
      const response = await fetch(url, {signal:controller.signal, referrerPolicy:'no-referrer'});
      if (!response.ok) throw Error('Adresssuche fehlgeschlagen');
      const result = await response.json();
      if (current !== revision) return;

      const matches = new Map();
      for (const {properties: place, geometry} of result.features) {
        if (place.countrycode !== 'DE' || !isPostcode(place.postcode)) continue;
        const street = place.street || (place.type === 'street' ? place.name : '');
        if (!street && !place.city) continue;
        const label = [[street, street && place.housenumber].filter(Boolean).join(' '),
          [place.postcode, place.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
        const [longitude,latitude] = geometry?.type === 'Point' ? geometry.coordinates : [];
        const point = place.housenumber && Number.isFinite(latitude) && Number.isFinite(longitude) ?
          {latitude,longitude} : null;
        matches.set(label, {zip: place.postcode, point});
      }
      if (!matches.size) {
        message.textContent = 'Keine passende Adresse gefunden. Ergänze den Ort oder gib die PLZ ein.';
        return;
      }
      for (const [label, {zip,point}] of matches) {
        const item = document.createElement('li');
        const option = document.createElement('button');
        option.type = 'button';
        option.textContent = label;
        option.addEventListener('click', () => {
          reset();
          chosen = {label, zip, point};
          input.value = label;
          postcode.value = zip;
          input.focus();
          form.requestSubmit();
        });
        item.append(option);
        suggestions.append(item);
      }
      suggestions.hidden = false;
      message.textContent = 'Wähle einen der Adressvorschläge aus.';
    } catch {
      if (current === revision) message.textContent = 'Adresssuche gerade nicht verfügbar. Du kannst direkt eine PLZ eingeben.';
    } finally {
      clearTimeout(timeout);
      if (current === revision) locate.disabled = false;
    }
  }

  input.addEventListener('input', () => {
    const current = reset();
    const value = input.value.trim();
    chosen = undefined;
    postcode.value = readPostcode(value);
    if (value.length >= 4 && /\p{L}/u.test(value)) {
      timer = setTimeout(() => lookup('/api/', {q:value, countrycode:'DE'}, current), 400);
    }
  });

  form.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !suggestions.hidden) {
      event.preventDefault();
      reset();
      input.focus();
    }
    if (event.key === 'ArrowDown' && event.target === input && !suggestions.hidden) {
      event.preventDefault();
      suggestions.querySelector('button')?.focus();
    }
  });

  form.addEventListener('bringness:use-address', event => {
    const {label,postcode:zip,latitude,longitude} = event.detail;
    reset();
    chosen = {label,zip,point:{latitude,longitude}};
    input.value = label;
    postcode.value = zip;
    form.requestSubmit();
  });

  form.addEventListener('submit', event => {
    const value = input.value.trim();
    postcode.value = chosen?.label === value ? chosen.zip : readPostcode(value);
    const selected = chosen?.label === value && chosen.point;
    const needsAddress = form.dataset.requireDeliveryAddress === 'true' && form.elements.mode.value === 'delivery';
    if (needsAddress && !selected) {
      event.preventDefault();
      if (!suggestions.hidden) {
        message.textContent = 'Wähle die vollständige Lieferadresse aus den Vorschlägen.';
        suggestions.querySelector('button')?.focus();
      } else {
        const current = reset();
        message.textContent = 'Gib Straße, Hausnummer und PLZ ein. Wähle anschließend die Adresse aus den Vorschlägen.';
        if (value.length >= 4 && /\p{L}/u.test(value)) void lookup('/api/', {q:value, countrycode:'DE'}, current);
        input.focus();
      }
      return;
    }
    if (postcode.value) {
      const save = document.getElementById('saveCustomerAddress');
      if (selected && save?.checked && !save.closest('label').hidden && !form.dataset.addressSaveConfirmed) {
        event.preventDefault();
        if (form.dataset.addressSavePending) return;
        form.dataset.addressSavePending = 'true';
        form.dispatchEvent(new CustomEvent('bringness:save-address',{detail:{
          address:{label:value,postcode:postcode.value,...chosen.point},
          complete(error) {
            delete form.dataset.addressSavePending;
            if (error) { message.textContent = error; return; }
            if (input.value.trim() !== value) return;
            form.dataset.addressSaveConfirmed = 'true';
            try { form.requestSubmit(); } finally { delete form.dataset.addressSaveConfirmed; }
          }
        }}));
        return;
      }
      if (selected) form.dispatchEvent(new CustomEvent('bringness:address-selected',{detail:{postcode:postcode.value}}));
      try {
        if (chosen?.label === value && chosen.point) {
          sessionStorage.setItem(deliveryPointKey,JSON.stringify({postcode:chosen.zip,label:chosen.label,accountAddress:!document.getElementById('saveCustomerAddressLabel').hidden,...chosen.point}));
        } else {
          sessionStorage.removeItem(deliveryPointKey);
        }
      } catch {}
      return;
    }

    event.preventDefault();
    if (!suggestions.hidden) {
      suggestions.querySelector('button')?.focus();
      return;
    }
    const current = reset();
    if (value.length >= 4 && /\p{L}/u.test(value)) {
      message.textContent = 'Adresse wird gesucht …';
      void lookup('/api/', {q:value, countrycode:'DE'}, current);
    } else {
      message.textContent = 'Gib eine Adresse oder eine fünfstellige PLZ ein.';
      input.focus();
    }
  });

  locate.addEventListener('click', () => {
    const current = reset();
    if (!navigator.geolocation) {
      message.textContent = 'Die Standorterkennung ist nicht verfügbar. Gib deine Adresse oder PLZ ein.';
      return;
    }
    locate.disabled = true;
    message.textContent = 'Standort wird ermittelt …';
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (current !== revision) return;
      void lookup('/reverse', {lat:String(coords.latitude), lon:String(coords.longitude)}, current);
    }, () => {
      if (current !== revision) return;
      locate.disabled = false;
      message.textContent = 'Der Standort konnte nicht ermittelt werden. Gib deine Adresse oder PLZ ein.';
    }, {timeout:8000, maximumAge:60000});
  });
})();
