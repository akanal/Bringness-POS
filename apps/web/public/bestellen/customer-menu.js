(() => {
  const menu = document.getElementById('orderingMenu');
  const dialog = document.getElementById('customerTools');
  const title = document.getElementById('customerToolsTitle');
  const copy = document.getElementById('customerToolsCopy');
  const form = document.getElementById('orderingLoginForm');
  const submit = form.querySelector('button');
  const action = document.getElementById('orderingAccountAction');
  const support = document.getElementById('orderingSupport');
  const status = document.getElementById('orderingAccountStatus');
  const close = document.getElementById('customerToolsClose');
  const labels = {account: 'Kundenkonto', rewards: 'Prämien', stamps: 'Stempelkarten', help: 'Hilfe'};
  const empty = {
    rewards: 'Für dein Kundenkonto sind derzeit keine Prämien verfügbar.',
    stamps: 'Für dein Kundenkonto sind derzeit keine Stempelkarten verfügbar.'
  };
  let view = 0;

  async function request(route = '', payload) {
    const response = await fetch('/api/v1/ordering-account' + route, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: payload === undefined ? {} : {'Content-Type': 'application/json'},
      body: payload === undefined ? undefined : JSON.stringify(payload),
      cache: 'no-store'
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error), {status: response.status});
    return data;
  }

  function report(message) {
    status.textContent = message;
    status.hidden = !message;
  }

  function showLogin(preview = false) {
    if (preview) {
      copy.textContent = 'Melde dich für die Vorschau mit einem neuen Testkonto an.';
      setAction('Mit Testkonto anmelden', () => perform('/preview-login', {}, 'account'));
      return;
    }
    copy.textContent = 'Melde dich mit einem einmaligen Link per E-Mail an.';
    form.hidden = false;
  }

  function setAction(label, handler) {
    action.textContent = label;
    action.onclick = handler;
    action.hidden = false;
  }

  async function perform(route, payload, key) {
    const current = view;
    action.disabled = true;
    try {
      await request(route, payload);
      if (view === current) await open(key);
    } catch (error) {
      if (view === current) report(error.status && error.message || 'Die Testaktion konnte nicht bestätigt werden.');
    } finally {
      action.disabled = false;
    }
  }

  async function open(key) {
    const current = ++view;
    menu.open = false;
    title.textContent = labels[key];
    copy.textContent = '';
    report('');
    form.hidden = action.hidden = support.hidden = true;
    if (!dialog.open) dialog.showModal();
    close.focus();
    if (key === 'help') {
      copy.textContent = 'Wähle deinen Bestellort und einen Shop. Im Menü findest du deinen Warenkorb und den Status deiner aktuellen Bestellung.';
      support.hidden = false;
      return;
    }
    copy.textContent = 'Wird geladen …';
    try {
      if (key !== 'account') {
        const progress = await request('/benefits');
        if (view !== current) return;
        if (!progress.available) {
          copy.textContent = empty[key];
          return;
        }
        copy.textContent = key === 'stamps'
          ? `${progress.stamps} von ${progress.target} Stempeln für eine Testprämie.`
          : `${Math.floor(progress.stamps / progress.target)} Testprämien verfügbar. ${progress.redeemed} eingelöst.`;
        if (key === 'stamps') {
          const eventId = crypto.randomUUID();
          setAction('Testbestellung abschließen', () => perform('/preview-stamp', {eventId}, key));
        } else if (progress.stamps >= progress.target) {
          setAction('Testprämie einlösen', () => perform('/preview-redeem', {}, key));
        }
        return;
      }
      const {account, preview} = await request();
      if (view !== current) return;
      if (!account) return showLogin(preview);
      copy.textContent = preview ? 'Mit einem Testkonto angemeldet.' : 'Angemeldet als ' + account.email;
      setAction('Abmelden', async () => {
        action.disabled = true;
        try {
          await request('/logout', {});
          if (current === view) void open('account');
        } catch {
          if (current === view) report('Abmelden fehlgeschlagen. Bitte versuche es erneut.');
        } finally {
          action.disabled = false;
        }
      });
    } catch (error) {
      if (view !== current) return;
      if (error.status === 401 && key !== 'account') return open('account');
      copy.textContent = 'Das Kundenkonto ist derzeit nicht erreichbar.';
    }
  }

  document.querySelectorAll('[data-customer-tool]').forEach(button => {
    button.addEventListener('click', () => void open(button.dataset.customerTool));
  });
  close.onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    view++;
    form.reset();
    if (!menu.hidden) menu.querySelector('summary').focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const current = view;
    submit.disabled = true;
    try {
      await request('/link', {email: form.elements.email.value});
      if (view === current) report('Schau in dein E-Mail-Postfach. Der Anmeldelink gilt 15 Minuten.');
    } catch (error) {
      if (view === current) report(error.status && error.message || 'Der Anmeldelink konnte nicht gesendet werden.');
    } finally {
      submit.disabled = false;
    }
  });

  window.addEventListener('pageshow', event => {
    if (event.persisted && dialog.open) dialog.close();
  });

  const login = /^#anmeldung=([a-f0-9]{64})$/.exec(location.hash);
  if (!login) return;
  history.replaceState(history.state, '', location.pathname + location.search);
  title.textContent = labels.account;
  copy.textContent = 'Bestätige die Anmeldung auf diesem Gerät.';
  dialog.showModal();
  setAction('Anmeldung bestätigen', async () => {
    const current = view;
    action.disabled = true;
    try {
      await request('/confirm', {token: login[1]});
      if (view !== current) return;
      await open('account');
      if (menu.hidden) {
        support.href = '/bestellen/';
        support.textContent = 'Zur Bestellung';
        support.hidden = false;
      }
    } catch (error) {
      if (view === current) report(error.status && error.message || 'Die Anmeldung konnte nicht bestätigt werden.');
    } finally {
      action.disabled = false;
    }
  });
})();
