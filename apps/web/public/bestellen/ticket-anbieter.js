import { mountShopLogin } from '/shop/account-login-ui.js';
import { createMarketClient } from '/shop/market-client.js';

const login = document.getElementById('ticket-provider-login');
const actions = document.getElementById('ticket-provider-actions');
const status = document.getElementById('ticket-provider-status');
const tokenKey = 'bringness-shop-token';
let loginForm;

function clear() {
  loginForm?.dispose();
  loginForm = undefined;
  status.textContent = '';
}

const market = createMarketClient({ window, onPrivacy: clear });

function showLogin() {
  loginForm = mountShopLogin({
    host: login,
    storage: localStorage,
    destination: '/bestellen/ticket-anbieter.html',
    destinationLabel: 'Zum Anbieterzugang',
    authenticatedMessage: 'Angemeldet. Die Händlerfreigabe wird geprüft.',
    onAuthenticated: checkAccess,
  });
  const submit = login.querySelector('button[type="submit"]');
  const controls = actions.content.cloneNode(true);
  controls.querySelector('.provider-actions').prepend(submit);
  login.querySelector('form').append(controls);
}

async function checkAccess() {
  clear();
  try {
    status.textContent = 'Händlerfreigabe wird geprüft …';
    const seller = await market.call('/seller-profile', { auth: true });
    status.textContent = seller.status === 'approved'
      ? 'Dein Betrieb ist freigegeben. Die Erfassung von Ticket- und Kartenangeboten ist hier noch nicht verfügbar.'
      : 'Für dieses Konto liegt keine aktive Händlerfreigabe vor. Wende dich für den Zugang zu Tickets und Karten an das Bringness-Team.';
    if (seller.status !== 'approved') {
      const link = document.createElement('a');
      link.href = 'mailto:info@bringness.de?subject=Tickets%20und%20Karten%20%E2%80%93%20H%C3%A4ndlerfreigabe';
      link.textContent = 'Händlerfreigabe per E-Mail anfragen';
      status.append(' ', link);
    }
  } catch (error) {
    if (document.hidden || error.code === 'ACCOUNT_CHANGED') return;
    if (error.code === 'UNAUTHORIZED') {
      status.textContent = 'Melde dich mit deinem Bringness-Geschäftskonto an.';
      showLogin();
      return;
    }
    status.textContent = 'Die Händlerfreigabe konnte nicht geprüft werden. Lade die Seite erneut.';
  }
}

if (window.top === window.self) {
  window.addEventListener('pageshow', event => { if (event.persisted) checkAccess(); });
  window.addEventListener('storage', event => {
    if (!document.hidden && (event.key === tokenKey || event.key === null)) checkAccess();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAccess(); });
  checkAccess();
}
