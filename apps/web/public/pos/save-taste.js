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
      <form>
        <p>Nur Abholung · Zahlung vor Ort</p>
        <label>Titel <input name="title" required maxlength="100" placeholder="Überraschungstüte"></label>
        <label>Beschreibung und Hinweise für die Abholung <textarea name="details" required maxlength="1000" placeholder="z. B. Art der Lebensmittel und Allergenhinweise"></textarea></label>
        <label>Abholadresse <input name="address" required maxlength="220"></label>
        <label>Postleitzahl <input name="postcode" required inputmode="numeric" pattern="[0-9]{5}" maxlength="5"></label>
        <label>Preis (€) <input name="price" type="number" min="0.01" max="1000" step="0.01" required></label>
        <label>Stückzahl <input name="quantity" type="number" min="1" max="200" required></label>
        <label>Abholung ab (Ortszeit) <input name="start" type="datetime-local" required></label>
        <label>Abholung bis (Ortszeit) <input name="end" type="datetime-local" required></label>
        <button>Veröffentlichen</button>
      </form>
      <p role="status"></p>
      <h3>Angebote und Reservierungen</h3>
      <button type="button" data-refresh>Aktualisieren</button>
      <section data-save-taste-offers></section>`;
    dialog.querySelector('.pos-delivery-heading button').onclick = () => dialog.close();
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
    const status = dialog.querySelector('[role=status]');
    const list = dialog.querySelector('[data-save-taste-offers]');
    const form = dialog.querySelector('form');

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
          text('p',`${time.formatRange(new Date(offer.pickup_start),new Date(offer.pickup_end))} · ${offer.remaining} verfügbar`));
        if (offer.paused) card.append(text('p','Für neue Reservierungen geschlossen.'));
        else if (Date.parse(offer.pickup_end) > Date.now() && offer.remaining) {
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
    async function save(body,control) {
      control.disabled = true;
      status.textContent = '';
      try {
        if (window.ensurePersonnelAccess && !await window.ensurePersonnelAccess()) {
          status.textContent = 'Bitte den Einstellungsbereich erneut mit der PIN freigeben.';
          return;
        }
        await request(body);
        if (body.action === 'publish') form.reset();
        status.textContent = body.action === 'publish' ? 'Angebot veröffentlicht.' : 'Gespeichert.';
        await refresh();
      } catch (error) {
        status.textContent = error.message || 'Speichern fehlgeschlagen.';
      } finally {
        control.disabled = false;
      }
    }
    form.onsubmit = event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      save({...values,action:'publish',priceCents:Math.round(Number(values.price)*100),quantity:Number(values.quantity),
        start:new Date(values.start).toISOString(),end:new Date(values.end).toISOString()},form.querySelector('button'));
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
