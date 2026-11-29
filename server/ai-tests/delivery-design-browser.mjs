import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.DELIVERY_PLAYWRIGHT || 'playwright');
const browser=await chromium.launch({...(process.env.DELIVERY_CHROMIUM?{executablePath:process.env.DELIVERY_CHROMIUM}:{}),headless:true,args:['--no-sandbox']});
const root=new URL('../../apps/web/public/',import.meta.url);
const restaurant='00000000-0000-0000-0000-000000000001';
try {
 for(const width of [390,768,1440]) {
  const page=await browser.newPage({viewport:{width,height:1000}});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname.startsWith('/api/'))return route.fulfill({json:{restaurants:[{id:restaurant,name:'Original Restaurant',minutes:25,feeCents:50,minimumCents:1000}]}});
   const path=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
   try{return route.fulfill({body:await readFile(new URL('.'+path,root)),contentType:path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.svg')?'image/svg+xml':path.endsWith('.webp')?'image/webp':'text/html'})}catch{return route.abort()}
  });
  await page.goto('https://delivery.test/bestellen/');
  await page.locator('#languageSelect').waitFor();
  assert.equal(await page.locator('#languageSelect option').count(),12);
  assert.equal(await page.locator('.flag-de').isVisible(),true);
  await page.selectOption('#languageSelect','en');
  assert.equal(await page.locator('#search button').first().textContent(),'Find restaurants');
  await page.reload();
  assert.equal(await page.locator('#languageSelect').inputValue(),'en');
  await page.goto('https://delivery.test/bestellen/?mode=delivery&postcode=10551');
  await page.locator('.restaurant-card').waitFor();
  assert.equal(await page.locator('#languageSelect').inputValue(),'en');
  assert.equal(await page.locator('.restaurant-card h3').textContent(),'Original Restaurant');
  for(const language of ['tr','ar','pl','ru','uk','fr','es','it','fa','vi','de']) {
   await page.selectOption('#languageSelect',language);
   assert.equal(await page.locator('html').getAttribute('lang'),language);
   assert.equal(await page.locator('#languageFlag').getAttribute('src'),`/bestellen/flags/${language}.svg`);
   assert.equal(await page.locator('#languageFlag').evaluate(e=>e.complete && e.naturalWidth>0),true);
   assert.equal(await page.locator('html').getAttribute('dir'),['ar','fa'].includes(language)?'rtl':'ltr');
   assert.equal(await page.locator('.restaurant-card h3').textContent(),'Original Restaurant');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`${width} ${language}: page overflow`);
  }
  assert.equal(await page.locator('.shop-categories img').count(),5);
  await page.locator('.restaurant-favorite').click();
  assert.equal(await page.locator('.restaurant-favorite').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#searchLabel').isVisible(),false);
  assert.equal(await page.locator('.shop-categories img').evaluateAll(es=>es.every(e=>e.complete && e.naturalWidth>0)),true);
  await page.screenshot({path:`/tmp/delivery-results-${width}.png`,fullPage:true});
  await page.goto('https://delivery.test/bestellen/?category=blumen&mode=delivery&postcode=10551');
  await page.locator('#discoveryTitle').waitFor();
  assert.equal(await page.locator('#discoveryImage').getAttribute('src'),'/bestellen/categories/blumen.png');
  await page.selectOption('#languageSelect','tr');
  assert.equal(await page.locator('#discoveryTitle').textContent(),'Mutluluk veren çiçekler.');
  assert.equal(await page.locator('#discoveryLink').textContent(),'Çiçek →');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:`/tmp/delivery-design-${width}.png`,fullPage:true});
  console.log(`PASS ${width}px: twelve languages, persistence, RTL, original names, favourites, no overflow/errors`);
  await page.close();
 }
} finally {await browser.close()}
