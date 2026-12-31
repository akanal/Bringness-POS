const shopFactPaths = {
  truck:'<path d="M2 4h12v13H2zM14 9h4l4 4v4h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  basket:'<path d="M3 9h18l-2 11H5L3 9Z M8 9l4-6 4 6"/><path d="M9 13v4m6-4v4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pickup:'<path d="M4 9h16l-1 12H5L4 9Z M9 9V6a3 3 0 0 1 6 0v3"/>'
};
const samples = [{
  name: 'Bringness-Testbetrieb', postcode: '10551', delivery: ['10551'], pickup: true,
  minutes: '30', fee: '0,00 €', minimum: '0,00 €', feeCents: 0, minimumCents: 0,
  menu: []
}];

const form = document.getElementById('search');
const results = document.getElementById('restaurants');
const status = document.getElementById('status');

const initialSearch = new URLSearchParams(location.search);
const categories = ['essen','lebensmittel','save-taste','kiosk','blumen','mode'];
const category = categories.includes(initialSearch.get('category')) ? initialSearch.get('category') : 'essen';
const saveTaste = category === 'save-taste';
const restaurantKey = saveTaste ? null : initialSearch.get('restaurant');
document.body.dataset.category = category;
const storefront = document.getElementById('storefront');
const foodShop = category === 'essen';
const unifiedStorefront = ['essen','lebensmittel','kiosk','blumen'].includes(category);
const orderingTestShopId = '8acc9c2b-3bfe-4d8d-94c2-c2cc6c8f1da8';
const demo = initialSearch.get('demo') === '1' && !(foodShop && restaurantKey === orderingTestShopId);

const modeDemoImage = '/bestellen/categories/alpakasocken.webp';
const modeDemoShop = {
  id: 'mode-testbetrieb',
  name: 'Alpakasocken · Testbetrieb',
  postcode: '10551',
  pickup: true,
  minutes: '30',
  shopProfile: {cover: modeDemoImage},
  menu: [{
    id: 'melierte-alpakasocken',
    name: 'Melierte Alpakasocken',
    category: 'Socken',
    description: 'Mit Alpakawolle und melierter Optik.',
    cents: 999,
    image: modeDemoImage
  }]
};
const modeDemo = demo && category === 'mode'
  && (!restaurantKey || restaurantKey === modeDemoShop.id);


function orderingUrl(filters) {
  const params = new URLSearchParams(filters);
  if (demo) params.set('demo', '1');
  return '/bestellen/?' + params;
}

let storefrontRequestVersion = 0;
let orderingBlocked = false;
let shopBasketRestored = false;
let shopLanguageRefresh = null;
let searchVersion = 0;
// Only bound idempotent reads. Payment and profile writes retain their existing
// reconciliation semantics; never time out and repeat a checkout automatically.
async function orderingRead(path, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(path,{...options,signal:controller.signal});
        return {ok:response.ok,status:response.status,data:await response.json()};
      })(),
      new Promise((_,reject) => {
        timer=setTimeout(()=>{controller.abort();reject(Error('Antwort derzeit nicht verfügbar.'));},timeoutMs);
      })
    ]);
  } finally { clearTimeout(timer); }
}
async function renderStorefront(restaurant, mode, postcode) {
  if (mode === 'pickup' && /^\d{5}$/.test(restaurant?.shopPostcode || '')) { postcode = restaurant.shopPostcode; form.elements.postcode.value = postcode; }
  const requestVersion = ++storefrontRequestVersion;
  const heading = document.getElementById('storefrontName');
  const menuContent = document.getElementById('storefrontMenu');
  const categories = document.getElementById('storefrontCategories');
  menuContent.replaceChildren();
  categories.replaceChildren();
  categories.hidden = true;
  document.getElementById('storefrontContact').replaceChildren();
  const operatorFooter = document.getElementById('storefrontOperator');
  operatorFooter.open = false;
  operatorFooter.hidden = true;
  document.getElementById('storefrontImprintMissing').hidden = true;
  document.getElementById('storefrontCover').hidden = true;
  document.getElementById('storefrontMenuHeading').hidden = true;
  updateStorefrontModes(restaurant, mode, postcode);
  if (!restaurant) {
    heading.textContent = 'Shop nicht verfügbar';
    status.textContent = 'Für diesen Bestellort und diese Bestellart ist der Shop nicht verfügbar.';
    basket.hidden = true;
    return;
  }

  const favoriteButton = document.getElementById('storefrontFavorite');
  const favoriteKey = String(restaurant.id ?? restaurant.name);
  function updateShopFavorite() {
    const saved = customerFavorites.has(favoriteKey);
    favoriteButton.setAttribute('aria-pressed',String(saved));
    favoriteButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 6l-1.1-1.4a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" fill="'+(saved?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.7"/></svg>';
    favoriteButton.setAttribute('aria-label',saved ? 'Shop aus Favoriten entfernen' : 'Shop als Favorit speichern');
    favoriteButton.title = saved ? 'Als Favorit gespeichert' : 'Als Favorit speichern';
  }
  favoriteButton.hidden = !customerShopId.test(favoriteKey);
  favoriteButton.onclick = () => toggleCustomerFavorite(favoriteKey,favoriteButton);
  favoriteButton.oncustomerfavorites = updateShopFavorite;
  updateShopFavorite();
  heading.textContent = restaurant.name;
  document.title = restaurant.name + ' · Bringness';
  document.getElementById('publicProductSummary')?.remove();
  const delivery = mode === 'delivery';
  document.getElementById('storefrontTerms').textContent = delivery
    ? `${restaurant.minutes} Min. · ${money.format(restaurant.feeCents / 100)} Lieferung · Mindestbestellwert ${money.format(restaurant.minimumCents / 100)}`
    : `Abholung in ${restaurant.minutes} Min.`;
  if (unifiedStorefront || category === 'mode') renderShopFacts(restaurant, delivery, postcode);
  status.textContent = foodShop ? 'Speisekarte wird geladen …' : 'Sortiment wird geladen …';

  try {
    const menu = restaurant.menu;
    const testOrder = !demo && foodShop && restaurant.id === orderingTestShopId;
    const needsAddress = delivery && restaurant.requiresDeliveryAddress === true;
    const online = !demo && restaurant.onlineCheckout === true;
    const checkout = {onlinePickup:online,mollieTestCheckout:online && restaurant.onlinePaymentMode==='test', basketPreview: (!demo && !testOrder && !online)};
    const offer = document.getElementById('shopOffer');
    if (offer) {
      offer.hidden = !restaurant.offer;
      offer.textContent = restaurant.offer ?? '';
    }
    const profile = restaurant.shopProfile ?? {};
    updateStorefrontAvailability(restaurant);
    form.dataset.requireDeliveryAddress = String(needsAddress);
    if (needsAddress) form.querySelector('.search-row > button').textContent = 'Lieferadresse prüfen';
    document.querySelector('.shop-checkout-note').textContent = needsAddress && checkout.onlinePickup ? 'Gib deine vollständige Lieferadresse ein. Der Lieferbereich wird vor der Zahlung geprüft.' : needsAddress ? (category === 'mode' ? 'Du kannst Artikel sammeln. Wähle eine Lieferadresse, um das Liefergebiet zu prüfen.' : 'Du kannst Speisen sammeln. Wähle eine Lieferadresse, um das Liefergebiet zu prüfen.') : checkout.onlinePickup ? 'Online-Bestellung: Zahlung direkt über den Anbieter des Shops.' : checkout.basketPreview ? 'Online zahlen: BRG-PAY-01 – Online-Zahlung für diesen Betrieb noch nicht eingerichtet. Warenkorb-Vorschau; Zahlung vor Ort ist erst möglich, wenn der Betrieb Bestellungen annimmt.' : testOrder ? 'Testbestellung. Sie erscheint in der Küche. Es wird keine Zahlung ausgelöst.' : 'Testbetrieb: Der Bestellabschluss wird simuliert. Es wird keine Zahlung ausgelöst.';
    const pc=document.getElementById('shopBasketPostcode');if(pc){pc.value=postcode;pc.oninput=()=>pc.setCustomValidity('');pc.onchange=()=>{const v=pc.value.trim();if(/^\d{5}$/.test(v)){if(v===postcode)return;moveBasketToPostcode(v);try{sessionStorage.removeItem('bringness-delivery-point');}catch{}const u=new URL(location.href);u.searchParams.set('postcode',v);location.href=u.toString();}else{pc.setCustomValidity('Bitte 5-stellige PLZ eingeben.');pc.reportValidity();}};}
    renderBasket();
    const cover = document.getElementById('storefrontCover');
    const coverSource = profile.cover || (restaurant.name === samples[0].name || demo || (location.hostname === 'sandbox-bestellen.bringness.de' &&
      restaurant.name === 'Bringness Sandbox Restaurant') ? '/bestellen/pizza.webp' : '');
    if (coverSource) {
      cover.src = coverSource;
      cover.hidden = false;
    }

    const logo = document.getElementById('storefrontLogo');
    if (profile.logo) {
      logo.src = profile.logo;
      logo.alt = restaurant.name + ' · Logo';
    } else logo.removeAttribute('src');
    logo.hidden = !profile.logo;
    cover.parentElement.hidden = !coverSource && !profile.logo;

    const contact = document.getElementById('storefrontContact');
    const imprint = restaurant.imprint?.details ?? {};
    // Never use the platform's identity or account data as a fallback for the merchant.
    const addLine=(label,value)=>{
      if(typeof value !== 'string'||!value.trim())return;
      const line=document.createElement('div');
      line.textContent=(label?label+': ':'')+value;
      contact.append(line);
    };
    addLine('',imprint.businessName);
    addLine('Inhaber / rechtlicher Anbieter',imprint.operatorName);
    addLine('Rechtsform',imprint.legalForm);
    addLine('Vertretungsberechtigt',imprint.representative);
    addLine('',imprint.street);
    addLine('',[imprint.postalCode,imprint.city].filter(Boolean).join(' '));
    addLine('',imprint.country);
    addLine('Telefon',imprint.phone);
    addLine('E-Mail',imprint.email);
    addLine('USt-IdNr.',imprint.vatId);
    addLine('Registergericht',imprint.registerCourt);
    addLine('Registernummer',imprint.registerNumber);
    addLine('Aufsichtsbehörde',imprint.supervisoryAuthority);
    addLine('Wirtschafts-Identifikationsnummer',imprint.economicId);
    document.getElementById('storefrontImprintMissing').hidden = restaurant.imprint?.coreComplete === true;
    document.getElementById('storefrontOperator').hidden = false;

    if (!Array.isArray(menu)) throw Error('menu');
    status.textContent = menu.length ? '' : samples.includes(restaurant) ? 'Für den Testbetrieb ist noch keine Speisekarte im POS-Lieferdienst veröffentlicht.' : (foodShop ? 'Derzeit sind keine Gerichte verfügbar.' : 'Derzeit sind keine Artikel verfügbar.');
    const menuHeading = document.getElementById('storefrontMenuHeading');
    menuHeading.hidden = !menu.length;
    menuHeading.textContent = foodShop ? 'Speisekarte' : 'Sortiment';
    categories.setAttribute('aria-label', foodShop ? 'Speisekategorien' : 'Sortimentskategorien');
    const groups = new Map();
    for (const dish of menu) {
      const productCategory = dish.category || (foodShop ? 'Weitere Speisen' : 'Weitere Artikel');
      if (!groups.has(productCategory)) {
        const section = document.createElement('section');
        section.id = 'shop-menu-category-' + groups.size;
        const heading = document.createElement('h3');
        heading.textContent = productCategory;
        const list = document.createElement('ul');
        section.append(heading, list);
        menuContent.append(section);
        const link = document.createElement('a');
        link.href = '#' + section.id;
        link.textContent = productCategory;
        categories.append(link);
        groups.set(productCategory, list);
      }
      const list = groups.get(productCategory);
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = dish.name;
      if(!demo && category!=='mode'){const link=document.createElement('a');link.textContent=dish.name;link.href=orderingUrl({category,restaurant:restaurant.id,product:dish.id});link.style.color='inherit';link.style.textDecoration='none';title.replaceChildren(link);}
      const titleRow = document.createElement('div');
      titleRow.className = 'shop-product-title';
      const info = document.createElement('button');
      info.type = 'button';
      info.className = 'shop-product-info';
      info.textContent = 'i';
      info.setAttribute('aria-label','Artikelinfo: '+dish.name);
      info.title = !foodShop ? 'Produktdetails anzeigen' : 'Zutaten, Allergene und Zusatzstoffe';
      info.onclick = !foodShop
        ? () => showFashionProduct(dish,menu,restaurant,delivery,postcode,checkout)
        : () => showShopProductInfo(dish,info);
      titleRow.append(info,title);
      const price = document.createElement('span');
      price.textContent = money.format(dish.cents / 100);
      if (dish.taxRate != null && Number.isFinite(Number(dish.taxRate))) {
        const tax = document.createElement('small'); tax.className = 'shop-product-tax'; tax.textContent = ' inkl. MwSt.'; price.append(tax);
      }
      item.className = 'shop-product';
      item.shopDish = dish;
      item.dataset.search = (dish.name + ' ' + (dish.description || '')).toLocaleLowerCase('de');
      if (dish.depositCents > 0) {
        const deposit = document.createElement('small');
        deposit.className = 'shop-product-deposit';
        deposit.textContent = ' + ' + money.format(dish.depositCents / 100) + ' Pfand';
        price.append(deposit);
      }
      item.append(titleRow, price);
      if (dish.image && typeof dish.image === 'string' && (/^(https:\/\/|\/(?!\/)|data:image\/(?:jpeg|png|webp);base64,)/.test(dish.image))) {
        const image = document.createElement('img');
        image.alt = dish.name;
        image.loading = 'lazy';
        image.decoding = 'async';
        image.addEventListener('error', () => {
          image.closest('.fashion-product-photo')?.remove();
          image.remove();
          item.classList.remove('has-image');
        }, {once:true});
        item.append(image);
        item.classList.add('has-image');
        image.src = dish.image;
      }
      if (dish.description || dish.translations?.some(t=>t.description)) {
        const description = document.createElement('p');
        description.className = 'shop-product-description';
        description.textContent = dish.description;
        item.append(description);
      }
      const add = document.createElement('button');
      add.type = 'button';
      add.textContent = '+';
      add.title = 'Zum Warenkorb hinzufügen';
      add.setAttribute('aria-label', dish.name + ' · Zum Warenkorb hinzufügen');
      add.disabled = orderingBlocked;
      const alternatives = !foodShop && document.body.dataset.category === 'mode' && dish.modeVariant?.family
        ? menu.filter(other => other.modeVariant?.family === dish.modeVariant.family) : [];
      if (category === 'mode') {
        add.textContent = 'Produkt ansehen';
        add.className = 'fashion-product-open';
        add.title = 'Produkt ansehen';
        add.setAttribute('aria-label',dish.name+' · Produkt ansehen');
        add.onclick = () => showFashionProduct(dish,menu,restaurant,delivery,postcode,checkout);
        const nameButton = document.createElement('button');
        nameButton.type = 'button';nameButton.className = 'fashion-product-name';
        nameButton.setAttribute('aria-label',dish.name+' · Produktdetails öffnen');
        title.replaceWith(nameButton);nameButton.append(title);nameButton.onclick=add.onclick;
        const image = item.querySelector(':scope > img');
        if (image) {
          const photoButton = document.createElement('button');
          photoButton.type = 'button';photoButton.className = 'fashion-product-photo';
          photoButton.setAttribute('aria-label',dish.name+' · Produktbild öffnen');
          image.replaceWith(photoButton);photoButton.append(image);photoButton.onclick=add.onclick;
        }
      } else if (alternatives.length > 1) {
        const choose = document.createElement('dialog');
        choose.className = 'shop-product-dialog mode-variant-dialog';
        choose.setAttribute('aria-label',dish.modeVariant.family);
        const heading = document.createElement('h2'); heading.textContent = dish.modeVariant.family; choose.append(heading);
        for (const variant of alternatives) {
          const button = document.createElement('button');
          button.type = 'button'; button.className = 'mode-variant-option';
          button.textContent = variant.modeVariant.label + ' · ' + money.format(variant.cents/100);
          button.onclick = () => {
            if (orderingBlocked || sending || pendingOrder) return;
            choose.close();
            addDish(restaurant,delivery,variant,postcode,checkout.mollieTestCheckout,checkout.onlinePickup,Boolean(checkout.basketPreview));
          };
          choose.append(button);
        }
        const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Schließen'; close.onclick = () => choose.close(); choose.append(close);
        choose.addEventListener('close',() => {choose.remove();add.focus();});
        add.title = 'Variante auswählen';
        add.setAttribute('aria-label',dish.modeVariant.family+' · Variante auswählen');
        add.onclick = () => {document.body.append(choose);choose.showModal();};
      } else add.onclick = () => addDish(restaurant, delivery, dish, postcode,
        checkout.mollieTestCheckout, checkout.onlinePickup, Boolean(checkout.basketPreview));
      item.append(add);
      list.append(item);
    }
    categories.hidden = !groups.size;
    const searchInput = document.getElementById('shopProductQuery');
    let activeSection = unifiedStorefront ? '' : menuContent.firstElementChild?.id;
    if (unifiedStorefront && groups.size) {
      const all = document.createElement('a'); all.href = '#'; all.textContent = 'Alle'; categories.prepend(all);
    }
    const normalize=value=>String(value||'').replace(/[-‐‑–]/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('de');
    function filterMenu() {
      const query = normalize(searchInput.value.trim());
      const terms=query.split(/\s+/).filter(Boolean);
      let visible = 0;
      for (const section of menuContent.children) {
        let count = 0;
        for (const item of section.querySelectorAll('.shop-product')) { item.hidden = !terms.every(term=>item.dataset.search.includes(term)); if (!item.hidden) count++; }
        section.hidden = count === 0 || (!query && activeSection && section.id !== activeSection);
        if (!section.hidden) visible += count;
        const link=categories.querySelector('a[href="#'+section.id+'"]');
        if(link) link.querySelector('.shop-category-count').textContent=String(count);
        const sorted=[...section.querySelectorAll('.shop-product')];
        const direction=document.getElementById('shopProductSort').value;
        sorted.sort((a,b)=>direction==='original'?Number(a.dataset.position)-Number(b.dataset.position):(Number(a.dataset.cents)-Number(b.dataset.cents))*(direction==='priceDown'?-1:1));
        section.querySelector('ul').append(...sorted);
      }
      for (const link of categories.querySelectorAll('a')) {
        const active = !query && (link.hash || '#') === '#' + activeSection;
        link.classList.toggle('active', active); link.setAttribute('aria-current', active ? 'true' : 'false');
      }
      document.getElementById('shopSearchEmpty').hidden = visible > 0 || !query;
      document.getElementById('shopSearchCount').textContent=visible+' '+shopText('articles');
    }
    for (const [index,item] of [...menuContent.querySelectorAll('.shop-product')].entries()) {
      item.dataset.position=index;item.dataset.cents=item.shopDish.cents;
    }
    for (const link of categories.querySelectorAll('a')) {
      const count=document.createElement('span');count.className='shop-category-count';link.append(count);
      link.onclick=event=>{event.preventDefault();activeSection=link.hash.slice(1);searchInput.value='';filterMenu()};
    }
    function refreshShopLanguage() {
      for(const item of menuContent.querySelectorAll('.shop-product')) {
        const dish=item.shopDish,description=shopProductField(dish,'description'),ingredients=shopProductField(dish,'ingredients');
        const text=item.querySelector('.shop-product-description');if(text){text.textContent=description.value;let original=item.querySelector('.shop-description-origin');if(!original){original=document.createElement('small');original.className='shop-description-origin';text.after(original)}original.hidden=!description.fallback;original.textContent=description.fallback?shopText('originalText'):'';}
        item.dataset.search=normalize([dish.name,dish.category,description.value,ingredients.value].join(' '));
      }
      const sort=document.getElementById('shopProductSort');sort.options[0].textContent=shopText('original');sort.options[1].textContent=shopText('priceUp');sort.options[2].textContent=shopText('priceDown');
      document.getElementById('shopSortLabel').firstChild.textContent=shopText('sort');
      document.getElementById('shopClearSearch').textContent=shopText('clear');
      filterMenu();
    }
    searchInput.oninput=filterMenu;
    bindSearchButton(searchInput, filterMenu);
    document.getElementById('shopProductSort').onchange=filterMenu;
    document.getElementById('shopClearSearch').onclick=()=>{searchInput.value='';filterMenu();searchInput.focus()};
    const languagePicker=document.getElementById('languageSelect');
    if(shopLanguageRefresh)languagePicker.removeEventListener('change',shopLanguageRefresh);
    shopLanguageRefresh=refreshShopLanguage;languagePicker.addEventListener('change',shopLanguageRefresh);
    refreshShopLanguage();
    const previousDetail=document.getElementById('fashionProduct');
    if(previousDetail) previousDetail.remove();
    menuContent.hidden=false;document.body.classList.remove('fashion-detail');
    if (category === 'mode' || new URLSearchParams(location.search).has('product')) {
      const requestedProduct = new URLSearchParams(location.search).get('product');
      const first = menu.find(item=>item.id===requestedProduct) ?? (menu.length === 1 ? menu[0] : null);
      if(first) showFashionProduct(first,menu,restaurant,delivery,postcode,checkout);
    }
    // Opening hours prevent submission, not viewing a saved basket.
    basket.hidden = false;
    restoreShopBasket(restaurant, delivery, postcode, menu, checkout);
    renderBasket();
    if(location.hash===reviewHash){if(selection&&quantities.size&&!finish.disabled)openOrderReview({navigate:false});else closeOrderReview({focus:false});}
    if (restaurant.deliveryAddressOutsideArea && customerSignedIn) {
      basketMessage.textContent = 'Diese Adresse liegt außerhalb des Liefergebiets.';
    }
  } catch {
    if (requestVersion !== storefrontRequestVersion) return;
    status.textContent = foodShop
      ? 'Speisekarte konnte nicht geladen werden. Bitte lade die Seite erneut.'
      : 'Sortiment konnte nicht geladen werden. Bitte lade die Seite erneut.';
  }
}

function showFashionProduct(dish,menu,restaurant,delivery,postcode,checkout) {
  document.getElementById('fashionProduct')?.remove();
  const catalog=document.getElementById('storefrontMenu');
  const panel=document.createElement('section');panel.id='fashionProduct';panel.className='fashion-product';
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
  const button=(text,action)=>{const b=el('button',text);b.type='button';b.onclick=action;return b};
  const back=button('‹ Sortiment / '+(dish.category || (category === 'mode' ? 'Mode' : 'Artikel')),()=>{panel.remove();catalog.hidden=false;document.body.classList.remove('fashion-detail');catalog.scrollIntoView?.({block:'start'})});
  back.className='fashion-back';
  const originalBack=back.onclick;back.onclick=()=>{const url=new URL(location.href);url.searchParams.delete('product');history.replaceState(null,'',url);originalBack()};
  const gallery=el('div','','fashion-gallery'), thumbs=el('div','','fashion-thumbs'), stage=el('div','','fashion-stage');
  const main=el('img');main.alt=dish.name;
  const previous=button('‹',()=>selectImage(index-1)), next=button('›',()=>selectImage(index+1));previous.setAttribute('aria-label','Vorheriges Bild');next.setAttribute('aria-label','Nächstes Bild');
  const zoom=button('⌕',()=>{stage.classList.toggle('fashion-zoom');zoom.setAttribute('aria-pressed',String(stage.classList.contains('fashion-zoom')))});zoom.setAttribute('aria-label','Bild vergrößern');zoom.className='fashion-zoom-button';
  stage.append(main,previous,next,zoom);gallery.append(thumbs,stage);
  const details=el('div','','fashion-details'), title=el('h2'), price=el('strong','','fashion-price'), choices=el('div','','fashion-options'), availability=el('p','','fashion-availability'), count=el('output','1'), quantity=el('div','','fashion-quantity'), desc=el('p'), add=button('In den Warenkorb',()=>{
    if(orderingBlocked||pendingOrder||sending)return;
    addDish(restaurant,delivery,selected,postcode,checkout.mollieTestCheckout,checkout.onlinePickup,Boolean(checkout.basketPreview),amount);
  });
  add.className='fashion-add';
  let selected=dish,amount=1,images=[],index=0;
  const family=dish.modeVariant?.family;
  const variants=family?menu.filter(v=>v.modeVariant?.family===family):[dish];
  function selectImage(i){
    if(!images.length)return;
    index=(i+images.length)%images.length; main.src=images[index];stage.classList.remove('fashion-zoom');zoom.setAttribute('aria-pressed','false');
    for(const [j,t] of [...thumbs.children].entries())t.setAttribute('aria-pressed',String(j===index));
  }
  function selectVariant(v){
    selected=v;title.textContent=family||v.name;price.textContent=money.format(v.cents/100)+(v.depositCents>0?' + '+money.format(v.depositCents/100)+' Pfand':'');
    if(!demo){const url=new URL(location.href);url.searchParams.set('product',v.id);history.replaceState(null,'',url);document.title=v.name+' · '+restaurant.name+' · Bringness';
      const canonical=new URL('/bestellen/',location.origin);canonical.search=new URLSearchParams({category,restaurant:restaurant.id,product:v.id});
      const link=document.querySelector('link[rel=canonical]');if(link)link.href=canonical.href;
      const structured=document.getElementById('storefrontProductData');if(structured){const data={'@context':'https://schema.org','@type':'Product',name:v.name,sku:v.id,url:canonical.href};if(v.description)data.description=v.description;if(typeof v.image==='string'&&/^(https:\/\/|\/(?!\/))/.test(v.image))data.image=new URL(v.image,location.origin).href;if(Number.isInteger(v.cents)&&v.cents>0&&!v.depositCents)data.offers={'@type':'Offer',url:canonical.href,priceCurrency:'EUR',price:(v.cents/100).toFixed(2),seller:{'@type':'Organization',name:restaurant.name}};structured.textContent=JSON.stringify(data);}
      const description=document.querySelector('meta[name=description]');if(description)description.content=v.description||v.name;
}
    desc.textContent=shopProductField(v,'description').value||'Keine weitere Produktbeschreibung hinterlegt.';
    availability.textContent=orderingBlocked?'Shop geschlossen':'Im Sortiment verfügbar';add.disabled=orderingBlocked;
    for(const [j,b] of [...choices.querySelectorAll('button')].entries()) b.setAttribute('aria-pressed',String(variants[j]===v));
    const safe=s=>typeof s==='string'&&/^(https:\/\/|\/(?!\/)|data:image\/(?:jpeg|png|webp);base64,)/.test(s);
    images=[...new Set([v.image,...(Array.isArray(v.images)?v.images:[])].filter(safe))];
    thumbs.replaceChildren();main.hidden=!images.length;if(!images.length)main.removeAttribute('src');
    previous.hidden=next.hidden=images.length<2;zoom.hidden=!images.length;
    images.forEach((src,j)=>{const b=button('',()=>selectImage(j));const img=el('img');img.src=src;img.alt=v.name+' – Bild '+(j+1);b.append(img);thumbs.append(b)});selectImage(0);
  }
  if(variants.length>1){choices.append(el('h3','Varianten'));for(const v of variants)choices.append(button(v.modeVariant.label,()=>selectVariant(v)))}
  const minus=button('−',()=>{amount=Math.max(1,amount-1);count.textContent=amount}),plus=button('+',()=>{amount=Math.min(99,amount+1);count.textContent=amount});
  minus.setAttribute('aria-label','Anzahl verringern');plus.setAttribute('aria-label','Anzahl erhöhen');quantity.append(el('strong','Anzahl:'),minus,count,plus);
  details.append(title,price,choices,availability,quantity,add,el('h3','Produktbeschreibung'),desc);
  if (foodShop) {
    const info=button('Weitere Artikelinformationen',()=>showShopProductInfo(selected,info));
    details.append(info);
  }
  panel.append(back,gallery,details);catalog.before(panel);catalog.hidden=true;document.body.classList.add('fashion-detail');selectVariant(dish);
}

const money = new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
const basket = document.getElementById('demoBasket');
const basketItems = document.getElementById('basketItems');
const basketTotal = document.getElementById('basketTotal');
const basketMessage = document.getElementById('basketMessage');
const addressFields = document.getElementById('deliveryAddress');
const addressInputs = {
  recipient:document.getElementById('deliveryRecipient'),
  street:document.getElementById('deliveryStreet'),
  city:document.getElementById('deliveryCity')
};
const finish = document.getElementById('finishDemo');
let selection = null;
let pendingOrder = null;
let sending = false;
let customerSignedIn = false;
const customerShopId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
let customerFavorites = new Set();
let customerGeneration = 0;
const favoriteViews = new EventTarget();
let customerMainAddress;
let customerCheckoutDetails;
let addressDraftEdited = false;
let adoptedProfilePostcode = false;
function completeMainAddress(details) {
  return Boolean(details?.firstName?.trim() && details.lastName?.trim() &&
    details.street?.trim() && details.city?.trim() && /^\d{5}$/.test(details.postcode));
}
function selectedAddressFor(postcode) {
  try {
    const point=JSON.parse(sessionStorage.getItem('bringness-delivery-point'));
    if(point?.postcode===postcode && !point.fromMainAddress && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)) return point;
  }catch{}
}
function mainAddressFor(postcode) {
  return customerSignedIn && completeMainAddress(customerCheckoutDetails) &&
    customerCheckoutDetails.postcode===postcode && !selectedAddressFor(postcode)
    ? customerCheckoutDetails : undefined;
}
function applyCustomerCheckoutDetails(details, {saved=false}={}) {
  const previous=customerCheckoutDetails;
  if(saved && previous && formatMainAddress(previous)!==formatMainAddress(details)){
    try {const point=JSON.parse(sessionStorage.getItem('bringness-delivery-point'));if(point?.fromMainAddress)sessionStorage.removeItem('bringness-delivery-point');}catch{}
    if(!selectedAddressFor(form.elements.postcode.value))addressDraftEdited=false;
  }
  customerCheckoutDetails=details;
  customerMainAddress=completeMainAddress(details)?formatMainAddress(details):undefined;
  if (!customerSignedIn || pendingOrder || sending || demo) return;
  const delivery=form.elements.mode.value==='delivery';
  const postcode=form.elements.postcode.value;
  const changed=completeMainAddress(details) && delivery &&
    (!postcode || (saved && postcode===previous?.postcode && !selectedAddressFor(postcode))) &&
    postcode!==details.postcode;
  if(changed){
    // Preserve quantities, but re-read the merchant and delivery conditions
    // under the new postcode before allowing another checkout.
    moveBasketToPostcode(details.postcode);
    if(searchVersion && !pendingOrder){
      closeOrderReview({focus:false});
      quantities.clear();selection=null;shopBasketRestored=false;
    }
    adoptedProfilePostcode=true;initialPostcode=details.postcode;
    form.elements.postcode.value=details.postcode;
    const url=new URL(location.href);url.searchParams.set('postcode',details.postcode);
    history.replaceState(history.state,'',url);
    document.getElementById('locationSummary').textContent=details.postcode;
    for(const a of [...categoryLinks,document.getElementById('headerDelivery'),document.getElementById('headerPickup')]){
      if(!a.href)continue;const link=new URL(a.href);link.searchParams.set('postcode',details.postcode);a.href=link;
    }
    if(searchVersion)void search();
  }
  const currentPostcode=form.elements.postcode.value;
  if(delivery && mainAddressFor(currentPostcode)){
    const input=document.getElementById('addressSearch');
    if(!input.value.trim() || /^\d{5}$/.test(input.value.trim()) || input.value===formatMainAddress(previous))input.value=customerMainAddress;
  }
  if(!addressDraftEdited && !pendingOrder){
    for(const field of Object.values(addressInputs))field.value='';
    if(delivery)prefillReviewAddress(currentPostcode);
  }
  if(!delivery && completeMainAddress(details)){
    for(const a of [document.getElementById('headerDelivery'),document.querySelector('.shop-fulfillment a[data-mode=delivery]')]){
      if(a?.href){const link=new URL(a.href);link.searchParams.set('postcode',details.postcode);a.href=link;}
    }
  }
  if((restaurantKey && !basket.hidden) || selection){renderBasket();if(!reviewPage.hidden)updateReviewAddress();}
}

