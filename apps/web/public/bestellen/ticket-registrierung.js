import {mountShopRegistration} from '/shop/registration-ui.js?v=provider-registration-20261209';

const endpoint = '/api/v1/shop/provider-registrations';
const host = document.getElementById('provider-registration');
const token = location.hash.slice(1);

async function send(path, payload, signal) {
  const response = await fetch(endpoint + path, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    body: JSON.stringify(payload),
    signal,
  });
  const result = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(), {
      code: result.code,
      retryAfter: Number(response.headers.get('Retry-After')),
    });
  }
  return result;
}

if (window.top !== window.self) {
  host.textContent = 'Öffne die Anbieterregistrierung direkt im Browser.';
} else if (/^[a-f0-9]{64}$/.test(token)) {
  mountShopRegistration({
    host,
    loginDestination: '/bestellen/ticket-anbieter.html',
    successMessage: 'Deine E-Mail-Adresse ist bestätigt und dein Betriebskonto ist angelegt. Melde dich an, um die Händlerfreigabe zu beantragen.',
    request: ({signal, ...payload}) => send('/complete', {...payload, activationToken: token}, signal),
  });
} else {
  const form = document.getElementById('provider-email-form');
  const status = document.getElementById('provider-registration-status');
  const submit = form.querySelector('button');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    status.textContent = 'Anfrage wird verarbeitet …';
    try {
      const result = await send('', {email: form.elements.email.value}, AbortSignal.timeout(15000));
      if (result.accepted !== true) throw new Error();
      status.textContent = 'Wenn du mit dieser Adresse ein neues Konto anlegen kannst, erhältst du einen Bestätigungslink. Prüfe auch den Spam-Ordner. Mit einem bestehenden Konto kannst du dich direkt anmelden.';
    } catch (error) {
      status.textContent = error.code === 'REGISTRATION_LIMIT'
        ? 'Zu viele Anfragen. Bitte versuche es später erneut.'
        : 'Die Anfrage konnte nicht bestätigt werden. Bitte versuche es in einigen Minuten erneut.';
    } finally {
      submit.disabled = false;
    }
  });
}
