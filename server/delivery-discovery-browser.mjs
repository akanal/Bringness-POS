import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const pw=await import(process.env.CENTER_TEST_PLAYWRIGHT||'playwright');
const engine=pw[process.env.CENTER_TEST_BROWSER||'chromium'];
const root=new URL('../apps/web/public/',import.meta.url),origin='https://delivery-discovery.test';
const browser=await engine.launch({headless:true,...(process.env.DISCOVERY_BROWSER_EXECUTABLE ? {executablePath:process.env.DISCOVERY_BROWSER_EXECUTABLE} : {})});
try {
 for(const width of [390,1440]) {
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],catalogueRequests=[],writes=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname.startsWith('/api/')) {
    if(request.method()!=='GET')writes.push(url.pathname);
    if(url.pathname==='/api/v1/delivery-catalog')catalogueRequests.push(url.searchParams);
    return route.fulfill({json:url.pathname==='/api/v1/delivery-legal'?{state:'approved',details:{legalName:'Synthetic Handel',city:'München',email:'synthetic@example.test'}}:{restaurants:[]}});
   }
   let file=url.pathname.slice(1);if(file.endsWith('/'))file+='index.html';
   try{return route.fulfill({body:await readFile(new URL(file,root)),contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream'});}catch{return route.abort();}
  });
  await page.goto(origin+'/bestellen/');
  await page.waitForFunction(()=>document.querySelector('section[aria-labelledby="results-heading"]')?.hidden===false);
  assert(await page.locator('.shop-categories').isVisible());
  assert.equal(await page.locator('#customerLogin').evaluate(e=>e.open),false);
  assert(catalogueRequests.some(params=>params.get('browse')==='1'&&!params.get('postcode')));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await page.goto(origin+'/bestellen/?login=1');
  await page.waitForFunction(()=>document.getElementById('customerLogin')?.open);
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await page.close();
  console.log('Free discovery and requested login passed at '+width+'px.');
 }
} finally {await browser.close();}