function applyCustomerFavorites(ids) {
  customerFavorites = new Set(ids);
  document.getElementById('storefrontFavorite').oncustomerfavorites?.();
  favoriteViews.dispatchEvent(new Event('change'));
}
let customerProfileRequest;
async function loadCustomerProfile() {
  const generation = customerGeneration;
  if (customerProfileRequest?.generation === generation) return customerProfileRequest.promise;
  const request = {generation,promise:fetchCustomerProfile(generation)};
  customerProfileRequest = request;
  try { return await request.promise; }
  finally { if (customerProfileRequest === request) customerProfileRequest = undefined; }
}
async function fetchCustomerProfile(generation) {
  const profile = await customerRequest('profile');
  if (generation !== customerGeneration) throw Error('Die Anmeldung hat sich geändert. Bitte versuche es erneut.');
  if (!Array.isArray(profile.favorites)) throw Error('Kundenkonto derzeit nicht verfügbar.');
  setCustomerSignedIn(true);
  // Older versions saved coordinates without an address label. Keep a known
  // saved alternative when it is uniquely identifiable; otherwise treat the
  // unlabeled point as a stale browsing hint, not an address that forces the
  // signed-in customer to enter their own main address again.
  if(completeMainAddress(profile.details)){
    try{
      const point=JSON.parse(sessionStorage.getItem('bringness-delivery-point'));
      if(point?.postcode===profile.details.postcode && !point.label){
        const known=(profile.addresses??[]).filter(a=>a.postcode===point.postcode && a.latitude===point.latitude && a.longitude===point.longitude);
        if(!point.fromMainAddress && known.length===1 && known[0].label)
          sessionStorage.setItem('bringness-delivery-point',JSON.stringify({...point,label:known[0].label,accountAddress:true}));
        else sessionStorage.removeItem('bringness-delivery-point');
      }
    }catch{}
  }
  applyCustomerCheckoutDetails(profile.details);
  renderSavedLocations(profile);
  applyCustomerFavorites(profile.favorites);
  return profile;
}
function renderSavedLocations(profile) {
  const panel = document.getElementById('savedLocationChoices');
  panel.replaceChildren();
  if (!customerSignedIn || !hasSearch || saveTaste || restaurantKey) { panel.hidden = true; return; }
  const title = document.createElement('strong');
  title.textContent = 'Gespeicherte Adressen';
  panel.append(title);
  const add = (label, action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = action;
    panel.append(button);
  };
  if (customerMainAddress) add('⌂ Hauptadresse · ' + customerMainAddress, () => {
    form.elements.mode.value = 'delivery';
    document.getElementById('saveCustomerAddress').checked = false;
    openDeliveryAddress(customerMainAddress);
  });
  for (const address of profile.addresses ?? []) add('⌖ ' + address.label, () => {
    form.elements.mode.value = 'delivery';
    document.getElementById('saveCustomerAddress').checked = false;
    form.dispatchEvent(new CustomEvent('bringness:use-address',{detail:address}));
  });
  add('＋ Neue Adresse hinzufügen', () => {
    form.elements.mode.value = 'delivery';
    document.getElementById('saveCustomerAddress').checked = true;
    openDeliveryAddress('');
  });
  add('Adressen verwalten', () => {
    document.getElementById('locationEditor').open = false;
    void openCustomerSection('addresses');
  });
  panel.hidden = false;
}
async function toggleCustomerFavorite(id,button) {
  if (!customerShopId.test(id)) return;
  if (!customerSignedIn) { openCustomerLogin(() => toggleCustomerFavorite(id,button)); return; }
  const active = !customerFavorites.has(id);
  const generation = customerGeneration;
  button.disabled = true;
  try {
    await customerRequest('favorite',{id,active});
    if (generation !== customerGeneration) return;
    if (active) customerFavorites.add(id);
    else customerFavorites.delete(id);
    applyCustomerFavorites(customerFavorites);
  } catch (error) {
    status.textContent = error.message;
  } finally { button.disabled = false; }
}

