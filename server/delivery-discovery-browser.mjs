import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const pw=await import(process.env.CENTER_TEST_PLAYWRIGHT||'playwright');
const engine=pw[process.env.CENTER_TEST_BROWSER||'chromium'];
const root=new URL('../apps/web/public/',import.meta.url),origin='https://delivery-discovery.test';
const browser=await engine.launch({headless:true,...(process.env.DISCOVERY_BROWSER_EXECUTABLE ? {executablePath:process.env.DISCOVERY_BROWSER_EXECUTABLE} : {})});
try {
 for(const width of [390,1440]) {
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],catalogueRequests=[],writes=[];
  let checkoutTest=false,checkoutBody;
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(checkoutTest&&url.href==='https://checkout.mollie.com/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><h1>Simulierter Mollie-Testcheckout</h1>'});
   if(url.origin!==origin)return route.abort();
   if(url.pathname.startsWith('/api/')) {
    if(request.method()!=='GET')writes.push(url.pathname);
    if(checkoutTest&&url.pathname==='/api/v1/delivery-portal/customer/profile')return route.fulfill({json:{favorites:[],addresses:[],details:{firstName:'Test',lastName:'Kunde',street:'Teststraße 1',postcode:'10551',city:'Berlin'}}});
    if(checkoutTest&&url.pathname==='/api/v1/delivery-portal/customer/session')return route.fulfill({json:{signedIn:true}});
    if(checkoutTest&&url.pathname==='/api/v1/delivery-portal/checkout'){
     checkoutBody=request.postDataJSON();return route.fulfill({json:{intentId:'55555555-5555-4555-8555-555555555555',status:'open',paymentMode:'test',checkoutUrl:'https://checkout.mollie.com/fixture'}});
    }
    if(url.pathname==='/api/v1/delivery-catalog')catalogueRequests.push(url.searchParams);
    const fashion=url.pathname==='/api/v1/delivery-catalog'&&url.searchParams.get('category')==='mode';
    return route.fulfill({json:fashion?{restaurants:[{id:'11111111-1111-4111-8111-111111111111',name:'Mode-Testshop',pickup:true,delivery:!checkoutTest,requiresDeliveryAddress:checkoutTest,minutes:'30',feeCents:0,minimumCents:0,onlineCheckout:true,onlinePaymentMode:'test',openingStatus:{isOpen:true},imprint:{coreComplete:true,details:{businessName:'Mode Testfirma <b>nur Text</b>',operatorName:'Test Inhaber',legalForm:'Einzelunternehmen',street:'Musterweg 1',postalCode:'10115',city:'Berlin',country:'Deutschland',phone:'030 1234567',email:'mode@example.test',vatId:'DE123456789'}},menu:[{id:'22222222-2222-4222-8222-222222222222',name:'Testpullover',category:'Pullover',cents:2999,image:'/bestellen/categories/alpakasocken.webp'},{id:'33333333-3333-4333-8333-333333333333',name:'Zweiter Pullover',category:'Pullover',cents:1999}]},{id:'44444444-4444-4444-8444-444444444444',name:'Bringness-Testbetrieb',pickup:true,minutes:'30',feeCents:0,minimumCents:0,openingStatus:{isOpen:true},menu:[]}]}:url.pathname==='/api/v1/delivery-legal'?{state:'approved',details:{legalName:'Synthetic Handel',city:'München',email:'synthetic@example.test'}}:{restaurants:[]}});
   }
   let file=url.pathname.slice(1);if(file.endsWith('/'))file+='index.html';
   try{return route.fulfill({body:await readFile(new URL(file,root)),contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream'});}catch{return route.abort();}
  });
  await page.goto(origin+'/bestellen/');
  await page.locator('#dismissCookieNotice').click();
  await page.locator('#orderingCookieNotice').waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('section[aria-labelledby="results-heading"]')?.hidden===false);
  assert(await page.locator('.shop-categories').isVisible());
  assert.equal(await page.locator('#customerLogin').evaluate(e=>e.open),false);
  assert(catalogueRequests.some(params=>params.get('browse')==='1'&&!params.get('postcode')));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  // All seven category links share a single, horizontally scrollable row on phones.
  // Resize the same page to verify the desktop layout returns without a reload.
  for(const mobileWidth of [320,390,600,700]) {
   await page.setViewportSize({width:mobileWidth,height:900});
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('.shop-categories')).display==='flex' &&
     document.querySelector('#restaurantHighlights').compareDocumentPosition(document.querySelector('#restaurantToolbar')) & Node.DOCUMENT_POSITION_FOLLOWING);
   const rail=await page.locator('.shop-categories').evaluate(nav=>{
    const links=[...nav.querySelectorAll('a')], rects=links.map(link=>link.getBoundingClientRect());
    nav.scrollLeft=0;
    return {overflow:nav.scrollWidth-nav.clientWidth,topSpread:Math.max(...rects.map(r=>r.top))-Math.min(...rects.map(r=>r.top)),names:links.map(link=>link.textContent.trim()),overflowsPage:document.documentElement.scrollWidth>innerWidth+2};
   });
   assert.equal(rail.names.length,7);
   assert.deepEqual(rail.names.slice(0,3),['Essen','Save & Taste','Lebensmittel']);
   assert(rail.topSpread<2,'All categories are on the same row at '+mobileWidth+'px');
   if(rail.overflowsPage)console.error('Overflow at '+mobileWidth+'px',await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,boxes:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+2&&!e.closest('.shop-categories,#restaurants');}).slice(0,20).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className),right:Math.round(e.getBoundingClientRect().right)}))})));
   assert(!rail.overflowsPage,'The category rail does not widen the page at '+mobileWidth+'px');
   assert(await page.locator('#restaurantControls .detail-filter-group legend').evaluateAll(nodes=>nodes.filter(e=>e.getBoundingClientRect().width).every(e=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return r.left>=p.left-2&&r.right<=p.right+2;})),'Filter legends stay inside their fieldsets at '+mobileWidth+'px');
   if(mobileWidth<=600) assert(rail.overflow>0,'Category rail is scrollable at '+mobileWidth+'px');
   if(rail.overflow>2) {
    await page.locator('.shop-categories [data-category=mode]').evaluate(el=>el.scrollIntoView({block:'nearest',inline:'end'}));
    await page.waitForFunction(()=>{const n=document.querySelector('.shop-categories'),r=n.getBoundingClientRect(),last=n.lastElementChild.getBoundingClientRect();return last.right<=r.right+2&&n.scrollLeft>0});
    await page.locator('.shop-categories [data-category=essen]').evaluate(el=>el.scrollIntoView({block:'nearest',inline:'start'}));
    await page.waitForFunction(()=>{const n=document.querySelector('.shop-categories');return n.scrollLeft<=2});
   }
   const layout=await page.evaluate(()=>{
    const rect=id=>document.getElementById(id).getBoundingClientRect();
    return {nav:document.querySelector('.shop-categories').getBoundingClientRect().bottom,hero:rect('restaurantHighlights').top,shops:rect('restaurants').top,toolbar:rect('restaurantToolbar').top,controls:rect('restaurantControls').top};
   });
   assert(layout.hero>=layout.nav&&layout.hero-layout.nav<40,'Main image follows the categories');
   assert(layout.shops>layout.hero&&layout.toolbar>=layout.shops&&layout.controls>=layout.toolbar,'Shop results precede search and filters on mobile');
  }
  await page.setViewportSize({width:1440,height:900});
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.shop-categories')).display==='grid' &&
    document.querySelector('#restaurantToolbar').compareDocumentPosition(document.querySelector('#restaurantHighlights')) & Node.DOCUMENT_POSITION_FOLLOWING);
  const desktop=await page.evaluate(()=>{
   const rect=id=>document.getElementById(id).getBoundingClientRect();
   return {controls:rect('restaurantControls').left,hero:rect('restaurantHighlights').left,toolbar:rect('restaurantToolbar').top,heroTop:rect('restaurantHighlights').top,names:[...document.querySelectorAll('.shop-categories a')].map(link=>link.textContent.trim())};
  });
  assert(desktop.controls<desktop.hero&&desktop.toolbar<desktop.heroTop,'Desktop sidebar and search remain in their original positions');
  assert.deepEqual(desktop.names.slice(0,3),['Essen','Lebensmittel','Save & Taste']);
  await page.setViewportSize({width,height:900});
  await page.goto(origin+'/bestellen/?category=mode&mode=pickup');
  await page.locator('.restaurant-card').first().waitFor();
  assert.equal(await page.locator('.restaurant-card').count(),2);
  if(width===390) {
   const layout=await page.evaluate(()=>{
    const r=id=>document.getElementById(id).getBoundingClientRect();
    return {hero:r('restaurantHighlights').bottom,card:document.querySelector('.restaurant-card').getBoundingClientRect().top,toolbar:r('restaurantToolbar').top};
   });
   assert(layout.card>=layout.hero&&layout.toolbar>layout.card,'Actual shops appear directly after the main banner');
   await page.locator('#restaurantQuery').fill('Mode-Testshop');
   assert.equal(await page.locator('.restaurant-card:not([hidden])').count(),1);
   await page.locator('#clearRestaurantFilters').click();
   assert.equal(await page.locator('.restaurant-card:not([hidden])').count(),2);
   if(process.env.DISCOVERY_MOBILE_SCREENSHOT)await page.screenshot({path:process.env.DISCOVERY_MOBILE_SCREENSHOT,fullPage:true});
  }

  const cards=await page.locator('.restaurant-card').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {width:r.width,height:r.height}}));
  assert(Math.abs(cards[0].width-cards[1].width)<2,'Shop tiles have the same width');
  assert(Math.abs(cards[0].height-cards[1].height)<2,'Shop tile without photo matches Bringness-Testbetrieb height');
  assert(cards[0].height>=140&&cards[0].height<230,'Compact shop tiles');
  assert.equal(await page.locator('.restaurant-card > p').count(),0,'Routine delivery terms stay inside the shop');
  const positions=await page.locator('.restaurant-card').first().evaluate(n=>{const title=n.querySelector('h3').getBoundingClientRect(),heart=n.querySelector('.restaurant-favorite').getBoundingClientRect();return {titleTop:title.top,heartBottom:heart.bottom}});
  assert(positions.titleTop>=positions.heartBottom,'Favorite must not cover the shop title');
  await page.goto(origin+'/bestellen/?category=mode&mode=pickup&restaurant=11111111-1111-4111-8111-111111111111');
  try { await page.locator('.fashion-product-photo').waitFor(); }
  catch(error) {
   console.log('Fashion visibility',JSON.stringify(await page.locator('.fashion-product-photo').evaluate(e=>{const out=[];for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n),r=n.getBoundingClientRect();out.push({tag:n.tagName,id:n.id,cls:n.className,hidden:n.hidden,display:s.display,visibility:s.visibility,width:r.width,height:r.height})}return out})));
   console.log('Fashion page',await page.locator('body').innerText());throw error;
  }
  assert.equal(await page.locator('#storefrontMenu').getAttribute('data-layout'),'grid');
  const merchant=page.locator('#storefrontOperator'),summary=merchant.locator('summary'),footer=page.locator('.delivery-legal-footer');
  assert(await merchant.isVisible());
  assert.equal(await summary.innerText(),'Impressum des Händlers');
  assert.equal(await merchant.evaluate(e=>e.open),false,'Merchant information starts collapsed');
  assert.equal(await page.locator('#storefrontContact').isVisible(),false,'Merchant address is not a permanent block');
  assert.equal(await footer.getByText('Impressum Bringness-Lieferdienst',{exact:true}).getAttribute('href'),'/bestellen/impressum.html');
  assert.equal(await footer.getByText('Datenschutz',{exact:true}).getAttribute('href'),'/rechtliches/datenschutz/');
  for(const footerWidth of [320,390,768,1440]) {
   await page.setViewportSize({width:footerWidth,height:900});
   const collapsed=await merchant.boundingBox();
   assert(collapsed.height>=44&&collapsed.height<=60,'Compact 44px merchant target at '+footerWidth+'px');
   const targets=await footer.locator('summary, a').evaluateAll(nodes=>nodes.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,height:r.height,font:parseFloat(getComputedStyle(e).fontSize)}}));
   assert(targets.every(r=>r.left>=-1&&r.right<=footerWidth+1&&r.height>=43&&r.font>=13&&r.font<=15),'Small, legible, contained footer links at '+footerWidth+'px');
   await summary.focus();await summary.press('Enter');
   assert.equal(await merchant.evaluate(e=>e.open),true,'Keyboard opens merchant details');
   assert(await page.locator('#storefrontContact').isVisible());
   assert.match(await page.locator('#storefrontContact').innerText(),/Mode Testfirma <b>nur Text<\/b>/);
   assert.equal(await page.locator('#storefrontContact b').count(),0,'merchant data is rendered as text');
   assert.match(await page.locator('#storefrontContact').innerText(),/mode@example.test/);
   assert.equal(await page.locator('#storefrontImprintMissing').isVisible(),false);
   const expanded=await footer.boundingBox();assert(expanded.x>=-1&&expanded.x+expanded.width<=footerWidth+1,'Expanded footer does not overflow');
   if(footerWidth===390&&process.env.DISCOVERY_FOOTER_SCREENSHOT)await footer.screenshot({path:process.env.DISCOVERY_FOOTER_SCREENSHOT+'-open.png'});
   await summary.click();assert.equal(await merchant.evaluate(e=>e.open),false,'Pointer closes merchant details');
   if(footerWidth===390&&process.env.DISCOVERY_FOOTER_SCREENSHOT)await footer.screenshot({path:process.env.DISCOVERY_FOOTER_SCREENSHOT+'-closed.png'});
  }
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(()=>document.getElementById('storefrontOperator').getBoundingClientRect().top>=document.querySelector('.shop-layout').getBoundingClientRect().bottom-2));
  // The existing compact mobile shop header hides its language selector.
  // Use the visible desktop selector, then verify the persisted language on mobile.
  await page.setViewportSize({width:1440,height:900});
  await page.locator('#languageSelect').selectOption('en');
  await page.setViewportSize({width,height:900});
  assert.equal(await summary.innerText(),'Merchant legal notice');
  await summary.click();assert.match(await page.locator('#storefrontContact').innerText(),/Mode Testfirma <b>nur Text<\/b>/);
  await summary.click();
  await page.setViewportSize({width:1440,height:900});
  await page.locator('#languageSelect').selectOption('de');
  await page.setViewportSize({width,height:900});

  for(const entry of ['.fashion-product-photo','.fashion-product-name','.fashion-product-open']) {
   await page.locator(entry).first().click();await page.locator('#fashionProduct').waitFor();
   assert(await page.getByRole('heading',{name:'Testpullover',exact:true}).isVisible());
   // Fashion details already contain the product description; the redundant info action was removed.
   assert.equal(await page.getByRole('button',{name:'Weitere Artikelinformationen',exact:true}).count(),0);
   assert(await page.locator('.fashion-details > .fashion-add').isVisible(),'Fashion retains its separate add-to-basket action');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await page.locator('.fashion-back').click();
  }
  const photoBox=await page.locator('.fashion-product-photo').boundingBox();
  const openBox=await page.locator('.fashion-product-open').first().boundingBox();
  assert(photoBox.height>150);assert(openBox.y>=photoBox.y+photoBox.height,'Product action must not cover the image');
  await page.locator('#fashionOrders').click();
  await page.waitForFunction(()=>document.getElementById('customerLogin')?.open);
  assert.equal(await page.locator('#customerLogin form[method=dialog] button').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)','Close button is not orange');
  await page.goto(origin+'/bestellen/?category=mode&mode=pickup&restaurant=44444444-4444-4444-8444-444444444444');
  await page.locator('#storefrontOperator:not([hidden])').waitFor();
  assert.equal(await merchant.evaluate(e=>e.open),false);
  await summary.click();assert(await page.locator('#storefrontImprintMissing').isVisible());
  assert.equal(await page.locator('#storefrontContact').innerText(),'','No previous merchant data in the incomplete shop');
  await footer.getByText('Impressum Bringness-Lieferdienst',{exact:true}).click();
  await page.locator('#delivery-imprint-heading').waitFor();
  assert.match(await page.locator('main').innerText(),/Betreiberangaben noch nicht freigegeben/);
  assert.equal(await page.locator('#storefrontContact').count(),0,'Platform legal page has no merchant address');
  assert(await page.locator('#delivery-imprint-heading').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)<=24));
  await page.getByText('Zurück zum Lieferdienst',{exact:true}).click();
  assert.equal(await page.locator('#storefrontOperator').isVisible(),false,'Directory has only platform legal links');
  await page.goto(origin+'/bestellen/?login=1');
  await page.waitForFunction(()=>document.getElementById('customerLogin')?.open);
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  checkoutTest=true;
  await page.goto(origin+'/bestellen/?category=mode&mode=delivery&postcode=&restaurant=11111111-1111-4111-8111-111111111111');
  await page.waitForFunction(()=>document.getElementById('shopHeaderLogin')?.hidden===true);
  await page.locator('.fashion-product-open').first().click();
  assert.equal(new URL(page.url()).searchParams.get('postcode'),'10551');
  assert.match(await page.locator('#shopBasketAddressText').innerText(),/Teststraße 1, 10551 Berlin/);
  assert.equal(await page.locator('#shopBasketPostcode').isVisible(),false);
  await page.locator('.fashion-add').click();
  assert.equal(await page.locator('#deliveryAddress').isVisible(),false);
  await page.locator('#finishDemo').click();
  await page.locator('#orderReview').waitFor();
  assert(await page.locator('#orderReviewPaymentEdit').isVisible());
  assert.match(await page.locator('#orderReviewAddress').innerText(),/Test Kunde, Teststraße 1, Berlin, 10551/);
  assert.equal(await page.locator('#orderReviewAddressFields').isVisible(),false);
  await page.locator('#orderReviewAddressEdit').click();
  assert(await page.locator('#orderReviewAddressFields').isVisible());
  await page.locator('#orderReviewPaymentEdit').click();
  assert(await page.locator('#orderReviewPaymentOptions').isVisible());
  await page.locator('#deliveryStreet').fill('');
  await page.locator('#orderReviewConfirm').click();
  assert.match(await page.locator('#orderReviewFeedback').innerText(),/Lieferadresse vollständig/);
  assert.equal(checkoutBody,undefined);
  await page.locator('#deliveryRecipient').fill('Test Kunde');
  await page.locator('#deliveryStreet').fill('Teststraße 1');
  await page.locator('#deliveryCity').fill('Berlin');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Checkout does not overflow');
  if(process.env.DISCOVERY_CHECKOUT_SCREENSHOT)await page.screenshot({path:process.env.DISCOVERY_CHECKOUT_SCREENSHOT+'-'+width+'.png',fullPage:true});
  await Promise.all([page.waitForURL('https://checkout.mollie.com/fixture'),page.locator('#orderReviewConfirm').click()]);
  assert.equal(checkoutBody.expectedPaymentMode,'test');assert.equal(checkoutBody.expectedTotalCents,2999);
  assert.equal(checkoutBody.address.street,'Teststraße 1');
  assert.deepEqual(writes,['/api/v1/delivery-portal/checkout']);
  assert.deepEqual(errors,[]);await page.close();
  console.log('Free discovery and requested login passed at '+width+'px.');
 }
} finally {await browser.close();}
