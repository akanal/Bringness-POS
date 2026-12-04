(() => {
  window.bnRenderLoyaltyPreview = async area => {
    if (area.querySelector('[data-pos-loyalty-preview]')) return;
    const restaurantId = document.getElementById('restaurant')?.value;
    const token = localStorage.getItem('bringness-pos-token');
    if (!restaurantId || !token) return;

    const url = '/api/v1/ordering-account/preview-card-settings?restaurantId=' + encodeURIComponent(restaurantId);
    async function request(target) {
      const saving = target !== undefined;
      const response = await fetch(url, {
        method: saving ? 'POST' : 'GET',
        headers: {Authorization: 'Bearer ' + token, ...(saving ? {'Content-Type': 'application/json'} : {})},
        body: saving ? JSON.stringify({target}) : undefined,
        cache: 'no-store'
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      return data;
    }

    let settings;
    try {
      settings = await request();
    } catch {
      return;
    }
    const currentRestaurant = () => document.getElementById('restaurant')?.value === restaurantId;
    if (!area.isConnected || !currentRestaurant() || area.querySelector('[data-pos-loyalty-preview]')) return;

    const card = document.createElement('div');
    card.className = 'modulecard';
    card.dataset.settingsGroup = 'business';
    card.dataset.posLoyaltyPreview = '';
    card.innerHTML = `
      <h3>Stempelkarte im Testbetrieb</h3>
      <form>
        <label>Stempel pro Karte <input name="target" type="number" min="1" step="1" required></label>
        <button type="submit">Speichern</button>
        <p role="status"></p>
      </form>`;
    const form = card.querySelector('form');
    const input = form.elements.target;
    const button = form.querySelector('button');
    const status = form.querySelector('[role=status]');
    input.max = settings.maxTarget;
    input.value = settings.target;
    form.onsubmit = async event => {
      event.preventDefault();
      if (!currentRestaurant()) {
        status.textContent = 'Öffne die Einstellungen für den ausgewählten Betrieb erneut.';
        return;
      }
      button.disabled = true;
      status.textContent = '';
      try {
        const saved = await request(input.valueAsNumber);
        status.textContent = saved.target + ' Stempel pro Karte gespeichert.';
      } catch (error) {
        status.textContent = error.message || 'Speichern fehlgeschlagen.';
      } finally {
        button.disabled = false;
      }
    };
    area.querySelector('[data-pos-delivery-catalog]').closest('.modulecard').after(card);
  };
})();