function setCustomerSignedIn(signedIn) {
  const changed = customerSignedIn !== signedIn;
  if (changed) customerGeneration++;
  customerSignedIn = signedIn;
  if (hasSearch) {
    const menu = document.getElementById('orderingMenu');
    menu.hidden = !signedIn;
    if (!signedIn) {
      menu.open = false;
      if (restaurantKey) document.getElementById('locationEditor').open = false;
    }
    document.getElementById('shopHeaderLogin').hidden = signedIn;
  }
  document.getElementById('saveCustomerAddressLabel').hidden = !signedIn;
  if (!signedIn) {
    customerMainAddress = undefined;
    customerCheckoutDetails=undefined;
    if(!pendingOrder){
      addressDraftEdited=false;
      for(const field of Object.values(addressInputs))field.value='';
      if(changed)document.getElementById('addressSearch').value=form.elements.postcode.value;
      if(!reviewPage.hidden)closeOrderReview({focus:false});
    }
    document.getElementById("savedLocationChoices").replaceChildren();
    document.getElementById("savedLocationChoices").hidden = true;
    try {
      const point = JSON.parse(sessionStorage.getItem('bringness-delivery-point'));
      if (changed || point?.fromMainAddress || point?.accountAddress) {sessionStorage.removeItem('bringness-delivery-point');document.getElementById('addressSearch').value=form.elements.postcode.value;}
    } catch {}
    applyCustomerFavorites([]);
    document.getElementById('saveCustomerAddress').checked = false;
  }
  document.getElementById('menuCustomerLogin').textContent = signedIn ? 'Kundenkonto' : 'Anmelden oder registrieren';
  document.getElementById('menuCustomerLogout').hidden = !signedIn;
  if (changed && restaurantKey && selection && !basket.hidden) renderBasket();
}
let challengeId;
let afterCustomerLogin;
const customerDetailsForm = document.getElementById('customerDetailsForm');
const customerLogin = document.getElementById('customerLogin');
const emailForm = document.getElementById('customerEmailForm');
const codeForm = document.getElementById('customerCodeForm');
const loginStatus = document.getElementById('customerLoginStatus');
function openCustomerLogin(next) {
  afterCustomerLogin = next;
  document.getElementById('orderingMenu').open = false;
  if (!customerLogin.open) customerLogin.showModal();
}
async function refreshCustomerSession() {
  const generation = customerGeneration;
  const session = await customerRequest('session');
  if (generation === customerGeneration) setCustomerSignedIn(session.signedIn === true);
}
async function customerRequest(action, data) {
  const generation = customerGeneration;
  const path='/api/v1/delivery-portal/customer/'+action;
  let response,result;
  if(data){
    response=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    result=await response.json();
  }else{
    const read=await orderingRead(path,{cache:'no-store'});
    response=read;result=read.data;
  }
  if (!response.ok) {
    if (generation === customerGeneration && response.status === 401 && action !== 'confirm-code') setCustomerSignedIn(false);
    throw Error(result.error || 'Kundenanmeldung derzeit nicht verfügbar.');
  }
  return result;
}
async function submitCustomerForm(event, action, callback) {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type=submit]');
  if (button.disabled) return;
  const data = Object.fromEntries(new FormData(event.currentTarget));
  button.disabled = true;
  loginStatus.textContent = '';
  try {
    const payload = action === 'confirm-code' ? {code:data.code,challengeId,remember:data.remember === 'on'} : data;
    callback(await customerRequest(action,payload));
  } catch (error) {
    loginStatus.textContent = error.message || 'Kundenanmeldung derzeit nicht verfügbar.';
  } finally { button.disabled = false; }
}
emailForm.onsubmit = event => submitCustomerForm(event,'request-code',result => {
  challengeId = result.challengeId;
  emailForm.hidden = true;
  codeForm.hidden = false;
  loginStatus.textContent = 'Der Code wird an deine E-Mail-Adresse gesendet.';
  codeForm.elements.code.focus();
});
codeForm.onsubmit = event => submitCustomerForm(event,'confirm-code',result => {
  setCustomerSignedIn(result.signedIn === true);
  if (!customerSignedIn) return;
  const next = afterCustomerLogin;
  afterCustomerLogin = undefined;
  customerLogin.close();
  challengeId = undefined;
  codeForm.reset();
  codeForm.hidden = true;
  emailForm.hidden = false;
  void loadCustomerProfile().then(profile => {
    if (profile.details === null) return openCustomerSection('account',next);
    return next?.();
  },() => next?.());
  if (selection) {
    renderBasket();
    basketMessage.textContent = 'Du bist angemeldet. Prüfe deinen Warenkorb.';
    finish.focus();
  }
});
document.getElementById('customerNewCode').onclick = () => {
  challengeId = undefined;
  codeForm.reset();
  codeForm.hidden = true;
  emailForm.hidden = false;
  loginStatus.textContent = '';
  emailForm.elements.email.focus();
};
async function openCustomerAccess() {
  try {
    await refreshCustomerSession();
    if (customerSignedIn) {
      await openCustomerSection('account');
      return;
    }
  } catch {}
  openCustomerLogin();
}
document.getElementById('menuCustomerLogin').onclick = openCustomerAccess;
document.getElementById('shopHeaderLogin').onclick = openCustomerAccess;

document.getElementById('menuCustomerLogout').onclick = async () => {
  const status = document.getElementById('orderingMenuStatus');
  try {
    await customerRequest('logout',{});
    setCustomerSignedIn(false);
    if (selection) renderBasket();
    status.textContent = 'Du bist abgemeldet.';
  } catch (error) {
    status.textContent = error.message || 'Abmelden derzeit nicht möglich.';
  }
};
const tracking = document.getElementById('testTracking');
const trackingText = document.getElementById('testTrackingStatus');
const trackingHeading = document.getElementById('orderTrackingHeading');
const trackingNumber = document.getElementById('orderTrackingNumber');
const progress = document.getElementById('orderProgress');
function renderOrderProgress(status, mode) {
  progress.replaceChildren();
  const locationNotice = document.getElementById('deliveryLocationNotice');
  locationNotice.hidden = !(mode === 'delivery' && status === 'dispatched');
  const pickup = mode === 'pickup';
  const delivery = mode === 'delivery';
  const stage = {received:0,open:0,kitchen:1,preparing:1,ready:pickup?2:1,dispatched:2,collected:3,delivered:3}[status];
  progress.hidden = !(pickup || delivery) || stage === undefined || (pickup && ['delivered','dispatched'].includes(status)) || (delivery && status === 'collected');
  if (progress.hidden) return;
  const labels = ['Bestätigt',category === 'mode' ? 'Wird verpackt' : category === 'essen' ? 'In Zubereitung' : 'In Vorbereitung',pickup ? 'Abholbereit' : 'Unterwegs',pickup ? 'Abgeholt' : 'Zugestellt'];
  for (const [index,label] of labels.entries()) {
    const item = document.createElement('li');
    item.textContent = label;
    if (index < stage) item.className = 'completed';
    if (index === stage) item.setAttribute('aria-current','step');
    progress.append(item);
  }
}

function closePickupConfirmation() {
  if (!document.body.classList.contains('pickup-order-confirmed')) return;
  document.body.classList.remove('pickup-order-confirmed');
  tracking.hidden = true;
  clearTimeout(trackingTimer); tracked = null;
  if (/^#(?:onlinezahlung|zahlung)=/.test(location.hash)) history.replaceState(null,'',location.pathname+location.search);
  document.getElementById('pickupConfirmationDetails').hidden = true;
  (document.getElementById('shopProductQuery') ?? document.querySelector('#orderingMenu summary'))?.focus();
}
document.getElementById('pickupConfirmationClose').addEventListener('click', closePickupConfirmation);
document.getElementById('pickupConfirmationBack').addEventListener('click', closePickupConfirmation);
tracking.addEventListener('keydown', event => {
  if (event.key === 'Escape') closePickupConfirmation();
});
function showOrderConfirmation(orderId,orderNumber) {
  trackingHeading.textContent = 'Danke für deine Bestellung!';
  tracking.classList.add('confirmation-success');
  document.body.classList.add('pickup-order-confirmed');
  document.getElementById('pickupConfirmationDetails').hidden = true;
  progress.hidden = true;
  document.getElementById('deliveryLocationNotice').hidden = true;
  trackingNumber.textContent = 'Bestellnummer: ' + (orderNumber || orderId);
  trackingNumber.hidden = false;
}
const orderHistory = document.getElementById('orderHistory');
function showTestConfirmation(order) {
  const delivery = order.mode === 'delivery';
  trackingHeading.textContent = order.simulation ? 'Deine Testbestellung ist bestätigt!' : 'Danke für Ihre Bestellung!';
  tracking.classList.add('confirmation-success');
  progress.hidden = true;
  document.getElementById('deliveryLocationNotice').hidden = true;
  trackingNumber.textContent = 'Ihre Bestellnummer: ' + order.number;
  trackingNumber.hidden = false;
  trackingText.textContent = delivery
    ? 'Ihre Test-Lieferbestellung ist in der Küche eingegangen. Es wurde kein Geld abgebucht.'
    : 'Ihre Test-Abholbestellung ist eingegangen. Es wurde kein Geld abgebucht.';
  document.getElementById('orderConfirmationShopLabel').textContent = delivery ? 'Testbetrieb' : 'Abholung bei';
  document.getElementById('orderConfirmationTotalLabel').textContent = 'Testbestellwert';
  document.getElementById('pickupConfirmationShop').textContent = order.shop;
  document.getElementById('pickupConfirmationTotal').textContent = money.format(order.totalCents / 100);
  if (order.simulation) trackingText.textContent = 'Simulation – keine Zahlung, keine Übermittlung an den Shop.';
  renderOrderProgress('open',order.mode);
  const items = document.getElementById('confirmationItems');
  items.replaceChildren();
  for (const item of order.items ?? []) {
    const row = document.createElement('li');
    if (typeof item.image === 'string' && /^(https:\/\/|\/(?!\/)|data:image\/(?:jpeg|png|webp);base64,)/.test(item.image)) {
      const image = document.createElement('img'); image.src = item.image; image.alt = ''; row.append(image);
    }
    const name = document.createElement('span'); name.textContent = item.qty+' × '+item.name;
    const price = document.createElement('b'); price.textContent = money.format(item.cents*item.qty/100);
    row.append(name,price); items.append(row);
  }
  document.getElementById('confirmationItemsUnavailable').hidden = items.children.length > 0;
  document.getElementById('confirmationPayment').textContent = 'Zahlungsstatus: Testbestellung – nicht abgebucht';
  const notice = document.getElementById('confirmationPickupNotice');
  notice.hidden = delivery;
  notice.textContent = 'Bestellnummer bei der Abholung vorzeigen. Ein scanbarer Abhol-QR ist für diesen Shop nicht verfügbar.';
  document.getElementById('pickupConfirmationDetails').hidden = false;
  tracking.hidden = false;
  document.body.classList.add('pickup-order-confirmed');
  trackingHeading.focus();
  tracking.scrollIntoView?.({block:'start'});
}

async function openOrderHistory() {
  if (!customerSignedIn) {
    try {
      await refreshCustomerSession();
    } catch {}
    if (!customerSignedIn) { openCustomerLogin(openOrderHistory); return; }
  }
  document.getElementById('orderingMenu').open = false;
  const list = document.getElementById('orderHistoryList');
  const empty = document.getElementById('orderHistoryEmpty');
  list.replaceChildren();
  empty.hidden = false;
  empty.textContent = 'Bestellungen werden geladen …';
  orderHistory.showModal();
  try {
    const profile = await loadCustomerProfile();
    if (!orderHistory.open) return;
    empty.hidden = profile.orders.length > 0;
    empty.textContent = 'Hier gibt es noch keine Bestellungen.';
    for (const order of profile.orders) {
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Bestellung ' + order.number + ' · ' + order.shop + ' · ' +
        (order.mode === 'delivery' ? 'Lieferung' : 'Abholung') + ' · ' + money.format(order.totalCents / 100);
      button.onclick = () => {
        orderHistory.close();
        showTestConfirmation(order);
      };
      row.append(button);
      const time = new Date(order.placedAt);
      if (Number.isFinite(time.getTime())) {
        const date = document.createElement('p');
        date.textContent = new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(time);
        row.append(date);
      }
      list.append(row);
    }
  } catch (error) { empty.textContent = error.message; }
}
document.getElementById('menuOrderHistory').onclick = openOrderHistory;
document.getElementById('confirmationHistory').onclick = openOrderHistory;

function profileAction(row,label,action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = async event => {
    button.disabled = true;
    try { await action(event); }
    catch (error) { document.getElementById('customerProfileStatus').textContent = error.message; }
    finally { button.disabled = false; }
  };
  row.append(button);
}
async function openCustomerSection(section, afterSave) {
  if (!customerSignedIn) { openCustomerLogin(() => openCustomerSection(section)); return; }
  document.getElementById('orderingMenu').open = false;
  const dialog = document.getElementById('customerProfile');
  const message = document.getElementById('customerProfileStatus');
  const list = document.getElementById('customerProfileList');
  document.getElementById('customerProfileHeading').textContent = {
    account:'Mein Kundenkonto',addresses:'Gespeicherte Adressen',favorites:'Meine Favoriten',stamps:'Stempelkarten',rewards:'Prämien'
  }[section];
  dialog.dataset.section = section;
  customerDetailsForm.hidden = true;
  customerDetailsForm.onsubmit = null;
  customerDetailsForm.reset();
  list.replaceChildren();
  message.textContent = 'Wird geladen …';
  if (!dialog.open) dialog.showModal();
  try {
    const profile = await loadCustomerProfile();
    if (!dialog.open || dialog.dataset.section !== section) return;
    message.textContent = '';
    if (section === 'account') {
      message.textContent = profile.email;
      customerDetailsForm.hidden = false;
      for (const [key,value] of Object.entries(profile.details ?? {})) {
        const input = customerDetailsForm.elements.namedItem(key);
        if (input) input.value = value;
      }
      customerDetailsForm.onsubmit = async event => {
        event.preventDefault();
        const button = customerDetailsForm.querySelector('button[type=submit]');
        if (button.disabled) return;
        button.disabled = true;
        try {
          const generation=customerGeneration;
          const saved = await customerRequest('profile',Object.fromEntries(new FormData(customerDetailsForm)));
          if(generation!==customerGeneration || !customerSignedIn)return;
          if (customerSignedIn) applyCustomerCheckoutDetails(saved.details,{saved:true});
          if (afterSave) {
            dialog.close();
            await afterSave();
          } else message.textContent = 'Hauptadresse gespeichert.';
        } catch (error) { message.textContent = error.message; }
        finally { button.disabled = false; }
      };
      return;
    }
    if (section === 'favorites') {
      const shops = profile.favoriteShops ?? [];
      if (!shops.length) message.textContent = 'Du hast noch keine Shops in deinen Favoriten.';
      for (const shop of shops) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = orderingUrl({category:shop.category ?? category,mode:form.elements.mode.value,
          postcode:form.elements.postcode.value,restaurant:shop.id});
        link.textContent = shop.name;
        const heart = document.createElement('span');
        heart.className = 'customer-favorite-heart';
        heart.setAttribute('aria-hidden','true');
        heart.textContent = '♥';
        row.append(heart,link);
        profileAction(row,'Aus Favoriten entfernen',async () => {
          await customerRequest('favorite',{id:shop.id,active:false});
          await openCustomerSection('favorites');
        });
        list.append(row);
      }
      return;
    }
    if (section === 'addresses') {
      const addRow = document.createElement('li');
      profileAction(addRow,'Neue Adresse hinzufügen',event => {
        event.stopPropagation();
        dialog.close();
        form.elements.mode.value = 'delivery';
        document.getElementById('saveCustomerAddress').checked = true;
        openDeliveryAddress();
      });
      list.append(addRow);
      message.textContent = profile.addresses.length || profile.details ? '' : 'Wähle im Shop eine Lieferadresse aus und aktiviere „Adresse im Kundenkonto speichern“.';
      if (profile.details) {
        const label = formatMainAddress(profile.details);
        const row = document.createElement('li');
        row.textContent = 'Hauptadresse · ' + label;
        profileAction(row,'Verwenden',event => {
          event.stopPropagation();
          dialog.close();
          form.elements.mode.value = 'delivery';
          document.getElementById('saveCustomerAddress').checked = false;
          openDeliveryAddress(label);
        });
        profileAction(row,'Bearbeiten',() => openCustomerSection('account'));
        list.append(row);
      }
      for (const address of profile.addresses) {
        const row = document.createElement('li');
        row.textContent = address.label;
        profileAction(row,'Verwenden',() => {
          dialog.close();
          form.elements.mode.value = 'delivery';
          document.getElementById('saveCustomerAddress').checked = false;
          form.dispatchEvent(new CustomEvent('bringness:use-address',{detail:address}));
        });
        profileAction(row,'Entfernen',async () => {
          await customerRequest('address',{id:address.id,remove:true});
          await openCustomerSection('addresses');
        });
        list.append(row);
      }
      return;
    }
    const cards = section === 'rewards' ? profile.cards.filter(card => card.joined) : profile.cards;
    if (cards.length) message.textContent = 'Stempel zählen bei bezahlten Bestellungen. Testbestellungen zählen nicht.';
    if (!cards.length) message.textContent = section === 'rewards' ? 'Prämien erscheinen hier, sobald du eine Stempelkarte aktiviert hast.' : 'Aktuell bietet kein Shop eine Stempelkarte an.';
    for (const card of cards) {
      const row = document.createElement('li');
      const count = Math.min(card.stamps,card.target);
      row.textContent = card.name + ' · ' + count + ' von ' + card.target + ' Stempeln · ' + card.reward;
      if (card.joined && count === card.target) {
        const code = document.createElement('p');
        row.append(code);
        profileAction(row,'Prämiencode anzeigen',async () => {
          const result = await customerRequest('reward',{id:card.id});
          code.textContent = 'An der Kasse vorzeigen: ' + result.code;
        });
      }
      if (!card.joined) profileAction(row,'Stempelkarte aktivieren',async () => {
        await customerRequest('stamp-card',{id:card.id});
        await openCustomerSection('stamps');
      });
      list.append(row);
    }
  } catch (error) { message.textContent = error.message; }
}
document.getElementById('menuAddresses').onclick = () => openCustomerSection('addresses');
form.addEventListener('bringness:save-address',async event => {
  const {address,complete} = event.detail;
  try { await customerRequest('address',address); complete(); }
  catch (error) { complete(error.message); }
});
addEventListener('pageshow',event => {
  if (event.persisted && hasSearch && !demo) void loadCustomerProfile().catch(() => {});
});

