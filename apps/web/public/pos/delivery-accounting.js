(() => {
  const query = new URLSearchParams(location.search);
  if (document.documentElement.dataset.bringnessEdition === 'download' || query.get('desktop') === '1' || query.get('edition') === 'download' || window.offlinePOS) return;
  const money = value => (Number(value)/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const method = value => value === 'cash' ? 'Bar' : 'Online';
  const month = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit'}).format(new Date());
  const session = () => { try { return localStorage.getItem('bringness-pos-token') || ''; } catch { return ''; } };
  function mount() {
    const area = document.getElementById('moduleBody');
    if (!session() || !document.getElementById('workspace')?.classList.contains('show') || document.body.dataset.posView !== 'einstellungen' || !area?.querySelector('#posSettingsOperations') || area.querySelector('[data-delivery-accounting]')) return;
    const restaurantId = document.getElementById('restaurant')?.value;
    const mountedSession = session();
    const card = document.createElement('details');
    card.className = 'modulecard'; card.dataset.settingsGroup = 'finance'; card.dataset.deliveryAccounting = 'true';
    card.innerHTML = '<summary style="cursor:pointer;font-weight:700;padding:10px 0">Abrechnung · Lieferdienst</summary><p>Interne Nettoprovisionsübersicht. Aktuell 0 % Provision; kein Einzug. Keine steuerliche Rechnung.</p><form style="display:flex;gap:12px;flex-wrap:wrap;align-items:end"><label>Monat (Europe/Berlin)<input type="month" required data-period></label><button type="submit">Abrechnung laden</button></form><p role="status" data-status></p><div data-result></div>';
    const period = card.querySelector('[data-period]'),status = card.querySelector('[data-status]'),result = card.querySelector('[data-result]');
    const button = card.querySelector('button'); period.value = month();
    let version = 0;
    const valid = (id,account) => id === version && card.isConnected && card.open && document.body.dataset.posView === 'einstellungen' && document.getElementById('restaurant')?.value === restaurantId && session() === account;
    async function load() {
      const id = ++version,account = session(),selectedPeriod = period.value;
      result.replaceChildren(); status.textContent = ''; button.disabled = true;
      try {
        if (!await window.ensurePersonnelAccess?.() || !valid(id,account)) return;
        status.textContent = 'Abrechnung wird geladen…';
        const response = await fetch('/api/v1/pos/delivery-accounting?restaurantId='+encodeURIComponent(restaurantId)+'&period='+encodeURIComponent(selectedPeriod),{headers:{authorization:'Bearer '+account},cache:'no-store'});
        const data = await response.json();
        if (!valid(id,account)) return;
        if (!response.ok) throw Error(data.error || 'Abrechnung konnte nicht geladen werden.');
        if (data.restaurant.id !== restaurantId || data.period !== selectedPeriod) throw Error('Betrieb oder Monat stimmen nicht überein. Bitte erneut laden.');
        const summary = data.summary;
        result.innerHTML = '<h3>'+esc(data.restaurant.name)+' · '+esc(selectedPeriod)+'</h3><p>Bestellungen nach Zahlungsmonat, jeweils aktueller Stand einschließlich bestätigter Stornos und Erstattungen.</p><dl style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px"><dt>Bezahlte Aufträge im Monat</dt><dd>'+esc(summary.orders)+'</dd><dt>Barprovision netto</dt><dd>'+money(summary.cashNetCents)+'</dd><dt>Onlineprovision netto</dt><dd>'+money(summary.onlineNetCents)+'</dd><dt>Bestätigter Onlineeinzug netto</dt><dd>'+money(summary.collectedNetCents)+'</dd></dl>'+
          (data.orders.length ? '<div style="overflow:auto"><table style="width:100%;text-align:left"><caption>Aufträge im Zahlungsmonat</caption><thead><tr><th>Auftrag</th><th>Zahlung</th><th>Status</th><th>Satz</th><th>Provision netto</th></tr></thead><tbody>'+data.orders.map(row=>'<tr><td style="overflow-wrap:anywhere">'+esc(row.order_id)+'</td><td>'+method(row.method)+'</td><td>'+esc(row.status==='cancelled'?'Storniert':'Bezahlt')+'</td><td>'+esc((Number(row.rate_bps)/100).toLocaleString('de-DE'))+' %</td><td>'+money(row.target_net_cents)+'</td></tr>').join('')+'</tbody></table></div>' : '<p>Keine bestätigten bezahlten Lieferaufträge in diesem Monat vorhanden.</p>')+
          '<h3>Forderungen & Gutschriften im Buchungsmonat</h3><p>Negative Beträge sind Gutschriften. Spätere Korrekturen erscheinen im Buchungsmonat; abgeschlossene Abrechnungen bleiben erhalten.</p>'+
          (data.movements.length ? '<ul>'+data.movements.map(row=>'<li style="overflow-wrap:anywhere">'+esc(row.order_id)+' · '+method(row.method)+' · '+money(row.amount_net_cents)+' · Zahlungsmonat '+esc(row.payment_month)+' · '+(row.statement_id?'Abgerechnet':'Noch nicht abgerechnet')+'</li>').join('')+'</ul>' : '<p>Keine Provisionsbewegungen in diesem Buchungsmonat. Bei 0 % entstehen keine Forderungen.</p>')+
          '<h3>Gespeicherte Bar-Monatsabrechnung</h3>'+(data.statement ? '<p>Abgeschlossen · '+esc(data.statement.period)+' · Saldo netto '+money(data.statement.balanceNetCents)+'</p><p style="overflow-wrap:anywhere">Referenz: '+esc(data.statement.id)+'</p>' : '<p>Für diesen Monat liegt keine abgeschlossene Barabrechnung vor.</p>')+
          (data.moreOrders || data.moreMovements ? '<p>Die Einzelansicht ist auf jeweils 100 Einträge begrenzt. Die Summen oben berücksichtigen alle Aufträge des Zahlungsmonats.</p>' : '');
        status.textContent = 'Abrechnung geladen. Es wurde keine Zahlung oder Buchung ausgelöst.';
      } catch (error) { if (valid(id,account)) { result.replaceChildren(); status.textContent = error.message; } }
      finally { if (id === version) button.disabled = false; }
    }
    card.querySelector('form').onsubmit = event => { event.preventDefault(); load(); };
    period.onchange = () => { ++version; result.replaceChildren(); status.textContent = ''; button.disabled = false; };
    card.addEventListener('toggle',() => { if (!card.open) { ++version; result.replaceChildren(); status.textContent = ''; button.disabled = false; } });
    area.append(card); window.bnGroupPosSettings?.(area);
    const guard = setInterval(() => {
      if (!card.isConnected) { clearInterval(guard); return; }
      if (session() !== mountedSession || document.getElementById('restaurant')?.value !== restaurantId || !document.getElementById('workspace')?.classList.contains('show')) { ++version; result.replaceChildren(); card.remove(); clearInterval(guard); }
    },500);
  }
  new MutationObserver(mount).observe(document.body,{childList:true,subtree:true}); mount();
})();
