const params = new URLSearchParams(location.search);
const elements = Object.fromEntries(['back','pickup-shop','language','pickup','save-taste-title','status','shops','offers','confirmation','offer-heading','pickup-heading','pickup-instructions']
  .map(id => [id,document.getElementById(id)]));
const dictionaries = {
  de:{toggle:'English',pickup:'Nur Abholung',shops:'← Alle Shops',loading:'Abholangebote werden geladen …',
    empty:'Dieser Shop hat aktuell keine Abholangebote.',error:'Angebote konnten nicht geladen werden.',
    offers:'Abholangebote',pickupHeading:'So läuft die Abholung',instructions:'Reserviere deine Tüte und zeige deinen Abholcode im angegebenen Zeitfenster vor.',address:'Abholadresse',time:'Abholzeit',reserve:'Eine Tüte reservieren',pay:'Simulierte Vormerkung',
    confirm:'Danke für deine Reservierung!',number:'Reservierungsnummer',showCode:'Zeige den QR-Code oder Abholcode bei der Abholung vor.',code:'Abholcode',qr:'QR-Code für die Abholung',unavailable:'Dieses Angebot ist gerade nicht mehr verfügbar.',
    retry:'Die Reservierung konnte nicht bestätigt werden. Bitte versuche es erneut.', count:n=>`Noch verfügbar: ${n}`},
  en:{toggle:'Deutsch',pickup:'Pickup only',shops:'← All shops',loading:'Loading pickup offers …',
    empty:'This shop has no pickup offers right now.',error:'Offers could not be loaded.',
    offers:'Pickup offers',pickupHeading:'How pickup works',instructions:'Reserve your bag and show your pickup code during the pickup window.',address:'Pickup address',time:'Pickup window',reserve:'Reserve one bag',pay:'Simulated authorization',
    confirm:'Thank you for your reservation!',number:'Reservation number',showCode:'Show the QR code or pickup code when collecting your order.',code:'Pickup code',qr:'Pickup QR code',unavailable:'This offer is no longer available.',
    retry:'Your reservation could not be confirmed. Please try again.', count:n=>`Available: ${n}`}
};
let lang = localStorage.getItem('bringness-delivery-language') === 'en' ? 'en' : 'de';
let offers = [];
const requestedShop = params.get('shop');
let confirmation;
let statusKey = 'loading';
const requests = new Map();
const pending = new Set();
let reviewOffer;
const reviewPage=document.getElementById('orderReview');
const reviewHash='#bestelluebersicht';
const postcode = params.get('postcode') ?? '';
const overview = '/bestellen/?' + new URLSearchParams({category:'save-taste',mode:'pickup',postcode});
elements.shops.href = overview;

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
  elements['save-taste-title'].textContent = offers[0]?.name ?? confirmation?.name ?? 'Save & Taste';
  elements.status.textContent = t[statusKey] ?? '';
  elements.shops.textContent = t.shops;
  elements['offer-heading'].textContent = t.offers;
  elements['pickup-heading'].textContent = t.pickupHeading;
  elements['pickup-instructions'].textContent = t.instructions;
  elements.offers.replaceChildren();
  for (const offer of offers) {
    const card = node('article','');
    const reserveButton = button(lang==='de'?'Zur Bestellübersicht':'Review order',()=>openReview(offer));
    const live = offer.paymentMode === 'live';

    reserveButton.disabled = pending.has(offer.id);
    const details = node('dl','');
    details.append(node('dt',t.address),node('dd',offer.address),
      node('dt',t.time),node('dd',pickupWindow(offer)));
    if (offer.sales_end) details.append(node('dt',lang === 'de' ? 'Bestellschluss' : 'Order deadline'),
      node('dd',new Intl.DateTimeFormat(lang,{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(offer.sales_end))));
    const action = node('div','');
    action.className = 'pickup-offer-action';
    if (offer.retail_value_cents > offer.price_cents) {
      const savings = offer.retail_value_cents - offer.price_cents;
      action.append(node('strong', lang === 'de' ? `Du sparst ${money(savings)}` : `You save ${money(savings)}`));
      action.append(node('small',(document.documentElement.lang === 'en' ? 'Regular value: ' : 'Regulärer Warenwert: ')+money(offer.retail_value_cents)));
    }
    action.append(node('strong',money(offer.price_cents)),reserveButton);
    if (live) action.append(node('small',lang === 'de'
      ? 'Der Betrag wird auf deiner Karte vorgemerkt und beim Abholscan abgebucht.'
      : 'The amount is authorized on your card and charged when your pickup code is scanned.'));
    const info = document.createElement('details');
    info.append(node('summary',lang === 'de' ? 'Zutaten, Allergene und Zusatzstoffe' : 'Ingredients, allergens and additives'),
      node('p',lang === 'de'
        ? 'Der Inhalt der Tüte kann variieren. Bitte frage vor der Reservierung beim Shop nach Zutaten, Allergenen und Zusatzstoffen. Fehlende Angaben bedeuten nicht allergenfrei.'
        : 'Bag contents may vary. Ask the shop about ingredients, allergens and additives before reserving. Missing information does not mean allergen-free.'));
    card.append(node('h3',offer.title),node('p',offer.details),info,details,node('p',t.count(offer.remaining)),action);
    elements.offers.append(card);
  }
  elements.confirmation.hidden = !confirmation;
  elements['pickup-shop'].hidden = Boolean(confirmation);
  if (confirmation) {
    const heading = node('h1',t.confirm);
    heading.id = 'confirmation-heading';
    const reference = node('p',t.number + ' ');
    reference.append(node('b','ST-' + confirmation.code));
    const band = node('p',(lang==='de'?'Abholzeit: ':'Pickup window: ')+pickupWindow(confirmation));
    band.className='confirmation-band';
    const progress=node('ol',''); progress.className='order-progress';
    progress.setAttribute('aria-label',lang==='de'?'Bestellfortschritt':'Order progress');
    for (const [i,label] of (lang==='de'?['Bestätigt','In Vorbereitung','Abholbereit','Abgeholt']:['Confirmed','Preparing','Ready','Collected']).entries()) {
      const step=node('li',label); if(i===0)step.setAttribute('aria-current','step'); progress.append(step);
    }
    const grid=node('div',''); grid.className='confirmation-grid';
    const qrCard=node('section',''); qrCard.className='confirmation-card';
    qrCard.append(node('h3',lang==='de'?'Dein Abholcode':'Your pickup code'),node('p',t.showCode),node('strong',t.code+' '+confirmation.code));
    if (confirmation.pickupQr) {
      const qr = document.createElement('img');
      qr.className = 'pickup-qr';
      qr.src = confirmation.pickupQr;
      qr.alt = t.qr;
      qr.width = qr.height = 192;
      qrCard.append(qr);
    }
    const details=node('section','');details.className='confirmation-card';
    details.append(node('h3',lang==='de'?'Abholshop':'Pickup shop'),node('p',confirmation.name+' · '+confirmation.title),
      node('p',confirmation.address),node('h3',lang==='de'?'Gesamtbetrag':'Total'),
      node('p',`${money(confirmation.price_cents)} · ${confirmation.paymentMode === 'live' ? (lang === 'de' ? 'Kartenzahlung vorgemerkt · Abbuchung beim Scan' : 'Card payment authorized · charged on scan') : confirmation.testPayment ? (lang === 'de' ? 'Mollie-Testvormerkung · Abbuchung beim Scan' : 'Mollie test authorization · charged on scan') : t.pay}`));
    grid.append(qrCard,details);
    elements.confirmation.replaceChildren(heading,reference,band,progress,grid);
    const back = node('a',t.shops);
    back.href = overview;
    back.className = 'order-completion-back';
    elements.confirmation.append(back);
  }
}