const trackingKey = 'bringness.portal.testTracking';
const statusLabels = {
  received:'Eingegangen',open:'Eingegangen',kitchen:'Angenommen',preparing:'In Zubereitung',ready:'Abholbereit',
  dispatched:'Unterwegs',collected:'Abgeholt',delivered:'Zugestellt',cancelled:'Storniert'
};
let tracked;
let trackingTimer;
if (!demo) {
  try { tracked = JSON.parse(sessionStorage.getItem(trackingKey)); } catch {}
}

function followTestOrder(order) {
  clearTimeout(trackingTimer);
  tracked = order;
  tracking.hidden = false;
  showOrderConfirmation(order.orderId,order.orderNumber);
  trackingText.textContent = 'Testbestellung eingegangen';
  try { sessionStorage.setItem(trackingKey,JSON.stringify(order)); } catch {}

  async function refresh() {
    let terminal = false;
    try {
      const response = await fetch('/api/v1/delivery-portal/test-status',{
        headers:{authorization:'Bearer ' + order.requestId}
      });
      if (!response.ok) {
        terminal = response.status === 404;
        throw Error();
      }
      const {status,mode} = await response.json();
      if (tracked !== order) return;
      const label = status === 'ready' && mode === 'delivery' ? 'Fertig zur Übergabe' : statusLabels[status];
      if (!label) throw Error();
      trackingText.textContent = 'Testbestellung · ' + label;
      renderOrderProgress(status,mode);
      terminal = ['collected','delivered','cancelled'].includes(status);
    } catch {
      if (tracked !== order) return;
      trackingText.textContent = terminal ? 'Testbestellung nicht mehr verfügbar.' : 'Status wird erneut abgefragt …';
    }
    if (!terminal && tracked === order) trackingTimer = setTimeout(refresh,4000);
  }
  void refresh();
}
const paymentReturn = !demo && /^#(onlinezahlung|zahlung)=([a-f0-9-]{36})$/i.exec(location.hash);
if (!paymentReturn && tracked?.orderId && tracked.requestId) followTestOrder(tracked);
if (paymentReturn) {
  const [,kind,paymentRequest] = paymentReturn;
  const live = kind==='onlinezahlung';
  const paymentLabel = live ? 'Onlinezahlung' : 'Mollie-Testzahlung';
  trackingHeading.textContent = 'Zahlung wird geprüft';
  tracking.classList.remove('confirmation-success');
  document.body.classList.add('pickup-order-confirmed');
  clearTimeout(trackingTimer);
  const paymentTracking = {};
  tracked = paymentTracking;
  tracking.hidden = false;
  trackingText.textContent = paymentLabel+' wird geprüft …';
  const refreshPayment = async () => {
    try {
      const endpoint = live ? 'payment-status' : 'test-payment-status';
      const response = await fetch('/api/v1/delivery-portal/'+endpoint,{
        headers:{authorization:'Bearer '+paymentRequest}
      });
      if (tracked !== paymentTracking) return;
      if (live && response.status===401) {
        const login=document.createElement('button');login.type='button';login.textContent='Anmelden';
        login.onclick=()=>openCustomerLogin(()=>{clearTimeout(trackingTimer);void refreshPayment();});
        trackingText.replaceChildren(document.createTextNode('Bitte anmelden, um den Zahlungsstatus zu sehen. '),login);
        trackingTimer=setTimeout(refreshPayment,5000);return;
      }
      if (response.status===404) {
        trackingText.textContent = 'Zahlung derzeit nicht abrufbar.';
        return;
      }
      if (!response.ok) throw Error();
      const payment = await response.json();
      if (tracked !== paymentTracking) return;
      if (payment.status==='paid') {
        if (typeof payment.orderId !== 'string' || !payment.orderId) throw Error();
        if (!live) {
          history.replaceState(null,'',location.pathname+location.search);
          followTestOrder({orderId:payment.orderId,requestId:paymentRequest});
          return;
        }
        showOrderConfirmation(payment.orderId,payment.orderNumber);
        const status = payment.fulfillmentStatus==='ready'&&(payment.mode??initialMode)==='delivery'?'Fertig zur Übergabe':statusLabels[payment.fulfillmentStatus];
        const paidLabel=payment.paymentMode==='test'?'Mollie-Testzahlung bezahlt – keine Abbuchung':'Online bezahlt';
        trackingText.textContent = status ? paidLabel+' · '+status : paidLabel;
        if(payment.fulfillmentStatus==='dispatched'&&payment.driverTracking){
          const tracking=payment.driverTracking,eta=Date.parse(tracking.etaAt),updated=Date.parse(tracking.updatedAt);
          if(Number.isFinite(eta)&&Number.isFinite(updated)&&Date.now()-updated<300000){
            const minutes=Math.ceil((eta-Date.now())/60000);
            trackingText.append(document.createElement('br'),document.createTextNode(minutes>0?'Voraussichtliche Ankunft: ca. '+minutes+' Min.':'Ankunftszeit wird aktualisiert.'));
            const p=tracking.position;
            if(p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180){
              const link=document.createElement('a');link.textContent='Ungefähren Fahrerstandort ansehen';link.href='https://www.openstreetmap.org/?mlat='+p.latitude+'&mlon='+p.longitude+'#map=15/'+p.latitude+'/'+p.longitude;link.target='_blank';link.rel='noopener noreferrer';trackingText.append(document.createElement('br'),link);
            }
          }
        }

        renderOrderProgress(payment.fulfillmentStatus,payment.mode ?? initialMode);
        if (['collected','delivered','cancelled'].includes(payment.fulfillmentStatus)) return;
        trackingTimer = setTimeout(refreshPayment,5000);
        return;
      }
      if (live && payment.checkoutUrl) {
        const link=document.createElement('a');link.textContent='Zahlung bei Mollie fortsetzen';link.href=payment.checkoutUrl;
        trackingText.replaceChildren(document.createTextNode('Zahlung ist noch offen. '),link);
        trackingTimer=setTimeout(refreshPayment,5000);return;
      }
      if (['canceled','expired','failed','review'].includes(payment.status)) {
        trackingHeading.textContent = payment.status==='review'?'Zahlung wird abgeglichen':'Zahlung nicht bestätigt';
        trackingText.textContent = payment.status==='review'?'Der Shop prüft den Zahlungsstatus dieser Bestellung.':paymentLabel+' konnte nicht freigegeben werden.';
        return;
      }
    } catch {}
    if (tracked !== paymentTracking) return;
    trackingText.textContent = 'Bestätigung steht aus. Status wird erneut abgefragt …';
    trackingTimer = setTimeout(refreshPayment,5000);
  };
  void refreshPayment();
}
const quantities = new Map();
let mobileBasketButton;

function checkoutPicture(dish,cls='checkout-item-image') {
  const box=document.createElement('span');box.className=cls;
  const fallback=document.createElement('span');fallback.className='checkout-image-fallback';fallback.textContent=(dish.name||'').trim().slice(0,2).toLocaleUpperCase('de');fallback.setAttribute('aria-hidden','true');box.append(fallback);
  if(typeof dish.image==='string' && /^(https:\/\/|\/(?!\/)|data:image\/(?:jpeg|png|webp);base64,)/.test(dish.image)){
    const image=document.createElement('img');image.alt='';image.src=dish.image;image.loading='lazy';image.onerror=()=>image.remove();box.append(image);
  }
  return box;
}

function renderBasket() {
  const empty = !selection || quantities.size === 0;
  basket.hidden = restaurantKey ? false : empty;
  basketItems.replaceChildren();
  if (mobileBasketButton) mobileBasketButton.hidden = empty;
  if (restaurantKey) {
    document.getElementById('shopBasketEmpty').hidden = !empty;
    document.getElementById('shopBasketSummary').hidden=empty;
    document.getElementById('basketHeading').textContent = 'Warenkorb';
    finish.hidden = empty; finish.disabled = empty || orderingBlocked;
    updateBasketAddress(selection?.delivery ?? form.elements.mode.value==='delivery',selection?.postcode ?? form.elements.postcode.value);
    if (empty) { document.getElementById('basketAddressLoginNotice').hidden = true; document.getElementById('shopBasketProgress').hidden=true; basketTotal.textContent = ''; document.getElementById('basketMinimum').textContent = ''; addressFields.hidden = true; document.getElementById('basketPreviewNotice').hidden = true; document.getElementById('basketRestaurant').textContent = ''; if (shopBasketRestored) saveShopBasket(); return; }
  }
  if (basket.hidden) return;
  const {restaurant, delivery} = selection;
  // Keep the address in the review, not a second mandatory basket form.
  if(delivery && selection.onlinePickup && !addressDraftEdited && !pendingOrder)prefillReviewAddress(selection.postcode);
  const inReview=reviewAddressSlot.contains(addressFields);
  addressFields.hidden = !inReview;
  addressFields.disabled = !inReview || Boolean(pendingOrder) || sending;
  document.getElementById('deliveryAddressHint').textContent=selection.mollieTestCheckout?'Testzahlung – keine echte Abbuchung.':'Die Lieferadresse wird vor der Zahlung geprüft.';
  document.getElementById('basketRestaurant').textContent = restaurant.name + (delivery ? ' · Lieferung' : ' · Abholung');
  let subtotal = 0;
  let deposit = 0;
  for (const [dish, quantity] of quantities) {
    const row = document.createElement('li');
    const remove = document.createElement('button');
    row.textContent = quantity + ' × ' + dish.name + ' · ' + money.format(dish.cents * quantity / 100) + ' ';
    if (restaurantKey) {
      row.textContent = '';
      const label=document.createElement('strong');label.textContent=dish.name;
      const amount=document.createElement('span');amount.className='shop-line-price';amount.textContent=money.format(dish.cents*quantity/100);
      const unit = document.createElement('small');
      unit.textContent = money.format(dish.cents / 100) + ' je Stück';
      label.append(document.createElement('br'),unit);
      row.append(checkoutPicture(dish,'shop-basket-thumb'),label,amount);
    }
    remove.type = 'button';
    remove.textContent = '1 entfernen';
    remove.setAttribute('aria-label','Eine Portion ' + dish.name + ' entfernen');
    remove.disabled = Boolean(pendingOrder);
    remove.onclick = () => {
      if (quantity === 1) quantities.delete(dish);
      else quantities.set(dish, quantity - 1);
      basketMessage.textContent = '';
      renderBasket();
    };
    if (restaurantKey) {
      const controls=document.createElement('div');controls.className='shop-quantity';remove.textContent='−';
      const count=document.createElement('span');count.textContent=String(quantity);count.setAttribute('aria-label','Menge');
      const increase=document.createElement('button');increase.type='button';increase.textContent='+';increase.setAttribute('aria-label','Eine Portion '+dish.name+' hinzufügen');
      increase.disabled=Boolean(pendingOrder)||orderingBlocked||sending;
      increase.onclick=()=>addDish(restaurant,delivery,dish,selection.postcode,selection.mollieTestCheckout,selection.onlinePickup,selection.basketPreview);
      controls.append(remove,count,increase);row.append(controls);
    } else row.append(remove);
    basketItems.append(row);
    subtotal += dish.cents * quantity;
    deposit += (dish.depositCents ?? 0) * quantity;
  }
  const fee = delivery ? restaurant.feeCents : 0;
  const missing = delivery ? Math.max(0,restaurant.minimumCents - subtotal) : 0;
  if(restaurantKey){
    const count=[...quantities.values()].reduce((a,b)=>a+b,0);
    const summary = document.getElementById('shopBasketSummary');
    const values = [[count + ' Artikel', money.format(subtotal / 100)], [delivery ? 'Liefergebühr' : 'Abholung', money.format(fee / 100)]];
    if (deposit) values.push(['Pfand',money.format(deposit / 100)]);
    const taxes = new Map();
    for (const [dish, quantity] of quantities) {
      if (dish.taxRate == null) continue;
      const gross = dish.cents * quantity;
      const rate = Number(dish.taxRate);
      const tax = gross - Math.round(gross / (1 + rate / 100));
      taxes.set(rate, (taxes.get(rate) ?? 0) + tax);
    }
    for (const [rate,tax] of [...taxes].sort(([a],[b]) => a-b)) {
      values.push(['Davon MwSt. auf Artikel (' + rate.toLocaleString('de-DE') + ' %)',money.format(tax / 100)]);
    }
    summary.replaceChildren(...values.map(([label,amount]) => {
      const row = document.createElement('span');
      const value = document.createElement('strong');
      value.textContent = amount;
      row.append(label,value);
      return row;
    }));
    const progress=document.getElementById('shopBasketProgress');progress.hidden=!delivery||!restaurant.minimumCents;
    progress.max=Math.max(1,restaurant.minimumCents||1);progress.value=Math.min(subtotal,progress.max);progress.setAttribute('aria-label','Mindestbestellwert erreicht zu '+Math.min(100,Math.round(subtotal/progress.max*100))+' Prozent');
  }
  basketTotal.textContent = 'Gesamt ' + money.format((subtotal + fee + deposit) / 100) +
    (fee && !restaurantKey ? ' · inkl. ' + money.format(fee / 100) + ' Lieferung' : '');
  if (mobileBasketButton) {
    const count = [...quantities.values()].reduce((sum,qty) => sum + qty,0);
    mobileBasketButton.textContent = 'Warenkorb · ' + count + ' · ' + money.format((subtotal + fee + deposit) / 100);
  }
  document.getElementById('basketMinimum').textContent = missing
    ? 'Zum Mindestbestellwert fehlen ' + money.format(missing / 100) + '.' : '';
  document.getElementById('basketHeading').textContent = restaurantKey || selection.onlinePickup ? 'Warenkorb' : 'Testwarenkorb';
  const needsAddress = delivery && restaurant.requiresDeliveryAddress === true;
  const addressNeedsLogin = Boolean(restaurantKey) && needsAddress && !customerSignedIn;
  finish.classList.toggle('address-needs-login', addressNeedsLogin);
  document.getElementById('basketAddressLoginNotice').hidden = !addressNeedsLogin;
  const testDelivery = foodShop && restaurant.id === orderingTestShopId;
  finish.textContent = pendingOrder ? 'Zahlungsstatus abgleichen' : selection.onlinePickup ? 'Online zahlen' : needsAddress ? (testDelivery ? 'Testbestellung abschließen' : 'Lieferadresse auswählen') : 'Zur Bestellübersicht';
  finish.hidden = basket.contains(form);
  finish.disabled = sending || (Boolean(missing) && !needsAddress) || (Boolean(restaurantKey) && orderingBlocked);
  if (restaurantKey) saveShopBasket();
  document.getElementById('basketPreviewNotice').hidden = !selection.basketPreview || needsAddress;
}

const reviewPage = document.getElementById('orderReview');
const reviewHash = '#bestelluebersicht';
let reviewedSelection;
let basketAddressParent;
const reviewFeedback=document.getElementById('orderReviewFeedback');
const reviewAddressSlot=document.getElementById('orderReviewAddressFields');
function checkoutFeedback(message,link){
  basketMessage.replaceChildren(document.createTextNode(message));
  if(link)basketMessage.append(link);
  reviewFeedback.hidden=!message;
  reviewFeedback.replaceChildren(document.createTextNode(message));
  if(link){const copy=link.cloneNode(true);copy.onclick=link.onclick;reviewFeedback.append(copy);}
}
function syncReviewControls(){
  const locked=sending||Boolean(pendingOrder);
  for(const id of ['orderReviewBack','orderReviewAddressEdit','orderReviewPaymentEdit'])document.getElementById(id).disabled=locked;
  document.querySelector('#orderReviewPaymentOptions input').disabled=locked;
  document.getElementById('orderReviewConfirm').disabled=sending||!selection||(!pendingOrder&&(selection.basketPreview||orderingBlocked));
  if(!reviewPage.hidden&&selection){
    document.getElementById('orderReviewConfirm').textContent=sending?'Bitte warten …':pendingOrder?'Zahlungsstatus abgleichen':selection.basketPreview?'Bestellung derzeit nicht verfügbar':selection.onlinePickup?(selection.mollieTestCheckout?'Weiter zur Mollie-Testzahlung':'Jetzt zahlungspflichtig bestellen – weiter zu Mollie'):'Testbestellung bestätigen';
  }
}
function resetReviewAddress(){
  if(basketAddressParent){basketAddressParent.append(addressFields);basketAddressParent=null;}
  reviewAddressSlot.hidden=true;addressFields.hidden=true;addressFields.disabled=true;
}
function prefillReviewAddress(postcode){
  const d=customerCheckoutDetails;
  if(!customerSignedIn||!d||addressDraftEdited||pendingOrder)return;
  if(!addressInputs.recipient.value.trim())addressInputs.recipient.value=[d.firstName,d.lastName].filter(Boolean).join(' ');
  const primary=mainAddressFor(postcode);
  const selected=selectedAddressFor(postcode);
  const [street,locality]=String(selected?.label??'').split(', ');
  const alternate=street&&locality?.startsWith(postcode+' ')?{street,city:locality.slice(6)}:undefined;
  const address=primary??alternate;
  if(address){
    if(!addressInputs.street.value.trim())addressInputs.street.value=address.street;
    if(!addressInputs.city.value.trim())addressInputs.city.value=address.city;
  }
}
function completeCheckoutAddress(){return Object.values(addressInputs).every(input=>input.value.trim())&&/\d/.test(addressInputs.street.value);}
function updateBasketAddress(delivery,postcode){
  const summary=document.getElementById('shopBasketAddress');
  const primary=delivery&&mainAddressFor(postcode);
  const alternate=delivery&&selectedAddressFor(postcode)?.label;
  const label=delivery&&addressDraftEdited&&completeCheckoutAddress()?addressInputs.street.value.trim()+', '+postcode+' '+addressInputs.city.value.trim():primary?formatMainAddress(primary):alternate;
  summary.hidden=!label;
  document.getElementById('shopBasketAddressText').textContent=label||'';
  document.getElementById('shopBasketPostcode').parentElement.hidden=Boolean(label);
}
function updateReviewAddress(){
  if(!selection?.delivery||!selection.onlinePickup)return;
  const address=Object.values(addressInputs).map(input=>input.value.trim()).filter(Boolean).join(', ');
  document.getElementById('orderReviewAddress').textContent=address?address+', '+selection.postcode:'PLZ '+selection.postcode+' · Bitte Lieferadresse ergänzen.';
}
for(const input of Object.values(addressInputs))input.addEventListener('input',()=>{addressDraftEdited=true;updateReviewAddress();});

