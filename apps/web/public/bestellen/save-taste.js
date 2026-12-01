const params = new URLSearchParams(location.search);
const elements = Object.fromEntries(['back','language','pickup','search','location-label','find','status','shops','offers','confirmation']
  .map(id => [id,document.getElementById(id)]));
const dictionaries = {
  de:{toggle:'English',pickup:'Nur Abholung',postcode:'Postleitzahl',find:'Angebote finden',shops:'Alle Shops',
    empty:'Aktuell gibt es für diese Postleitzahl keine Abholangebote.',error:'Angebote konnten nicht geladen werden.',
    distance:'Entfernung ca.',view:'Shop öffnen',from:'Ab',reserve:'Eine Tüte reservieren',pay:'Zahlung bei Abholung',
    confirm:'Reservierung bestätigt',code:'Abholcode',unavailable:'Dieses Angebot ist gerade nicht mehr verfügbar.',
    retry:'Die Reservierung konnte nicht bestätigt werden. Bitte versuche es erneut.', count:n=>`Noch verfügbar: ${n}`},
  en:{toggle:'Deutsch',pickup:'Pickup only',postcode:'Postal code',find:'Find offers',shops:'All shops',
    empty:'There are no pickup offers for this postal code right now.',error:'Offers could not be loaded.',
    distance:'Approx. distance',view:'Open shop',from:'From',reserve:'Reserve one bag',pay:'Pay on pickup',
    confirm:'Reservation confirmed',code:'Pickup code',unavailable:'This offer is no longer available.',
    retry:'Your reservation could not be confirmed. Please try again.', count:n=>`Available: ${n}`}
};
let lang = localStorage.getItem('bringness-delivery-language') === 'en' ? 'en' : 'de';
let offers = [];
const requestedShop = params.get('shop');
let selectedShop = requestedShop;
let confirmation;
let requestVersion = 0;
let statusKey;
const requests = new Map();
const input = elements.search.elements.postcode;
input.value = params.get('postcode') ?? '';
const returnParams = new URLSearchParams(params);
returnParams.delete('shop');
if (requestedShop) {
  returnParams.set('category','save-taste');
  returnParams.set('mode','pickup');
}
elements.back.href = '/bestellen/?' + returnParams;

function node(tag,textValue) {
  const element = document.createElement(tag);
  element.textContent = textValue;
  return element;
}
function money(cents) {
  return new Intl.NumberFormat(lang,{style:'currency',currency:'EUR'}).format(cents/100);
}
function pickupWindow(offer) {
  const formatter = new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});
  return formatter.formatRange(new Date(offer.pickup_start),new Date(offer.pickup_end));
}
function button(label,action) {
  const element = node('button',label);
  element.type = 'button';
  element.addEventListener('click',action);
  return element;
}

function render() {
  const t = dictionaries[lang];
  document.documentElement.lang = lang;
  elements.language.textContent = t.toggle;
  elements.pickup.textContent = t.pickup;
  elements['location-label'].firstChild.nodeValue = t.postcode + ' ';
  elements.find.textContent = t.find;
  elements.status.textContent = t[statusKey] ?? '';
  elements.shops.textContent = t.shops;
  elements.shops.hidden = !selectedShop && !requestedShop;
  elements.offers.replaceChildren();
  if (selectedShop) {
    for (const offer of offers.filter(item => item.restaurant_id === selectedShop)) {
      const card = node('article','');
      card.append(node('h2',offer.title),node('p',offer.details),node('p',offer.name),
        node('p',offer.address),node('p',pickupWindow(offer)),node('p',t.count(offer.remaining)),
        node('p',`${money(offer.price_cents)} · ${t.pay}`),button(t.reserve,event=>reserve(offer,event.currentTarget)));
      elements.offers.append(card);
    }
  } else {
    const groups = new Map();
    for (const offer of offers) {
      if (!groups.has(offer.restaurant_id)) groups.set(offer.restaurant_id,[]);
      groups.get(offer.restaurant_id).push(offer);
    }
    for (const [id,items] of groups) {
      const first = items[0];
      const card = node('article','');
      card.append(node('h2',first.name),node('p',first.address),node('p',pickupWindow(first)),
        node('p',t.distance+' '+new Intl.NumberFormat(lang,{style:'unit',unit:'kilometer'}).format(first.distanceKm)),
        node('p',t.from+' '+money(Math.min(...items.map(item=>item.price_cents)))),
        button(t.view,()=>{
          selectedShop = id;
          render();
          elements.shops.focus();
        }));
      elements.offers.append(card);
    }
  }
  elements.confirmation.hidden = !confirmation;
  if (confirmation) {
    elements.confirmation.replaceChildren(node('h2',t.confirm),node('p',confirmation.name+' · '+confirmation.title),
      node('p',confirmation.address),node('p',pickupWindow(confirmation)),
      node('p',`${money(confirmation.price_cents)} · ${t.pay}`),node('strong',t.code+' '+confirmation.code));
  }
}

async function load() {
  const version = ++requestVersion;
  try {
    const response = await fetch('/api/v1/save-taste?postcode='+encodeURIComponent(input.value));
    if (!response.ok) throw Error();
    const data = await response.json();
    if (version !== requestVersion) return;
    offers = requestedShop ? data.offers.filter(item=>item.restaurant_id === requestedShop) : data.offers;
    if (!offers.some(item=>item.restaurant_id === selectedShop)) selectedShop = null;
    statusKey = offers.length ? undefined : 'empty';
  } catch {
    if (version !== requestVersion) return;
    offers = [];
    selectedShop = null;
    statusKey = 'error';
  }
  render();
}

async function reserve(offer,control) {
  control.disabled = true;
  const requestId = requests.get(offer.id) ?? crypto.randomUUID();
  requests.set(offer.id,requestId);
  try {
    const response = await fetch('/api/v1/save-taste',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({offerId:offer.id,requestId})
    });
    if (response.status === 409) {
      requests.delete(offer.id);
      await load();
      statusKey = 'unavailable';
      render();
      return;
    }
    if (!response.ok) throw Error();
    confirmation = (await response.json()).reservation;
    requests.delete(offer.id);
    await load();
    elements.confirmation.scrollIntoView({block:'nearest'});
  } catch {
    statusKey = 'retry';
    elements.status.textContent = dictionaries[lang][statusKey];
  } finally {
    control.disabled = false;
  }
}

elements.search.addEventListener('submit',event=>{
  event.preventDefault();
  selectedShop = requestedShop;
  load();
});
elements.shops.addEventListener('click',()=>{
  if (requestedShop) return location.assign(elements.back.href);
  selectedShop = null;
  render();
  elements.offers.querySelector('button')?.focus();
});
elements.language.addEventListener('click',()=>{
  lang = lang === 'de' ? 'en' : 'de';
  localStorage.setItem('bringness-delivery-language',lang);
  render();
});
render();
if (input.validity.valid) load();