async function load() {
  try {
    const response = await fetch('/api/v1/save-taste?' + new URLSearchParams({postcode,browse:'1'}));
    if (!response.ok) throw Error();
    const data = await response.json();
    offers = data.offers.filter(item=>item.restaurant_id === requestedShop);
    statusKey = offers.length || confirmation ? undefined : 'empty';
    if(location.hash===reviewHash&&!reviewOffer)closeReview();
  } catch {
    offers = [];
    statusKey = 'error';
  }
  render();
}

function closeReview(){
  reviewOffer=undefined;reviewPage.hidden=true;document.body.classList.remove('order-review-active');
  if(location.hash===reviewHash)history.replaceState(null,'',location.pathname+location.search);
}
function openReview(offer){
  if(pending.has(offer.id))return;
  reviewOffer=offer;
  const de=lang==='de', t=dictionaries[lang], set=(id,text)=>{document.getElementById(id).textContent=text};
  set('orderReviewHeading',de?'Deine Bestellung im Überblick':'Review your order');
  set('orderReviewShop',offer.name);set('orderReviewShopFacts',t.pickup+' · '+pickupWindow(offer));
  set('orderReviewAddressLabel',t.address);set('orderReviewAddress',offer.address);
  set('orderReviewModeLabel',t.time);set('orderReviewMode',pickupWindow(offer));
  set('orderReviewPayment',offer.paymentMode==='live'?(de?'Kartenvormerkung, Abbuchung beim Abholscan':'Card authorization, charged at pickup'):(de?'Testmodus – keine echte Abbuchung':'Test mode – no actual charge'));
  const row=node('li','');const picture=node('span','');picture.className='checkout-item-image';
  const title=node('strong',offer.title);title.className='checkout-item-name';
  const amount=node('span','1 ×');amount.className='checkout-item-quantity';
  const unit=node('span',money(offer.price_cents));unit.className='checkout-unit-price';
  const total=node('strong',money(offer.price_cents));total.className='checkout-line-price';
  row.append(picture,title,amount,unit,total);document.getElementById('orderReviewItems').replaceChildren(row);
  for(const id of ['orderReviewTotals','orderReviewSummary']){
    const line=node('div','');line.className='checkout-grand-total';line.append(node('dt',de?'Gesamtbetrag':'Total'),node('dd',money(offer.price_cents)));
    document.getElementById(id).replaceChildren(line);
  }
  set('orderReviewSummaryHeading',de?'Bestellübersicht':'Order summary');
  set('orderReviewBack',de?'Angebot bearbeiten':'Edit offer');
  set('orderReviewNote',offer.paymentMode==='live'?(de?'Der Betrag wird vorgemerkt und erst beim Abholscan abgebucht.':'The amount is authorized and charged at pickup.'):t.pay);
  set('orderReviewConfirm',offer.paymentMode==='live'?(de?'Jetzt zahlungspflichtig reservieren':'Reserve with obligation to pay'):(de?'Testreservierung bestätigen':'Confirm test reservation'));
  document.getElementById('orderReviewConfirm').disabled=false;
  reviewPage.hidden=false;document.body.classList.add('order-review-active');
  if(location.hash!==reviewHash)history.pushState(null,'',location.pathname+location.search+reviewHash);
  reviewPage.focus({preventScroll:true});reviewPage.scrollIntoView?.({block:'start'});
}
document.getElementById('orderReviewBack').onclick=closeReview;
document.getElementById('orderReviewConfirm').onclick=event=>{
  const offer=reviewOffer;
  if(!offer||pending.has(offer.id)||!offers.some(o=>o.id===offer.id))return;
  closeReview();void reserve(offer,event.currentTarget);
};
window.addEventListener('popstate',()=>{if(location.hash!==reviewHash)closeReview();else if(reviewOffer)openReview(reviewOffer);else closeReview()});
async function reserve(offer,control) {
  if (pending.has(offer.id)) return;
  pending.add(offer.id);
  control.disabled = true;
  const requestId = requests.get(offer.id) ?? crypto.randomUUID();
  requests.set(offer.id,requestId);
  try {
    const response = await fetch('/api/v1/save-taste',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({offerId:offer.id,requestId,paymentMode:offer.paymentMode})
    });
    if (response.status === 401) { location.assign(overview+'&login=1'); return; }
    if (response.status === 409) {
      requests.delete(offer.id);
      await load();
      statusKey = 'unavailable';
      render();
      return;
    }
    if (!response.ok) throw Error();
    const result = await response.json();
    if (result.checkoutUrl) {
      location.assign(result.checkoutUrl);
      return;
    }
    confirmation = result.reservation;
    requests.delete(offer.id);
    statusKey = undefined;
    offers = [];
    render();
    elements.confirmation.focus({preventScroll:true});
    elements.confirmation.scrollIntoView?.({block:'nearest'});
  } catch {
    statusKey = 'retry';
    elements.status.textContent = dictionaries[lang][statusKey];
  } finally {
    pending.delete(offer.id);
    render();
  }
}

elements.language.addEventListener('click',()=>{
  lang = lang === 'de' ? 'en' : 'de';
  localStorage.setItem('bringness-delivery-language',lang);
  render();
});
const returnedOffer = params.get('offer');
const returnedReservation = params.get('reservation');
async function refreshAuthorization() {
  const response = await fetch('/api/v1/save-taste',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({offerId:returnedOffer,requestId:returnedReservation,action:'status'})
  });
  if (response.status === 202) {
    elements.status.textContent = lang === 'de' ? 'Die Zahlungsvormerkung wird geprüft.' : 'Checking the payment authorization.';
    const retry = button(lang === 'de' ? 'Status erneut prüfen' : 'Check again',checkReturn);
    elements.status.append(' ',retry);
    return;
  }
  if (!response.ok) throw Error();
  confirmation = (await response.json()).reservation;
  statusKey = undefined;
  render();
}
function checkReturn() {
  void refreshAuthorization().catch(() => {
    statusKey = 'retry';
    render();
    elements.status.append(' ',button(lang === 'de' ? 'Status erneut prüfen' : 'Check again',checkReturn));
  });
}
render();
if (returnedOffer && returnedReservation) checkReturn();
else if (requestedShop) load();
else {
  statusKey = 'error';
  render();
}