function reviewFingerprint() {
  if (!selection) return '';
  return JSON.stringify([selection.restaurant.id,selection.delivery,selection.postcode,selection.restaurant.feeCents,selection.basketPreview,selection.onlinePickup,selection.mollieTestCheckout,selection.restaurant.onlinePaymentMode,
    ...[...quantities].map(([dish,quantity])=>[dish.id,dish.cents,dish.depositCents,dish.taxRate,quantity])]);
}
function closeOrderReview({navigate=true,focus=true}={}) {
  resetReviewAddress();
  if(restaurantKey && selection)updateBasketAddress(selection.delivery,selection.postcode);
  reviewPage.hidden=true;
  document.body.classList.remove('order-review-active');
  if(navigate && location.hash===reviewHash) history.replaceState(null,'',location.pathname+location.search);
  if(focus) finish.focus({preventScroll:true});
}
function openOrderReview({navigate=true}={}) {
  if(!selection || !quantities.size || sending || pendingOrder) return;
  reviewedSelection = reviewFingerprint();
  const {restaurant,delivery,postcode}=selection;
  const set=(id,value)=>{document.getElementById(id).textContent=value};
  const el=(tag,content,cls)=>{const n=document.createElement(tag);if(content!=null)n.textContent=content;if(cls)n.className=cls;return n};
  set('orderReviewShop',restaurant.name);
  set('orderReviewShopFacts',(delivery?'Liefer-PLZ ':'Abhol-PLZ ')+postcode+(restaurant.minutes?' · '+(delivery?'Lieferung':'Abholung')+' ca. '+restaurant.minutes+' Min.':''));
  const list=document.getElementById('orderReviewItems'),summary=document.getElementById('orderReviewSummary');
  list.replaceChildren();summary.replaceChildren();
  let subtotal=0,deposit=0,unknownTax=false;
  const taxes=new Map();
  const line=(target,label,cents,cls)=>{const row=el('div',null,cls),dt=el('dt',label),dd=el('dd',money.format(cents/100));row.append(dt,dd);target.append(row)};
  for(const [dish,quantity] of quantities){
    const gross=dish.cents*quantity,row=el('li');
    const picture=checkoutPicture(dish);
    const name=el('div',null,'checkout-item-name');name.append(el('strong',dish.name));
    if(dish.modeVariant?.label && !dish.name.includes(dish.modeVariant.label))name.append(el('small',dish.modeVariant.label));
    row.append(picture,name,el('span',quantity+' ×','checkout-item-quantity'),el('span',money.format(dish.cents/100),'checkout-unit-price'),el('strong',money.format(gross/100),'checkout-line-price'));list.append(row);
    subtotal+=gross;deposit+=(dish.depositCents??0)*quantity;
    const rate=Number(dish.taxRate);
    if(dish.taxRate==null||!Number.isFinite(rate)||rate<0||rate>100)unknownTax=true;
    else taxes.set(rate,(taxes.get(rate)??0)+gross-Math.round(gross/(1+rate/100)));
  }
  const fee=delivery?restaurant.feeCents:0;
  for(const target of [summary]){
    line(target,'Zwischensumme',subtotal);
    if(delivery)line(target,'Lieferung',fee);
    if(deposit)line(target,'Pfand',deposit);
    for(const [rate,tax] of [...taxes].sort(([a],[b])=>a-b))line(target,'Davon MwSt. auf Artikel ('+rate.toLocaleString('de-DE')+' %)',tax,'checkout-tax');
    line(target,'Gesamtbetrag (inkl. MwSt.)',subtotal+fee+deposit,'checkout-grand-total');
  }
  const notes=[];
  if(unknownTax||fee||deposit)notes.push('Steueraufschlüsselung auf Artikel mit bekannten Steuersätzen; Gebühren und Pfand sind im Gesamtbetrag enthalten.');
  if(selection.basketPreview)notes.push('BRG-PAY-01 – Online-Zahlung für diesen Betrieb noch nicht eingerichtet. Der Shop muss die Zahlungsart freigeben.');
  else if(selection.mollieTestCheckout)notes.push('Mollie-Testzahlung – keine echte Abbuchung.');
  else if(!selection.onlinePickup)notes.push('Testbestellung – keine echte Abbuchung.');
  set('orderReviewNote',notes.join(' '));
  set('orderReviewAddressLabel',delivery?'Lieferadresse':'Abholadresse');
  if(delivery&&selection.onlinePickup)prefillReviewAddress(postcode);
  const testAddress=Object.values(addressInputs).map(n=>n.value.trim()).filter(Boolean).join(', ');
  const addressText=document.getElementById('addressSearch').value.trim();
  set('orderReviewAddress',delivery? ((selection.mollieTestCheckout||selection.onlinePickup)&&testAddress?testAddress+', '+postcode:savedDeliveryPoint(postcode)&&addressText&&!/^\d{0,5}$/.test(addressText)?addressText:'PLZ '+postcode+' · vollständige Adresse nicht angezeigt'):(restaurant.shopProfile?.address||'Abhol-PLZ '+postcode));
  document.getElementById('orderReviewAddressEdit').hidden=!delivery;
  set('orderReviewModeLabel',delivery?'Lieferung':'Abholung');set('orderReviewMode',restaurant.minutes?'ca. '+restaurant.minutes+' Min.':'Zeit nicht hinterlegt');
  set('orderReviewPayment',selection.basketPreview?'Nicht verfügbar':selection.mollieTestCheckout?'Mollie-Testzahlung':selection.onlinePickup?'Online-Zahlung beim Zahlungsanbieter':'Keine Zahlung (Testbetrieb)');
  const paymentEdit=document.getElementById('orderReviewPaymentEdit');
  paymentEdit.hidden=!selection.onlinePickup||selection.basketPreview;
  paymentEdit.setAttribute('aria-expanded','false');
  document.getElementById('orderReviewPaymentOptions').hidden=true;
  set('orderReviewPaymentOption',selection.mollieTestCheckout?'Mollie-Testzahlung':'Online-Zahlung (Mollie)');
  set('orderReviewPaymentHelp',selection.mollieTestCheckout?'Testmodus: Wähle die Test-Zahlungsart bei Mollie. Es wird kein Geld abgebucht.':'Wähle oder ändere deine verfügbare Zahlungsart bei Mollie vor der endgültigen Zahlung.');
  if(delivery&&selection.onlinePickup){
    basketAddressParent??=addressFields.parentElement;
    reviewAddressSlot.append(addressFields);reviewAddressSlot.hidden=completeCheckoutAddress();addressFields.hidden=false;addressFields.disabled=false;
    updateReviewAddress();
  }else resetReviewAddress();
  checkoutFeedback('');
  reviewPage.hidden=false;document.body.classList.add('order-review-active');
  syncReviewControls();
  if(navigate&&location.hash!==reviewHash)history.pushState(null,'',location.pathname+location.search+reviewHash);
  reviewPage.focus({preventScroll:true});reviewPage.scrollIntoView?.({block:'start'});
}
document.getElementById('orderReviewBack').addEventListener('click',()=>closeOrderReview());
document.getElementById('orderReviewAddressEdit').addEventListener('click',()=>{
  if(pendingOrder||sending)return;
  if(selection?.delivery&&selection.onlinePickup){reviewAddressSlot.hidden=false;addressInputs.recipient.focus();return;}
  closeOrderReview();
  if(restaurantKey)openDeliveryAddress();
});
document.getElementById('orderReviewPaymentEdit').addEventListener('click',()=>{
  if(pendingOrder||sending||!selection?.onlinePickup)return;
  const panel=document.getElementById('orderReviewPaymentOptions');
  panel.hidden=!panel.hidden;
  document.getElementById('orderReviewPaymentEdit').setAttribute('aria-expanded',String(!panel.hidden));
});
window.addEventListener('popstate',()=>{
  if(location.hash===reviewHash&&selection&&quantities.size&&!pendingOrder)openOrderReview({navigate:false});
  else closeOrderReview({navigate:false,focus:false});
});
document.getElementById('orderReviewConfirm').addEventListener('click',event=>{
  if(!selection||(!pendingOrder&&selection.basketPreview)||sending||!quantities.size)return;
  if(!pendingOrder&&reviewedSelection!==reviewFingerprint()){openOrderReview();return;}
  void finishOrder(event,true);
});
finish.addEventListener('click', event => void finishOrder(event));
async function finishOrder(event, reviewed = false) {
  if (!selection || !quantities.size || sending || (!pendingOrder && restaurantKey && orderingBlocked) || (!reviewed && (basket.hidden || finish.hidden || finish.disabled))) return;
  if (!customerSignedIn) { event.stopPropagation(); if(!reviewPage.hidden)closeOrderReview({focus:false}); openCustomerLogin(); return; }
  // For an online order the server independently resolves the full postal address
  // and enforces the radius before reserving a payment. Browser suggestions are
  // optional, including when Photon is unavailable to the browser. Preserve the
  // original address-picker flow for non-online shops and missing postcodes.
  const manualOnlineAddress = selection.onlinePickup && /^\d{5}$/.test(selection.postcode);
  if (!pendingOrder && selection.delivery && selection.restaurant.requiresDeliveryAddress && !manualOnlineAddress) {
    event.stopPropagation();
    const current = selection;
    sending = true;
    finish.disabled = true;
    basketMessage.textContent = 'Gespeicherte Lieferadresse wird geprüft …';
    let verified;
    try { verified = await verifyMainDeliveryAddress(current.restaurant,current.postcode); }
    catch { /* Let the customer choose a different address if verification fails. */ }
    finally { sending = false; }
    if (selection !== current || !quantities.size) {
      renderBasket();
      return;
    }
    if (verified) {
      const testOrder = foodShop && verified.id === orderingTestShopId;
      current.restaurant = verified;
      current.basketPreview = !demo && !testOrder && !verified.onlineCheckout;
      current.onlinePickup = verified.onlineCheckout === true;
      current.mollieTestCheckout = current.onlinePickup && verified.onlinePaymentMode==='test';
      updateStorefrontAvailability(verified);
      basketMessage.textContent = 'Lieferadresse bestätigt.';
      renderBasket();
      if (finish.disabled) return;
    } else {
      if (restaurantKey && customerSignedIn) {
        const input = document.getElementById('addressSearch');
        const editor = document.getElementById('locationEditor');
        editor.open = false;
        document.body.classList.remove('shop-location-open');
        finish.after(form);
        form.querySelector('fieldset').hidden = true;
        form.querySelector('.search-row > button').textContent = 'Lieferadresse übernehmen';
        if (customerMainAddress && /^\d{0,5}$/.test(input.value.trim())) input.value = customerMainAddress;
        input.focus();
        basketMessage.textContent = 'Wähle die vollständige Adresse aus den Vorschlägen, um die Bestellung fortzusetzen.';
      } else {
        openDeliveryAddress();
      }
      renderBasket();
      return;
    }
  }
  if (selection.basketPreview && !pendingOrder) { if (!reviewed) openOrderReview(); return; }
  if (!pendingOrder && (!reviewed || reviewedSelection !== reviewFingerprint())) { openOrderReview(); return; }
  if (demo) {
    const order = {number:'DEMO',shop:selection.restaurant.name,mode:selection.delivery?'delivery':'pickup',simulation:true,
      totalCents:[...quantities].reduce((sum,[dish,qty])=>sum+(dish.cents+(dish.depositCents??0))*qty,0)+(selection.delivery?selection.restaurant.feeCents:0),
      items:[...quantities].map(([dish,qty])=>({name:dish.name,image:dish.image,cents:dish.cents,qty}))};
    closeOrderReview({focus:false});showTestConfirmation(order);
    selection=null; quantities.clear(); renderBasket();
    return;
  }

  if (!customerSignedIn) {
    sending = true;
    try {
      await refreshCustomerSession();
    } catch {
      basketMessage.textContent = 'Kundenanmeldung derzeit nicht erreichbar. Bitte versuche es erneut.';
      return;
    } finally { sending = false; }
    if (!customerSignedIn) {
      openCustomerLogin();
      return;
    }
  }
  const {restaurant, delivery, postcode, onlinePickup} = selection;
  if(onlinePickup&&!pendingOrder&&!['test','live'].includes(restaurant.onlinePaymentMode)){checkoutFeedback('Zahlungsmodus nicht bestätigt. Bitte den Shop neu laden und erneut prüfen.');return;}
  let address;
  if (delivery && (selection.mollieTestCheckout || onlinePickup) && !pendingOrder) {
    for (const field of Object.values(addressInputs)) {
      if (!field.value.trim()) {
        reviewAddressSlot.hidden=false;
        checkoutFeedback('Bitte die Lieferadresse vollständig eingeben.');
        field.focus();
        return;
      }
    }
    address = Object.fromEntries(Object.entries(addressInputs).map(([key,field])=>[key,field.value.trim()]));
    if(!/\d/.test(address.street)){reviewAddressSlot.hidden=false;checkoutFeedback('Bitte Straße und Hausnummer eingeben.');addressInputs.street.focus();return;}
  }
  const retrying=Boolean(pendingOrder);
  pendingOrder ??= {
    requestId:crypto.randomUUID(), restaurantId:restaurant.id, postcode,
    mode:delivery ? 'delivery' : 'pickup',
    address,
    ...(onlinePickup&&['test','live'].includes(restaurant.onlinePaymentMode)?{expectedPaymentMode:restaurant.onlinePaymentMode}:{}),
    deliveryPoint: delivery ? savedDeliveryPoint(postcode) : undefined,
    items:[...quantities].map(([dish,qty])=>({id:dish.id,qty})),
    expectedTotalCents:[...quantities].reduce((sum,[dish,qty])=>sum+(dish.cents+(dish.depositCents ?? 0))*qty,0) +
      (delivery ? restaurant.feeCents : 0)
  };
  sending = true;
  renderBasket();
  syncReviewControls();
  checkoutFeedback(onlinePickup ? 'Weiterleitung zu Mollie wird vorbereitet …' : 'Testbestellung wird übertragen …');
  try {
    const endpoint = onlinePickup ? 'checkout' : selection.mollieTestCheckout ? 'test-checkout' : 'test-order';
    const response = await fetch('/api/v1/delivery-portal/'+endpoint,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(pendingOrder)
    });
    let result;try{result=await response.json();}catch{throw Error('BRG-PAY-03 – Antwort des Zahlungsservers fehlt oder ist unvollständig.');}
    if (!response.ok) {
      if (onlinePickup && result.resumeIntentId) {
        const link=document.createElement('a');link.textContent='Offene Zahlung anzeigen';link.href=location.pathname+location.search+'#onlinezahlung='+encodeURIComponent(result.resumeIntentId);
        link.onclick=event=>{event.preventDefault();location.assign(link.href);location.reload();};
        checkoutFeedback((result.error||'Eine offene Zahlung besteht bereits.')+' ',link);return;
      }
      // These address errors are explicitly produced before a checkout intent is
      // reserved; even a same-request retry may safely correct its address.
      const addressRejectedBeforeReservation = (response.status===409 && result.errorCode==='BRG-ADRESSE-01') || (response.status===503 && result.errorCode==='BRG-ADRESSE-02');
      if(addressRejectedBeforeReservation)reviewAddressSlot.hidden=false;
      if (addressRejectedBeforeReservation || (!retrying && [400,401,403,404,409,415,429].includes(response.status))) pendingOrder = null;
      if (response.status === 401 && (onlinePickup || selection.mollieTestCheckout)) {
        setCustomerSignedIn(false);
        if(!reviewPage.hidden)closeOrderReview({focus:false});openCustomerLogin();
        return;
      }
      throw Error((result.errorCode&&!String(result.error||'').includes(result.errorCode)?result.errorCode+' – ':'')+(result.error || 'Übertragung fehlgeschlagen.'));
    }
    if (onlinePickup || selection.mollieTestCheckout) {
      if(onlinePickup&&pendingOrder.expectedPaymentMode&&result.paymentMode!==pendingOrder.expectedPaymentMode){
        checkoutFeedback('BRG-PAY-03 – Der bestätigte Zahlungsmodus passt nicht zur Bestellung. Bitte denselben Vorgang prüfen; keine Weiterleitung.');
      }
      else if (result.checkoutUrl) {
        const url=new URL(result.checkoutUrl);
        if(url.protocol!=='https:'||!['checkout.mollie.com','www.mollie.com'].includes(url.hostname)||url.username||url.password||url.port||url.hash)throw Error('BRG-PAY-03 – Ungültige Zahlungsweiterleitung.');
        location.assign(url.href);
      }
      else if (onlinePickup && ['failed','expired','canceled'].includes(result.status)) {
        pendingOrder=null;
        checkoutFeedback(({failed:'BRG-PAY-07 – Zahlung fehlgeschlagen.',expired:'BRG-PAY-08 – Zahlung abgelaufen.',canceled:'BRG-PAY-09 – Zahlung abgebrochen.'})[result.status]+' Du kannst einen neuen Versuch starten.');
      }
      else if (onlinePickup && result.intentId) {
        const link=document.createElement('a');link.textContent='Zahlungsstatus öffnen';link.href=location.pathname+location.search+'#onlinezahlung='+encodeURIComponent(result.intentId);link.onclick=event=>{event.preventDefault();location.assign(link.href);location.reload();};
        checkoutFeedback('Diesen Bestellvorgang weiter prüfen: ',link);
      } else checkoutFeedback('BRG-PAY-03 – Mollie hat den Start noch nicht bestätigt. Bitte denselben Vorgang abgleichen.');
      return;
    }
    if (typeof result.number !== 'string' || !result.number.trim()) throw Error();
    clearTimeout(trackingTimer);
    tracked = null;
    const completedOrder = {id:result.orderId,number:result.number,shop:restaurant.name,
      mode:pendingOrder.mode,totalCents:pendingOrder.expectedTotalCents,placedAt:Date.now(),
      items:[...quantities].map(([dish,qty])=>({name:dish.name,image:dish.image,cents:dish.cents,qty}))};
    closeOrderReview({focus:false});showTestConfirmation(completedOrder);
    pendingOrder = null;
    selection = null;
    quantities.clear();
    status.textContent = '';
  } catch (error) {
    checkoutFeedback(pendingOrder
      ? ((error instanceof TypeError||!error.message?'BRG-PAY-03 – Antwort fehlt.':error.message)+' Bitte denselben Vorgang abgleichen.')
      : error.message);
  } finally {
    sending = false;
    renderBasket();
    syncReviewControls();
  }
}

function addDish(restaurant, delivery, dish, postcode = '', mollieTestCheckout = false, onlinePickup = false, basketPreview = false, amount = 1) {
  if (pendingOrder || sending || (restaurantKey && orderingBlocked)) return;
  const sameRestaurant = demo ? selection?.restaurant === restaurant : selection?.restaurant.id === restaurant.id;
  if (!sameRestaurant || selection.delivery !== delivery || selection.postcode !== postcode || selection.onlinePickup !== onlinePickup ||
      selection.mollieTestCheckout !== mollieTestCheckout || selection.basketPreview !== basketPreview) {
    if (quantities.size && !window.confirm('Den aktuellen Warenkorb ersetzen?')) return;
    quantities.clear();
    selection = {restaurant, delivery, postcode, mollieTestCheckout, onlinePickup, basketPreview};
  }
  const previousDish = demo ? dish : [...quantities.keys()].find(entry => entry.id === dish.id);
  const previousQuantity = quantities.get(previousDish) ?? 0;
  const changedPrice = previousQuantity > 0 && previousDish.cents !== dish.cents;
  const changedDelivery = delivery && quantities.size > 0 &&
    (selection.restaurant.feeCents !== restaurant.feeCents || selection.restaurant.minimumCents !== restaurant.minimumCents);
  if (previousDish && previousDish !== dish) quantities.delete(previousDish);
  selection.restaurant = restaurant;
  quantities.set(dish, previousQuantity + amount);
  basketMessage.textContent = changedPrice || changedDelivery
    ? 'Preis oder Lieferkonditionen wurden aktualisiert. Bitte prüfe den neuen Gesamtbetrag.'
    : '';
  renderBasket();
  if (!restaurantKey || !window.matchMedia?.('(max-width: 700px)').matches) basket.scrollIntoView?.({block:'nearest'});
}
if (demo) {
  document.getElementById('searchLabel').textContent = '· Vorschau mit Bringness-Testbetrieb';
  status.textContent = 'Für die Vorschau kannst du 10551 eingeben.';
}

async function searchSaveTaste(postcode) {
  try {
    const response = await fetch('/api/v1/save-taste?' + new URLSearchParams({postcode,browse:'1'}));
    if (!response.ok) throw Error();
    const {offers} = await response.json();
    const shops = new Map();
    for (const offer of offers) {
      if (!shops.has(offer.restaurant_id)) shops.set(offer.restaurant_id, []);
      shops.get(offer.restaurant_id).push(offer);
    }
    const now = Date.now();
    const locale = document.documentElement.lang || 'de';
    const money = new Intl.NumberFormat(locale,{style:'currency',currency:'EUR'});
    for (const [id,items] of shops) {
      const first = items.reduce((soonest,item) => Date.parse(item.pickup_start) < Date.parse(soonest.pickup_start) ? item : soonest);
      const minutes = Math.max(0,Math.ceil((Date.parse(first.pickup_start)-now)/60000));
      const card = document.createElement('article');
      card.className = 'restaurant-card';
      Object.assign(card.dataset,{name:first.name,restaurantKey:id,minutes,maxMinutes:minutes});
      const link = document.createElement('a');
      link.className = 'restaurant-shop-link';
      link.href = '/bestellen/save-taste.html?' + new URLSearchParams({postcode,mode:'pickup',shop:id});
      const cover = document.createElement('div');
      cover.className = 'restaurant-cover';
      const image = document.createElement('img');
      image.className = 'restaurant-photo';
      image.src = '/bestellen/categories/save-taste-cutout.webp';
      image.alt = '';
      const title = document.createElement('h3');
      title.textContent = first.name;
      cover.append(image,title);
      const terms = document.createElement('p');
      terms.className = 'restaurant-terms';
      const time = new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'});
      terms.textContent = money.format(Math.min(...items.map(item=>item.price_cents))/100) +
        ' · ' + time.formatRange(new Date(first.pickup_start),new Date(first.pickup_end)) + (first.distanceKm == null ? ' · Standort '+first.postcode : ' · '+first.distanceKm+' km');
      link.append(cover,terms);
      card.append(link);
      results.append(card);
    }
    status.textContent = '';
    setUpRestaurantControls(false);
  } catch {
    status.textContent = 'Suche derzeit nicht verfügbar. Bitte erneut versuchen.';
    setUpRestaurantControls(false,true);
  }
}

async function verifyMainDeliveryAddress(restaurant,postcode) {
  const existing = savedDeliveryPoint(postcode);
  const point = existing ?? await primaryDeliveryPoint(postcode);
  if (!point?.label && !existing) return;
  const query = new URLSearchParams({postcode,mode:'delivery',category,restaurantId:restaurant.id,addressPreview:'1'});
  if (Number.isFinite(point.latitude) && Number.isFinite(point.longitude)) {
    query.set('latitude',point.latitude);
    query.set('longitude',point.longitude);
  } else {
    query.set('useMainAddress','1');
  }
  const response = await orderingRead('/api/v1/delivery-catalog?'+query);
  if (!response.ok) return;
  const {restaurants} = response.data;
  const verified = restaurants?.find(entry => entry.id === restaurant.id);
  if (verified?.delivery !== true || verified.requiresDeliveryAddress ||
      form.elements.mode.value !== 'delivery' || form.elements.postcode.value !== postcode) return;
  const currentPoint = savedDeliveryPoint(postcode);
  if (existing ? currentPoint?.latitude !== existing.latitude || currentPoint?.longitude !== existing.longitude :
      !customerSignedIn || customerGeneration !== point.generation || currentPoint) return;
  if (!existing) {
    const coordinates = verified.mainAddressPoint ?? point;
    if (!Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude)) return;
    sessionStorage.setItem('bringness-delivery-point',JSON.stringify({postcode,latitude:coordinates.latitude,
      longitude:coordinates.longitude,label:point.label,fromMainAddress:true}));
    document.getElementById('addressSearch').value = point.label;
  }
  return verified;
}

function savedDeliveryPoint(postcode) {
  try {
    const point = JSON.parse(sessionStorage.getItem('bringness-delivery-point'));
    if (point?.postcode === postcode && Number.isFinite(point.latitude) && Number.isFinite(point.longitude) &&
      (!point.fromMainAddress || (customerSignedIn && point.label && point.label===customerMainAddress))) {
      return {latitude:point.latitude,longitude:point.longitude};
    }
  } catch {}
}

async function primaryDeliveryPoint(postcode) {
  if(!/^\d{5}$/.test(postcode))return;
  const profile = await loadCustomerProfile();
  const generation = customerGeneration;
  const details = profile.details;
  if (details?.postcode !== postcode) return;
  const label = formatMainAddress(details);
  const normalize = value => String(value ?? '').toLocaleLowerCase('de')
    .replace(/straße|strasse|str\./g,'str').replace(/[^\p{L}\p{N}]/gu,'');
  const matchesAddress = (street,city) =>
    normalize(street) === normalize(details.street) && normalize(city) === normalize(details.city);
  const saved = (profile.addresses ?? []).find(address => {
    const [street, locality] = address.label.split(', ');
    return address.postcode === postcode && locality?.startsWith(postcode+' ') &&
      matchesAddress(street,locality.slice(6)) &&
      Number.isFinite(address.latitude) && Number.isFinite(address.longitude);
  });
  return {label,generation,latitude:saved?.latitude,longitude:saved?.longitude};
}

async function search() {
  const version=++searchVersion;
  let { mode, postcode } = Object.fromEntries(new FormData(form));
  let delivery = mode === 'delivery';
  results.replaceChildren();
  if (saveTaste) return searchSaveTaste(postcode);
  if(restaurantKey){
    orderingBlocked=true;basket.hidden=true;
    document.getElementById('storefrontMenu').replaceChildren();
    document.getElementById('storefrontCategories').hidden=true;
    document.getElementById('fashionProduct')?.remove();
    document.body.classList.remove('fashion-detail');
    document.getElementById('shopOpeningNotice').textContent='Öffnungszeiten werden geprüft …';
  }
  status.textContent = 'Restaurants werden gesucht …';
  const testShops = (category === 'essen' ? samples : []).filter(restaurant => delivery
    ? restaurant.delivery.includes(postcode)
    : restaurant.pickup && restaurant.postcode === postcode);
  const testAlias = testShops.find(shop => shop.name === restaurantKey);
  const isTestShopName = name => name === samples[0].name || name === 'Bringness Testbetrieb';
  async function loadCatalog(restaurantId, orderMode = mode, point = savedDeliveryPoint(postcode)) {
    const query = new URLSearchParams({postcode,mode:orderMode,category,browse:'1'});
    if (restaurantId) query.set('restaurantId',restaurantId);
    if (orderMode === 'delivery') query.set('addressPreview','1');
    if (point) {
      query.set('latitude',point.latitude);
      query.set('longitude',point.longitude);
    }
    const response = await orderingRead('/api/v1/delivery-catalog?' + query);
    const data = response.data;
    if (!response.ok || !Array.isArray(data.restaurants)) throw Error(data.error);
    return data.restaurants;
  }
  let matches;
  let showingDeliveryInstead = false;
  let showingPickupInstead = false;
  try {
    if (modeDemo && postcode === modeDemoShop.postcode && !delivery) {
      matches = [modeDemoShop];
    } else if (testAlias) {
      const named = (await loadCatalog()).filter(shop => isTestShopName(shop.name));
      matches = named.length === 1 ? await loadCatalog(named[0].id) : demo ? [testAlias] : [];
    } else {
      const shops = await loadCatalog(restaurantKey);
      matches = restaurantKey ? shops : [...shops, ...testShops.filter(() => demo && !shops.some(real => isTestShopName(real.name)))];
    }
    if(version!==searchVersion)return;
    if (!restaurantKey && delivery && !demo && !matches.some(shop => shop.delivery || shop.requiresDeliveryAddress)) {
      const pickupShops = matches.filter(shop => shop.pickup === true || isTestShopName(shop.name));
      if (pickupShops.length) {
        matches = pickupShops;
        mode = 'pickup';
        showingPickupInstead = true;
        delivery = false;
        form.elements.mode.value = mode;
      }
    } else if (!restaurantKey && !delivery && !matches.length && !demo) {
      const deliveryShops = await loadCatalog(null,'delivery');
      if(version!==searchVersion)return;
      matches = deliveryShops.filter(shop => shop.delivery === true || shop.requiresDeliveryAddress === true);
      if (matches.length) {
        mode = 'delivery';
        delivery = showingDeliveryInstead = true;
        form.elements.mode.value = mode;
      }
    }
    const selected = matches.find(shop => String(shop.id) === restaurantKey || (testAlias && isTestShopName(shop.name)));
    const wrongMode = selected && (delivery
      ? selected.delivery === false && !selected.requiresDeliveryAddress && (selected.pickup || isTestShopName(selected.name))
      : (selected.pickup || isTestShopName(selected.name)) === false && (selected.delivery || selected.requiresDeliveryAddress));
    const missingShop = !matches.length || matches[0] === testAlias || wrongMode;
    if (restaurantKey && missingShop && !modeDemo) {
      const alternate = delivery ? 'pickup' : 'delivery';
      const otherShops = await loadCatalog(testAlias ? orderingTestShopId : restaurantKey, alternate);
      if(version!==searchVersion)return;
      const available = otherShops.filter(shop => (shop[alternate] === true || (!delivery && shop.requiresDeliveryAddress === true))
        && (testAlias ? isTestShopName(shop.name) : String(shop.id) === restaurantKey));
      if (available.length === 1) {
        const target = orderingUrl({category, postcode, mode:alternate, restaurant:available[0].id});
        if (testAlias) {
          location.replace('/bestellen/?' + new URLSearchParams({category, postcode, mode:alternate, restaurant:available[0].id}));
          return;
        }
        history.replaceState(history.state,'',target);
        form.elements.mode.value = mode = alternate;
        delivery = mode === 'delivery';
        matches = available;
      }
    }
  } catch {
    if(version!==searchVersion)return;
    const retry=document.createElement('button');retry.type='button';retry.className='order-completion-back';retry.textContent='Erneut versuchen';retry.onclick=()=>void search();
    status.replaceChildren(document.createTextNode('Shop konnte nicht geladen werden. '),retry);
    if (restaurantKey) {document.getElementById('shopOpeningNotice').textContent='Öffnungszeiten derzeit nicht verfügbar.';basket.hidden=true;}
    else setUpRestaurantControls(delivery, true);
    return;
  }
  if(version!==searchVersion)return;
  if (restaurantKey) {
    let restaurant = matches.find(entry => String(entry.id ?? entry.name) === restaurantKey || (testAlias && isTestShopName(entry.name)));
    if (!demo && delivery && mode === 'delivery' && restaurant?.requiresDeliveryAddress && !restaurant.onlineCheckout && !savedDeliveryPoint(postcode)) {
      try { restaurant = await verifyMainDeliveryAddress(restaurant,postcode) ?? restaurant; }
      catch { /* The cart offers manual address selection if automatic verification fails. */ }
    }
    if(version!==searchVersion)return;
    await renderStorefront(restaurant, mode, postcode);
    return;
  }
  status.textContent = showingPickupInstead
    ? 'Für diese PLZ ist keine Lieferung verfügbar. Hier sind die Shops mit Abholung.'
    : showingDeliveryInstead
    ? 'Für diese PLZ ist keine Abholung verfügbar. Hier sind die Shops mit Lieferung.'
    : matches.some(shop => shop.requiresDeliveryAddress)
      ? 'Öffne einen Shop und wähle deine Lieferadresse, um das Liefergebiet zu prüfen.'
      : '';

  for (const restaurant of matches) {
    const card = document.createElement('article');
    card.className = 'restaurant-card';
    card.dataset.name = restaurant.name;
    card.id = 'restaurant-result-' + results.childElementCount;
    card.dataset.lowFee = String(Number.isFinite(restaurant.feeCents) && restaurant.feeCents < 100);
    card.dataset.restaurantKey = restaurant.id ?? restaurant.name;
    card.dataset.minutes = Number.parseInt(restaurant.minutes, 10);
    card.dataset.maxMinutes = String(String(restaurant.minutes).match(/\d+$/)?.[0] ?? 'Infinity');
    card.dataset.freeDelivery = String(restaurant.feeCents === 0);
    const title = document.createElement('h3');
    title.textContent = restaurant.name;
    const isTestShop = samples.includes(restaurant);
    if (isTestShopName(restaurant.name) || (location.hostname === 'sandbox-bestellen.bringness.de' && restaurant.name === 'Bringness Sandbox Restaurant')) {
      const photo = document.createElement('img');
      photo.src = '/bestellen/pizza.webp';
      photo.alt = '';
      photo.className = 'restaurant-photo';
      const cover = document.createElement('div');
      cover.className = 'restaurant-cover';
      cover.append(photo, title);
      card.append(cover);
    }
    if (!title.parentNode) card.append(title);
    if (restaurant.offer) {
      card.dataset.offer = 'true';
      card.dataset.offerCategory = (restaurant.offerCategory ?? '').trim();
      if (category !== 'essen') {
        const offer = document.createElement('p');
        offer.className = 'shop-offer';
        offer.textContent = restaurant.offer;
        card.append(offer);
      }
    }
    if (restaurant.openingStatus?.isOpen === false) {
      const badge = document.createElement('span');
      badge.className = 'restaurant-closed-badge';
      badge.textContent = category === 'mode' ? 'Laden geschlossen · Online rund um die Uhr bestellen' : 'Geschlossen';
      card.prepend(badge);
    }
    {
      const shopLink = document.createElement('a');
      shopLink.className = 'restaurant-shop-link';
      shopLink.href = orderingUrl({category, mode, postcode, restaurant: restaurant.id ?? restaurant.name, ...(isTestShop ? {demo:'1'} : {})});
      shopLink.setAttribute('aria-label', restaurant.name + ' · Shop öffnen');
      shopLink.append(...card.children);
      card.append(shopLink);
    }
    if (restaurant.deliveryAddressOutsideArea) {
      const locationNotice = document.createElement('p');
      locationNotice.textContent = 'Außerhalb des Liefergebiets';
      card.append(locationNotice);
    }
    results.append(card);
  }
  setUpRestaurantControls(delivery);
}

function setUpRailNavigation(track, prefix) {
  const arrows = document.getElementById(prefix + 'Arrows');
  const previous = document.getElementById(prefix + 'Previous');
  const next = document.getElementById(prefix + 'Next');
  function updateArrows() {
    const remaining = track.scrollWidth - track.clientWidth - track.scrollLeft;
    arrows.hidden = track.childElementCount === 0;
    const overflow = track.scrollWidth > track.clientWidth + 1;
    previous.disabled = !overflow || track.scrollLeft <= 1;
    next.disabled = !overflow || remaining <= 1;
  }
  previous.onclick = () => track.scrollBy({left:-track.clientWidth});
  next.onclick = () => track.scrollBy({left:track.clientWidth});
  track.onscroll = updateArrows;
  if (typeof ResizeObserver === 'function') new ResizeObserver(updateArrows).observe(track);
  return updateArrows;
}

function bindSearchButton(input, search) {
  const button = input.parentElement.querySelector('.search-icon-button');
  button.onclick = search;
  input.onkeydown = event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    search();
  };
}

function setUpRestaurantControls(delivery, searchFailed = false) {
  const controls = document.getElementById('restaurantControls');
  const query = document.getElementById('restaurantQuery');
  const sort = document.getElementById('restaurantSort');
  const free = document.getElementById('freeDelivery');
  const lowFee = document.getElementById('lowFee');
  const quick = document.getElementById('quickSwitch');
  const favoriteSwitch = document.getElementById('favoriteSwitch');
  const count = document.getElementById('restaurantCount');
  const cards = [...results.children];
  const all = document.getElementById('showAllRestaurants');
  const fast = document.getElementById('showFastRestaurants');
  const favoritesOnly = document.getElementById('showFavorites');
  let onlyFavorites = false;
  let onlyOffers = false;
  let activeOfferCategory = '';
  const categoryButtons = new Map();
  const shortcuts = document.querySelector('#restaurantDiscovery .discovery-shortcuts');
  shortcuts?.querySelectorAll('[data-offer-category-button]').forEach(button => button.remove());
  for (const card of cards) {
    const label = card.dataset.offerCategory;
    if (!shortcuts || !label) continue;
    const key = label.toLocaleLowerCase('de');
    card.dataset.offerCategory = key;
    if (categoryButtons.has(key)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.offerCategoryButton = '';
    button.textContent = label;
    button.onclick = () => {
      const next = activeOfferCategory === key ? '' : key;
      clearFilters();
      activeOfferCategory = next;
      update();
    };
    categoryButtons.set(key,button);
    shortcuts.append(button);
  }
  const offers = document.getElementById('showOffers');
  const affordable = document.getElementById('showAffordable');
  if (offers) offers.hidden = !cards.some(card => card.dataset.offer === 'true');
  if (affordable) affordable.hidden = !delivery || !cards.some(card => card.dataset.lowFee === 'true');
  document.getElementById('restaurantDiscovery').hidden = false;

  for (const card of cards) {
    const key = card.dataset.restaurantKey;
    const favorite = document.createElement('button');
    favorite.type = 'button';
    favorite.className = 'restaurant-favorite';
    favorite.setAttribute('aria-label', card.dataset.name + ' als Favorit speichern');
    const render = () => {
      favorite.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" fill="'+(customerFavorites.has(key) ? 'currentColor' : 'none')+'" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
      favorite.setAttribute('aria-pressed', String(customerFavorites.has(key)));
    };
    favorite.onclick = () => {
      void toggleCustomerFavorite(key,favorite);
    };
    render();
    favoriteViews.addEventListener('change',render);
    if (customerShopId.test(key)) card.append(favorite);
  }
  controls.hidden = false;
  document.getElementById('restaurantToolbar').hidden = false;
  document.getElementById('restaurantHighlights').hidden = false;
  count.hidden = false;
  document.getElementById('freeDeliveryField').hidden = !delivery;
  document.getElementById('lowFeeField').hidden = !delivery;
  if (saveTaste) controls.querySelectorAll('.detail-filter-group').forEach(group => { group.hidden = true; });

  const updateRestaurantArrows = setUpRailNavigation(results, 'restaurant');

  function update() {
    all.setAttribute('aria-pressed', String(!activeOfferCategory && !onlyOffers && !onlyFavorites && sort.value === 'default' && !free.checked && !lowFee.checked && !quick.checked && !query.value.trim()));
    fast.setAttribute('aria-pressed', String(sort.value === 'time'));
    favoritesOnly.setAttribute('aria-pressed', String(onlyFavorites));
    favoriteSwitch.checked = onlyFavorites;
    for (const [key,button] of categoryButtons) button.setAttribute('aria-pressed',String(activeOfferCategory===key));
    offers?.setAttribute('aria-pressed',String(onlyOffers));
    affordable?.setAttribute('aria-pressed',String(lowFee.checked));
    const ordered = [...cards];
    if (sort.value === 'time') ordered.sort((a, b) => Number(a.dataset.minutes) - Number(b.dataset.minutes));
    if (sort.value === 'name') ordered.sort((a, b) => a.dataset.name.localeCompare(b.dataset.name, 'de'));
    const normalize = value => value.toLocaleLowerCase('de').replace(/[\s-]+/g,'');
    const term = normalize(query.value);
    let shown = 0;
    for (const card of ordered) {
      card.hidden = !normalize(card.dataset.name + ' ' + (card.dataset.offerCategory || '')).includes(term) ||
        (delivery && free.checked && card.dataset.freeDelivery !== 'true') ||
        (delivery && lowFee.checked && card.dataset.lowFee !== 'true') ||
        (quick.checked && !(Number(card.dataset.maxMinutes) <= 30)) ||
        (onlyFavorites && !customerFavorites.has(card.dataset.restaurantKey)) ||
        (onlyOffers && card.dataset.offer !== 'true') ||
        (activeOfferCategory && card.dataset.offerCategory !== activeOfferCategory);
      if (!card.hidden) shown += 1;
      results.append(card);
    }
    updateRestaurantArrows();
    count.textContent = searchFailed ? '' : cards.length === 0
      ? (marketCategory ? 'Für diese Kategorie sind derzeit keine Angebote verfügbar.' : 'Für diese Postleitzahl und Bestellart wurden keine Restaurants gefunden.')
      : shown === 0 ? 'Keine Restaurants für diesen Filter.'
      : marketCategory ? (shown === 1 ? '1 Shop' : shown + ' Shops')
      : (shown === 1 ? '1 Restaurant' : shown + ' Restaurants');
  }
  query.oninput = update;
  bindSearchButton(query, update);
  sort.onchange = update;
  free.onchange = update;
  lowFee.onchange = update;
  quick.onchange = update;
  favoriteSwitch.onchange = () => {
    if (!customerSignedIn) { favoriteSwitch.checked = false; openCustomerLogin(); return; }
    onlyFavorites = favoriteSwitch.checked; update();
  };
  if (offers) offers.onclick = () => { const next = !onlyOffers; clearFilters(); onlyOffers = next; update(); };
  if (affordable) affordable.onclick = () => { const next = !lowFee.checked; clearFilters(); lowFee.checked = next; update(); };
  function clearFilters() {
    onlyOffers = false;
    activeOfferCategory = '';
    query.value = '';
    sort.value = 'default';
    free.checked = false;
    lowFee.checked = false;
    quick.checked = false;
    onlyFavorites = false;
    update();
  }
  function showHighlightedResults() {
    (results.querySelector('article:not([hidden])') ?? count).scrollIntoView?.({block:'nearest'});
  }
  document.getElementById('highlightAll').onclick = () => { clearFilters(); showHighlightedResults(); };
  document.getElementById('highlightFast').onclick = () => {
    quick.checked = true;
    sort.value = 'time';
    update();
    showHighlightedResults();
  };
  document.getElementById('highlightFavorites').onclick = () => {
    onlyFavorites = true;
    update();
    showHighlightedResults();
  };
  all.onclick = clearFilters;
  document.getElementById('clearRestaurantFilters').onclick = clearFilters;
  fast.onclick = () => { sort.value = sort.value === 'time' ? 'default' : 'time'; update(); };
  favoriteViews.addEventListener('change',update);
  favoritesOnly.onclick = () => { if (!customerSignedIn) return openCustomerLogin(); onlyFavorites = !onlyFavorites; update(); };
  update();
}

let initialPostcode = initialSearch.get('postcode') || '';
const initialMode = saveTaste ? 'pickup' : (initialSearch.get('mode') || 'delivery');
const hasSearch = true;
if (demo) {
  form.elements.demo.disabled = false;
  document.querySelector('.brand').href = '/bestellen/?demo=1';
}

const categoryLinks = Array.from(document.querySelectorAll('.shop-categories a[data-category]'));
const activeCategory = categoryLinks.find(link => link.dataset.category === category);
const marketCategory = activeCategory && category !== 'essen';
document.body.classList.toggle('landing-page', !hasSearch);
document.querySelector('.shop-categories').hidden = !hasSearch;
document.querySelector('section[aria-labelledby="results-heading"]').hidden = !hasSearch;
for (const link of categoryLinks) {
  const filters = {category: link.dataset.category};
  if (hasSearch) Object.assign(filters, {mode: link.dataset.category === 'save-taste' ? 'pickup' : initialMode, postcode: initialPostcode});
  link.href = orderingUrl(filters);
  if (link === activeCategory) link.setAttribute('aria-current', 'page');
}
if (marketCategory && hasSearch) {
  document.getElementById('discoveryImage').src = '/bestellen/categories/' + (saveTaste ? 'save-taste-cutout.webp' : category + '.png');
  document.getElementById('results-heading').firstChild.textContent = activeCategory.querySelector('strong').textContent;
}

if (hasSearch) {
  document.body.classList.add('search-page');
  document.title = (marketCategory ? activeCategory.querySelector('strong').textContent : 'Restaurants') + ' · Bringness';
  document.getElementById('landingHeading').hidden = true;
  document.getElementById('landingCopy').hidden = true;
  document.getElementById('searchHeading').hidden = false;
  const label = document.getElementById('searchLabel');
  const fulfillment = initialMode === 'pickup' ? 'Abholung' : 'Lieferung';
  label.textContent = '';
  label.hidden = true;
  const orderingMenu = document.getElementById('orderingMenu');
  const menuStatus = document.getElementById('orderingMenuStatus');
  orderingMenu.hidden = !customerSignedIn;
  document.getElementById('shopHeaderLogin').hidden = !demo || customerSignedIn;
  document.getElementById('orderingLanguage').hidden = false;
  orderingMenu.addEventListener('toggle', () => {
    if (!orderingMenu.open) menuStatus.textContent = '';
  });
  document.getElementById('menuFavorites').onclick = () => openCustomerSection('favorites');
  const categoryInput = document.createElement('input');
  categoryInput.type = 'hidden'; categoryInput.name = 'category'; categoryInput.value = category; form.append(categoryInput);
  form.elements.postcode.value = initialPostcode;
  form.elements.mode.value = initialMode;
  if (saveTaste) {
    form.querySelector('fieldset').hidden = true;
    const attribution = document.getElementById('saveTasteSource');
    orderingMenu.querySelector('.ordering-menu-panel').append(attribution);
    attribution.hidden = false;
  }
  document.getElementById('orderingLocation').hidden = false;
  document.getElementById('locationSummary').textContent = initialPostcode || 'Lieferort wählen (optional)';
  document.getElementById('locationEditor').append(form);
  document.getElementById('locationEditor').addEventListener('toggle', event => {
    if (event.currentTarget.open && customerSignedIn) void loadCustomerProfile().catch(() => {});
  });
  for (const [mode, id] of [['delivery','headerDelivery'], ['pickup','headerPickup']]) {
    const link = document.getElementById(id);
    const params = new URLSearchParams({category, mode, postcode:initialPostcode});
    if (restaurantKey) params.set('restaurant',restaurantKey);
    if (demo) params.set('demo','1');
    link.href = '/bestellen/?' + params;
    if (mode === initialMode) link.setAttribute('aria-current','page');
    if (saveTaste && mode === 'delivery') link.hidden = true;
  }
  if (restaurantKey) {
    const shopInput = document.createElement('input');
    shopInput.type = 'hidden';
    shopInput.name = 'restaurant';
    shopInput.value = restaurantKey;
    form.append(shopInput);
    document.getElementById('headerDelivery').hidden = true;
    document.getElementById('headerPickup').hidden = true;
    document.body.classList.add('storefront-page');
    document.getElementById('locationSummary').hidden = true;
    storefront.hidden = false;
    setupStorefrontUI();
  }
  if (marketCategory) {
    const allLabel = document.getElementById('showAllRestaurants');
    allLabel.textContent = 'Alle Shops';
    const query = document.getElementById('restaurantQuery');
    query.placeholder = 'Shopname';
    query.setAttribute('aria-label', 'Shop suchen');
    const queryLabel = query.labels[0];
    if (queryLabel) {
      for (const node of queryLabel.childNodes) if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) node.textContent = 'Shop suchen';
    }
  }
  if (!restaurantKey) {
    for (const id of ['restaurantDiscovery','restaurantControls','restaurantToolbar','restaurantHighlights']) {
      document.getElementById(id).hidden = false;
    }
  }
}

const scenes = [...document.querySelectorAll('.scene')];
const selectors = [...document.querySelectorAll('[data-slide]')];
const campaign = document.getElementById('campaign');
const autoplay = document.getElementById('autoplay');
let activeSlide = 0;
let timer;
function showSlide(index) {
  activeSlide = index;
  scenes.forEach((scene, i) => scene.classList.toggle('active', i === index));
  selectors.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  campaign.hidden = index !== 1;
}
function play(enabled) {
  clearInterval(timer);
  timer = enabled ? setInterval(() => {
    if (!document.hidden) showSlide((activeSlide + 1) % scenes.length);
  }, 6500) : null;
  autoplay.textContent = enabled ? 'Pause' : 'Abspielen';
}
selectors.forEach((button, index) => button.addEventListener('click', () => {
  play(false);
  showSlide(index);
}));
autoplay.addEventListener('click', () => play(!timer));
if (!hasSearch) play(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);



// The landing page keeps its own hero; popovers and customer tools belong to results.
if (hasSearch) {
  const popovers = [document.getElementById('locationEditor'),document.getElementById('orderingMenu')];
  function closePopovers() { popovers.forEach(p => p.open = false); }
  popovers.forEach(current => {
    current.querySelector('summary').addEventListener('click', () => {
      if (!current.open) popovers.forEach(p => {if (p !== current) p.open = false;});
    });
  });
  document.addEventListener('click',event => {if (!popovers.some(p=>p.contains(event.target))) closePopovers();});
  document.addEventListener('keydown',event => {if (event.key === 'Escape') {closePopovers(); document.getElementById('customerTools').hidden = true;}});
  const tools = document.getElementById('customerTools');
  const title = document.getElementById('customerToolsTitle');
  const copy = document.getElementById('customerToolsCopy');
  const messages = {
    rewards:['Prämien','Aktuell sind in dieser Testumgebung keine Prämienprogramme von Shops freigeschaltet.'],
    stamps:['Stempelkarten','Aktuell sind keine Stempelkarten von Shops freigeschaltet. Es werden noch keine Stempel gesammelt.'],
    help:['So funktioniert Bringness','Wähle zuerst deinen Bestellort und Lieferung oder Abholung. Suche anschließend in der passenden Kategorie. Deine gespeicherten Favoriten findest du im Menü. Warenkorb und Bestellstatus erscheinen, sobald sie in dieser Sitzung verfügbar sind.']
  };
  document.querySelectorAll('[data-customer-tool]').forEach(button=>button.onclick=()=>{
    if (button.dataset.customerTool === 'stamps' || button.dataset.customerTool === 'rewards') {
      void openCustomerSection(button.dataset.customerTool);
      return;
    }
    const message=messages[button.dataset.customerTool]; title.textContent=message[0]; copy.textContent=message[1];
    closePopovers(); tools.hidden=false; document.getElementById('customerToolsClose').focus();
  });
  document.getElementById('customerToolsClose').onclick=()=>{tools.hidden=true;document.querySelector('#orderingMenu summary').focus();};
  const themeButton=document.getElementById('menuAppearance');
  function applyAppearance(mode){document.body.classList.toggle('results-soft',mode==='soft');themeButton.setAttribute('aria-pressed',String(mode==='soft'));}
  try {applyAppearance(localStorage.getItem('bringness-results-appearance'));} catch {}
  themeButton.onclick=()=>{const mode=document.body.classList.contains('results-soft')?'light':'soft';applyAppearance(mode);try{localStorage.setItem('bringness-results-appearance',mode);}catch{}closePopovers();};
}



// Keep the background still while editing the address.
if (!hasSearch) {
  let resumeAfterAddress = false;
  form.addEventListener('focusin', () => { if (timer) { resumeAfterAddress = true; play(false); } });
  form.addEventListener('focusout', event => {
    if (!form.contains(event.relatedTarget) && resumeAfterAddress) { resumeAfterAddress = false; play(true); }
  });
}


function updateStorefrontModes(restaurant, mode, postcode) {
  for (const [value,id] of [['delivery','headerDelivery'],['pickup','headerPickup']]) {
    const available = restaurant && (restaurant[value] === true ||
      (value === 'delivery' && samples.includes(restaurant) && restaurant.delivery.includes(postcode)) ||
      (value === 'delivery' && restaurant.requiresDeliveryAddress === true));
    const links = [document.getElementById(id),document.querySelector('.shop-fulfillment a[data-mode="' + value + '"]')];
    for (const link of links) {
      link.hidden = !available;
      link.href = orderingUrl({category, mode:value, postcode:value==='delivery' && mode==='pickup' && customerMainAddress ? customerCheckoutDetails.postcode : postcode, restaurant:restaurant?.id ?? restaurantKey});
      if (value === mode) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
      link.classList.toggle('active',value === mode);
    }
  }
}

function formatMainAddress(details) {
  return details ? details.street + ', ' + details.postcode + ' ' + details.city : undefined;
}

function openDeliveryAddress(prefill) {
  if (restaurantKey && !customerSignedIn) return;
  document.getElementById('orderingMenu').open = false;
  if (restaurantKey) document.body.classList.add('shop-location-open');
  const editor = document.getElementById('locationEditor');
  if (form.parentElement !== editor) {
    editor.append(form);
    form.querySelector('fieldset').hidden = false;
    renderBasket();
  }
  editor.open = true;
  const address = editor.querySelector('#addressSearch');
  address.focus();
  const saved = prefill ?? (restaurantKey && /^\d{0,5}$/.test(address.value.trim()) ? customerMainAddress : undefined);
  if (saved && form.elements.mode.value === 'delivery') {
    address.value = saved;
    address.dispatchEvent(new Event('input',{bubbles:true}));
  }
  address.select();
  document.getElementById('addressMessage').textContent =
    'Gib Straße, Hausnummer und PLZ ein. Wähle die Adresse aus den Vorschlägen.';
}

function setupStorefrontUI() {
  if (unifiedStorefront || category === 'mode') document.body.classList.add('unified-storefront');
  if (category === 'mode') document.body.classList.add('fashion-storefront');
  const layout = document.createElement('div'); layout.className='shop-layout';
  const content = document.createElement('div'); content.className='shop-content';
  const parent=storefront.parentElement;
  parent.insertBefore(layout,storefront); layout.append(content,basket); content.append(storefront);
  const header=document.createElement('div'); header.className='shop-heading';
  const name=document.getElementById('storefrontName');name.before(header);header.append(name,document.getElementById('storefrontFavorite'));
  const notice=document.createElement('p');notice.id='shopOpeningNotice';notice.setAttribute('role','status');notice.textContent='Öffnungszeiten werden geprüft …';
  document.getElementById('locationEditor').addEventListener('toggle', event => {
    if (!event.currentTarget.open) document.body.classList.remove('shop-location-open');
  });
  document.getElementById('storefrontTerms').after(notice);
  if (unifiedStorefront || category === 'mode') {
    const branding = document.querySelector('.shop-branding');
    const caption = document.createElement('div'); caption.className='unified-shop-caption';
    const hero = document.createElement('div'); hero.className='shop-hero';
    branding.before(hero); hero.append(branding,caption);
    caption.append(header, document.getElementById('storefrontTerms'), notice);
  }
  const shopSearch = document.createElement('div');
  shopSearch.className = 'shop-search';
  const searchLabel = document.createElement('label');
  searchLabel.htmlFor = 'shopProductQuery';
  searchLabel.textContent = 'Im Shop suchen';
  const input = document.createElement('input');
  input.id = 'shopProductQuery';
  input.type = 'search';
  input.placeholder = unifiedStorefront || category === 'mode' ? 'Im Sortiment suchen …' : 'Gericht oder Artikel suchen';
  const searchButton = document.createElement('button');
  searchButton.type = 'button';
  searchButton.className = 'search-icon-button';
  searchButton.setAttribute('aria-label', 'Suche starten');
  const searchRow = document.createElement('div');
  searchRow.className = 'search-with-button';
  searchRow.append(input, searchButton);
  shopSearch.append(searchLabel, searchRow);
  document.getElementById('storefrontCategories').before(shopSearch);
  const toolbar=document.createElement('div');toolbar.className='shop-menu-tools';
  const counter=document.createElement('span');counter.id='shopSearchCount';counter.setAttribute('role','status');counter.setAttribute('aria-live','polite');
  const sorting=document.createElement('label');sorting.id='shopSortLabel';sorting.textContent='Sortieren';
  const sorter=document.createElement('select');sorter.id='shopProductSort';
  for(const [value,label] of [['original','Shop-Reihenfolge'],['priceUp','Preis aufsteigend'],['priceDown','Preis absteigend']]){const option=document.createElement('option');option.value=value;option.textContent=label;sorter.append(option)}
  sorting.append(sorter);
  const controls = document.createElement('div');
  controls.className = 'shop-view-controls';
  const views = document.createElement('div');
  views.className = 'shop-view-switch';
  views.setAttribute('role','group');
  views.setAttribute('aria-label','Ansicht');
  const initialView = unifiedStorefront || category === 'mode' ? 'grid' : 'list';
  document.getElementById('storefrontMenu').dataset.layout = initialView;
  for (const [view,label] of [['list','Liste'],['grid','Kacheln']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-pressed',String(view === initialView));
    button.onclick = () => {
      document.getElementById('storefrontMenu').dataset.layout = view;
      for (const control of views.children) control.setAttribute('aria-pressed',String(control === button));
    };
    views.append(button);
  }
  controls.append(sorting,views);
  toolbar.append(counter,controls);
  if (unifiedStorefront || category === 'mode') {
    const menuHeading=document.getElementById('storefrontMenuHeading');
    const assortmentTop=document.createElement('div');assortmentTop.className='shop-assortment-top';
    menuHeading.before(assortmentTop);assortmentTop.append(menuHeading,shopSearch);
    if (category === 'mode') {
      const orders = document.createElement('button');orders.type='button';orders.id='fashionOrders';
      orders.textContent='Bestellungen & Status';orders.onclick=openOrderHistory;assortmentTop.after(orders);
    }
    const categoryNav=document.getElementById('storefrontCategories');
    const filters=document.createElement('div');filters.className='shop-filter-row';
    categoryNav.before(filters);filters.append(categoryNav,toolbar);
  } else searchLabel.after(toolbar);
  const noMatches=document.createElement('p');noMatches.id='shopSearchEmpty';noMatches.hidden=true;noMatches.textContent='Keine passenden Artikel gefunden.';const reset=document.createElement('button');reset.type='button';reset.id='shopClearSearch';reset.textContent='Suche zurücksetzen';noMatches.append(document.createTextNode(' '),reset);document.getElementById('storefrontMenu').after(noMatches);
  const empty=document.createElement('div');empty.id='shopBasketEmpty';empty.innerHTML='<svg aria-hidden="true" width="42" height="42" viewBox="0 0 32 36"><path d="M5 12h22l3 19c0 3-2 4-4 4H6c-3 0-4-2-4-4Z" fill="currentColor"/><path d="M11 15V8a5 5 0 0 1 10 0v7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 13v3m10-3v3" stroke="white" stroke-width="2"/></svg><h3>Dein Warenkorb ist noch leer.</h3><p>Lege Artikel aus unserem Sortiment in den Warenkorb.</p>';
  const mode=document.createElement('div');mode.className='shop-basket-mode';
  const segment=document.createElement('nav');segment.className='shop-fulfillment';segment.setAttribute('aria-label','Bestellart im Warenkorb');
  for (const [value,label,icon] of [['delivery','Lieferung','<path d="M3 16h3m2 0h9l-2-7H9l-3 7m12-7h3l2 7h-6M8 9l2-4h4M7 19a2 2 0 1 0 0 .1m13-.1a2 2 0 1 0 0 .1"/>'],['pickup','Abholen','<path d="M5 9h14l2 12H3ZM9 10V6a3 3 0 0 1 6 0v4"/>']]) {
    const link=document.createElement('a');link.dataset.mode=value;link.href=orderingUrl({category,mode:value,postcode:initialPostcode,restaurant:restaurantKey});
    link.hidden = true;
    link.innerHTML='<svg aria-hidden="true" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.7">'+icon+'</svg><span>'+label+'</span>';
    segment.append(link);
  }
  const postcode=document.createElement('small');postcode.innerHTML='Liefer-/Abhol-PLZ <input id="shopBasketPostcode" inputmode="numeric" maxlength="5" aria-label="Liefer-/Abhol-PLZ">';
  const savedAddress=document.createElement('div');savedAddress.id='shopBasketAddress';savedAddress.hidden=true;
  const addressText=document.createElement('span');addressText.id='shopBasketAddressText';
  const change=document.createElement('button');change.type='button';change.textContent='Ändern';change.onclick=()=>openDeliveryAddress();
  savedAddress.append(addressText,change);
  mode.append(segment,postcode,savedAddress);
  document.getElementById('basketHeading').after(mode,empty);
  const summary=document.createElement('p');summary.id='shopBasketSummary';summary.hidden=true;document.getElementById('basketTotal').before(summary);
  const progress=document.createElement('progress');progress.id='shopBasketProgress';progress.hidden=true;document.getElementById('basketMinimum').before(progress);
  mobileBasketButton = document.createElement('button');
  mobileBasketButton.id = 'shopMobileBasket';
  mobileBasketButton.type = 'button';
  mobileBasketButton.hidden = true;
  mobileBasketButton.setAttribute('aria-controls',basket.id);
  mobileBasketButton.onclick = () => {
    basket.tabIndex = -1;
    basket.focus({preventScroll:true});
    basket.scrollIntoView?.({block:'start'});
  };
  layout.append(mobileBasketButton);
  basket.hidden=true;finish.hidden=true;document.getElementById('basketHeading').textContent='Warenkorb';
  const disclaimer=document.createElement('p');disclaimer.className='shop-checkout-note';disclaimer.textContent='Verfügbare Bestell- und Zahlungsarten werden vom Shop bereitgestellt.';
  const basketContent = document.createElement('div');
  basketContent.className = 'shop-basket-content';
  const basketCheckout = document.createElement('div');
  basketCheckout.className = 'shop-basket-checkout';
  const availability=document.createElement('p');availability.id='basketAvailability';availability.className='shop-opening';availability.hidden=true;availability.setAttribute('role','status');
  basketContent.append(mode,availability,empty,document.getElementById('basketRestaurant'),basketItems,summary,addressFields,disclaimer);
  basketCheckout.append(basketTotal,progress,document.getElementById('basketMinimum'),finish,
    document.getElementById('basketPreviewNotice'),basketMessage);
  basket.append(basketContent,basketCheckout);
}

function shopFact(icon, label) {
  const item = document.createElement('span'); item.className='shop-fact';
  const graphic = document.createElement('span'); graphic.className='shop-fact-icon';
  graphic.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+shopFactPaths[icon]+'</svg>';
  const text = document.createElement('span'); text.textContent=label; item.append(graphic,text); return item;
}
function renderShopFacts(restaurant, delivery, postcode) {
  const facts=document.getElementById('storefrontTerms');
  facts.replaceChildren(shopFact(delivery?'truck':'pickup', (delivery?'Lieferung':'Abholung')+' ca. '+restaurant.minutes+' Min.'));
  if (/^\d{5}$/.test(postcode)) facts.append(shopFact('pin',(delivery?'Liefer-PLZ ':'Abhol-PLZ ')+postcode));
  if (delivery) facts.append(shopFact('truck','Liefergebühr '+money.format(restaurant.feeCents/100)),shopFact('basket','Mindestbestellwert '+money.format(restaurant.minimumCents/100)));
}
function updateStorefrontAvailability(restaurant) {
  const {openingStatus:opening,openingHoursToday:todayHours}=restaurant;
  const notice=document.getElementById('shopOpeningNotice');
  const storeClosed = opening?.isOpen === false;
  const afterHoursTest = !demo && foodShop && restaurant.id === orderingTestShopId &&
    restaurant.afterHoursTestCheckout === true && restaurant.onlineCheckout === true && restaurant.onlinePaymentMode === 'test';
  orderingBlocked = storeClosed && category !== 'mode' && !afterHoursTest;
  const availability=document.getElementById('basketAvailability');
  if(availability){
    availability.hidden=!storeClosed || category==='mode';
    availability.classList.toggle('closed',orderingBlocked);
    availability.textContent=orderingBlocked?'Der Shop ist geschlossen. Dein Warenkorb bleibt erhalten. Bestellen ist erst wieder zur Öffnungszeit möglich.':
      afterHoursTest?'Testbetrieb: Mollie-Testbestellung auch außerhalb der Öffnungszeiten möglich. Keine echte Abbuchung.':'';
  }
  notice.className=orderingBlocked?'shop-opening closed':'shop-opening';
  if (storeClosed) {
    notice.textContent='Dieser Shop ist derzeit geschlossen.';
  } else {
    notice.textContent=opening?.isOpen===true ? 'Der Shop ist geöffnet.' : 'Öffnungszeiten sind noch nicht hinterlegt. Bitte die Verfügbarkeit beim Shop prüfen.';
  }
  if (unifiedStorefront || category === 'mode') {
    const label = typeof todayHours === 'string'
      ? (todayHours ? 'Heute '+todayHours.replace('-', ' – ')+' Uhr · '+(storeClosed?'Geschlossen':'Geöffnet') : 'Heute keine regulären Öffnungszeiten'+(opening?.isOpen?' · Geöffnet':' · Geschlossen'))
      : (opening?.isOpen === true ? 'Geöffnet' : storeClosed ? 'Geschlossen' : 'Öffnungszeiten noch nicht hinterlegt');
    const text = category === 'mode'
      ? (opening ? 'Laden · '+label+' · ' : '')+'Online rund um die Uhr bestellen'
      : label+(storeClosed&&afterHoursTest?' · Testbestellungen möglich':'');
    notice.replaceChildren(shopFact('clock',text));
  }
}
function shopBasketKey(postcode = initialPostcode) {
  return 'bringness-shop-basket:'+restaurantKey+':'+form.elements.mode.value+':'+postcode;
}
form.addEventListener('bringness:address-selected',event => moveBasketToPostcode(event.detail.postcode));
function moveBasketToPostcode(postcode) {
  if (!restaurantKey || !quantities.size || postcode === initialPostcode || sending || pendingOrder) return;
  try {
    const draft = sessionStorage.getItem(shopBasketKey());
    if (draft) sessionStorage.setItem(shopBasketKey(postcode),draft);
  } catch {}
}
function saveShopBasket(){
  if (!restaurantKey || pendingOrder || sending) return;
  try {sessionStorage.setItem(shopBasketKey(),JSON.stringify([...quantities].map(([dish,qty])=>({id:String(dish.id??dish.name),qty}))));}catch{}
}
function restoreShopBasket(restaurant,delivery,postcode,menu,checkout){
  if(shopBasketRestored || pendingOrder || quantities.size) return; shopBasketRestored=true;
  try {
    const saved=JSON.parse(sessionStorage.getItem(shopBasketKey()) ?? (adoptedProfilePostcode ? sessionStorage.getItem(shopBasketKey('')) : null) ?? '[]');if(!Array.isArray(saved))return;
    for(const row of saved.slice(0,250)){
      const dish=menu.find(d=>String(d.id??d.name)===row.id);
      if(dish && Number.isInteger(row.qty) && row.qty>0 && row.qty<=99) quantities.set(dish,row.qty);
    }
    if(adoptedProfilePostcode)sessionStorage.removeItem(shopBasketKey(''));
    if(quantities.size) {selection={restaurant,delivery,postcode,mollieTestCheckout:checkout.mollieTestCheckout,onlinePickup:checkout.onlinePickup,basketPreview:Boolean(checkout.basketPreview)};basketMessage.textContent='Warenkorb mit aktuellen Preisen wiederhergestellt. Bitte prüfe die Auswahl.';}
  }catch{}
}



function shopLanguage(){return document.getElementById('languageSelect')?.value||'de'}
function shopText(key){
  const labels={de:{articles:'Artikel',original:'Shop-Reihenfolge',priceUp:'Preis aufsteigend',priceDown:'Preis absteigend',sort:'Sortieren',clear:'Suche zurücksetzen',info:'Artikelinformation',description:'Beschreibung',ingredients:'Zutaten',allergens:'Allergene',additives:'Zusatzstoffe',note:'Allergenhinweis des Shops',missing:'Keine Angaben hinterlegt.',originalText:'Originalangabe · Übersetzung nicht hinterlegt.',originalLabels:'Allergen- und Zusatzstoffbezeichnungen sind Originalangaben des Shops.',warning:'Fehlende Angaben bedeuten nicht allergenfrei. Bei Fragen bitte den Shop kontaktieren.',close:'Schließen'},
  en:{articles:'items',original:'Shop order',priceUp:'Price: low to high',priceDown:'Price: high to low',sort:'Sort by',clear:'Clear search',info:'Item information',description:'Description',ingredients:'Ingredients',allergens:'Allergens',additives:'Additives',note:'Allergen note from the shop',missing:'No information provided.',originalText:'Original text · Translation not provided.',originalLabels:'Allergen and additive names are original information from the shop.',warning:'Missing information does not mean allergen-free. Please contact the shop with any questions.',close:'Close'},
  tr:{articles:'ürün',original:'Mağaza sırası',priceUp:'Fiyat: düşükten yükseğe',priceDown:'Fiyat: yüksekten düşüğe',sort:'Sırala',clear:'Aramayı temizle',info:'Ürün bilgisi',description:'Açıklama',ingredients:'İçindekiler',allergens:'Alerjenler',additives:'Katkı maddeleri',note:'Mağazanın alerjen açıklaması',missing:'Bilgi girilmemiş.',originalText:'Orijinal metin · Çeviri girilmemiş.',originalLabels:'Alerjen ve katkı maddesi adları mağazanın orijinal bilgileridir.',warning:'Eksik bilgi, alerjensiz olduğu anlamına gelmez. Sorularınız için mağazaya başvurun.',close:'Kapat'}};
  return (labels[shopLanguage()]||labels.de)[key]||key;
}
function shopProductField(dish,field){
  const lang=shopLanguage();const list=Array.isArray(dish.translations)?dish.translations:[];
  const translated=list.find(t=>t.languageCode===lang)?.[field];
  if(typeof translated==='string'&&translated.trim())return {value:translated.trim(),fallback:false};
  const original=list.find(t=>t.languageCode==='de')?.[field]||(field==='description'?dish.description:'');
  return {value:typeof original==='string'?original:'',fallback:lang!=='de'&&Boolean(original)};
}
function showShopProductInfo(dish,trigger){
  document.querySelector('.shop-product-dialog')?.remove();
  const dialog=document.createElement('dialog');dialog.className='shop-product-dialog';dialog.setAttribute('aria-labelledby','shopProductDialogTitle');
  const heading=document.createElement('h2');heading.id='shopProductDialogTitle';heading.textContent=dish.name;dialog.append(heading);
  const price=document.createElement('p');price.className='shop-info-price';price.textContent=money.format(dish.cents/100);dialog.append(price);
  function section(label,value,fallback=false){const h=document.createElement('h3');h.textContent=shopText(label);const p=document.createElement('p');p.textContent=value||shopText('missing');dialog.append(h,p);if(fallback){const small=document.createElement('small');small.textContent=shopText('originalText');dialog.append(small)}}
  for(const key of ['description','ingredients']){const field=shopProductField(dish,key);section(key,field.value,field.fallback)}
  for(const key of ['allergens','additives']){const list=Array.isArray(dish[key])?dish[key]:[];section(key,list.map(x=>typeof x==='string'?x:x.name||x.code).filter(x=>typeof x==='string').join(', '))}
  const allergyNote=shopProductField(dish,'allergens');if(allergyNote.value)section('note',allergyNote.value,allergyNote.fallback);
  if(shopLanguage()!=='de'){const original=document.createElement('small');original.textContent=shopText('originalLabels');dialog.append(original)}
  const warning=document.createElement('p');warning.className='shop-info-warning';warning.textContent=shopText('warning');dialog.append(warning);
  const close=document.createElement('button');close.type='button';close.textContent=shopText('close');close.onclick=()=>dialog.close();dialog.append(close);
  dialog.addEventListener('close',()=>{dialog.remove();trigger.focus()},{once:true});document.body.append(dialog);dialog.showModal();
}


async function restoreCustomerAccess() {
  if (!demo) {
    try { await loadCustomerProfile(); }
    catch {
      if (!customerSignedIn) document.getElementById('shopHeaderLogin').hidden = false;
    }
  }
  if (initialSearch.get('login') === '1' && !customerSignedIn) openCustomerLogin();
}
const customerAccess=restoreCustomerAccess();
// On a direct link without a postcode, allow the signed-in profile to supply
// the default before loading the shop; a bounded read still permits guests.
if(!demo && initialMode==='delivery' && !initialPostcode){status.textContent='Gespeicherte Lieferadresse wird geladen …';void customerAccess.then(()=>search());}
else void search();
