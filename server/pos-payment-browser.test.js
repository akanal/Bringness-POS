import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const playwright=await import(process.env.CENTER_TEST_PLAYWRIGHT||'playwright');
const engine=playwright[process.env.CENTER_TEST_BROWSER||'chromium'];
const restaurant='11111111-1111-4111-8111-111111111111',product='22222222-2222-4222-8222-222222222222';
const scripts={cash:await readFile(new URL('../apps/web/public/pos/payment-flow.js',import.meta.url),'utf8'),table:await readFile(new URL('../apps/web/public/pos/settlement-flow.js',import.meta.url),'utf8')};
test('account settings menu stays right aligned and inside narrow phone viewports after header wrapping',async()=>{
 const browser=await engine.launch({headless:true}),root=new URL('../apps/web/public/',import.meta.url);
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://phone-menu.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.startsWith('/api/'))return route.fulfill({status:404,body:'{}'});
   const file=path==='/pos/'?'pos/index.html':path.slice(1);
   try{
    let body=await readFile(new URL(file,root));
    if(file==='pos/index.html')body=body.toString().replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    return route.fulfill({body,contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'application/octet-stream'});
   }catch{return route.abort();}
  });
  await page.goto('https://phone-menu.test/pos/');
  await page.evaluate(()=>{localStorage.setItem('bringness-pos-token','synthetic-test-owner');document.body.classList.remove('pos-auth');document.getElementById('who').textContent='Fevo';});
  for(const file of ['brand-logo.js','shared-language-snapshot.js','shared-language.js','pos/language.js'])await page.addScriptTag({url:'/'+file});
  const app=await readFile(new URL('pos/app.js',root),'utf8');
  await page.addScriptTag({content:'const $=id=>document.getElementById(id);'+app.slice(app.indexOf('if($("userMenuBtn"))'),app.indexOf(';load();')+1)});
  for(const width of [320,375,390,412,430,768,1280]){
   await page.setViewportSize({width,height:844});
   for(const name of ['Fevo','Ein sehr langer Betriebsinhabername']){
    await page.locator('#who').evaluate((node,value)=>node.textContent=value,name);
    await page.locator('#userMenuBtn').click();
    await page.locator('#userMenu.show').waitFor();
    const box=await page.locator('#userMenu').boundingBox(),button=await page.locator('#userMenuBtn').boundingBox();
    assert.ok(box.x>=0&&box.x+box.width<=width,'menu outside '+width+'px viewport');
    assert.ok(button.x+button.width<=width&&button.x>=0,'account entry outside viewport');
    const headerRight=await page.locator('header.poshead').evaluate(el=>el.getBoundingClientRect().right-parseFloat(getComputedStyle(el).paddingRight));
    assert.ok(Math.abs(box.x+box.width-headerRight)<2,'menu must anchor to right header edge '+JSON.stringify({width,name,box,button,headerRight}));
    await page.locator('[data-user-view=einstellungen]').scrollIntoViewIfNeeded();
    assert.equal(await page.locator('[data-user-view=einstellungen]').isVisible(),true);
    await page.locator('#userMenuBtn').click();
   }
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('iPhone installer opens a dismissible dialog on every tap using the actual app page',async()=>{
 const browser=await engine.launch({headless:true}),root=new URL('../apps/web/public/',import.meta.url);
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('bringness-pos-token','synthetic-test-owner'));
  await page.route('https://phone-install.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.startsWith('/api/v1/pos/'))return route.fulfill({json:path.endsWith('delivery-push')?{restaurants:[{id:'test-business',name:'Testbetrieb'}],publicKey:null}:{orders:[]}});
   try{const body=await readFile(new URL(path.slice(1),root));return route.fulfill({body,contentType:path.endsWith('.html')?'text/html':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'image/png'});}catch{return route.abort();}
  });
  await page.goto('https://phone-install.test/pos/lieferapp/index.html?install=1');
  for(let tap=0;tap<2;tap++){
   await page.locator('#install').click();await page.locator('#installDialog[open]').waitFor();
   const steps=await page.locator('#installSteps').innerText();assert.match(steps,/Safari[\s\S]*Teilen[\s\S]*Home-Bildschirm[\s\S]*Hinzufügen/);
   const box=await page.locator('#installDialog').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=390);
   await page.locator('#installDialogClose').click();assert.equal(await page.locator('#installDialog').isVisible(),false);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('public POS page has approved navigation and white same-page Support without anonymous requests',async()=>{
 const browser=await engine.launch({headless:true}),root=new URL('../apps/web/public/',import.meta.url);
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:1000}}),requests=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname;
   if(url.origin!=='https://pos-public.test')return route.abort();
   if(path.startsWith('/api/')){requests.push({path,method:request.method()});return route.fulfill({json:{plans:[]}});}
   let file=path==='/'?'index.html':path==='/preise/'?'preise/index.html':path.slice(1);
   try{let body=await readFile(new URL(file,root));if(file==='index.html'||file==='preise/index.html')body=body.toString().replace('</head>','<script src="/brand-logo.js"></script></head>');return route.fulfill({body,contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'application/octet-stream'});}catch{return route.abort();}
  });
  await page.goto('https://pos-public.test/');await page.locator('#bringness-help-button').waitFor();
  await page.getByRole('button',{name:'Nur notwendige',exact:true}).click();
  const header=page.locator('body > header');assert.equal(await header.locator('a[href="#produkt"],a[href="#branchen"],a[href="#workflow"],a[href="/pos/"]').count(),0);
  assert.equal(await page.locator('a[href*="modulberater"],script[src*="modulberater"],link[href*="modulberater"]').count(),0,'private advisor must not be published');
  assert.equal(await page.locator('a.bringness-support[href*="/pos/"]').count(),0);
  await page.locator('body > header img[data-bringness-logo]').waitFor();
  if(width===390){await page.getByRole('button',{name:'Menü öffnen',exact:true}).click();assert.equal(await page.locator('#site-nav').isVisible(),true);assert.equal(await page.locator('#site-nav a').count(),5);await page.getByRole('button',{name:'Menü schließen',exact:true}).click();}
  const button=page.getByRole('button',{name:'Bringness Support öffnen',exact:true});
  assert.equal(await button.evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 255, 255)');
  await button.click();await page.locator('#bringness-help-panel').waitFor({state:'visible'});assert.equal(page.url(),'https://pos-public.test/');
  await page.locator('#bringness-help-panel .help-topics button').first().click();assert.equal(await page.locator('.help-message.bot').count(),2);
  await page.getByRole('button',{name:'Verlauf',exact:true}).click();await page.getByText('Bitte anmelden, damit dein Supportverlauf gespeichert werden kann.',{exact:true}).waitFor();
  assert.deepEqual(requests,[],'public quick help and unauthenticated history must stay local');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/public-pos-support-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:false});}
  await page.locator('#bringness-help-panel input').press('Escape');assert.equal(await page.locator('#bringness-help-panel').isVisible(),false);
  await page.goto('https://pos-public.test/preise/');assert.equal(await page.locator('body > header nav a[href="/pos/"]').count(),0);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});
test('shared support retains owner and waiter labels, token scope and explicit authenticated submission',async()=>{
 const browser=await engine.launch({headless:true}),source=await readFile(new URL('../apps/web/public/support-bot.js',import.meta.url),'utf8');
 try{for(const service of [false,true]){
  const page=await browser.newPage(),submissions=[],key=service?'bringness-waiter-token':'bringness-pos-token',token=service?'fixture-waiter':'fixture-owner';
  await page.route('https://support-context.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/support-bot.js')return route.fulfill({contentType:'text/javascript',body:source});
   if(path==='/api/v1/support/message'){submissions.push({authorization:route.request().headers().authorization,body:route.request().postDataJSON()});return route.fulfill({json:{conversationId:'fixture-conversation',answer:'Fixture answer'}});}
   return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><script>localStorage.setItem('+JSON.stringify(key)+','+JSON.stringify(token)+')</script><script src="/support-bot.js" defer></script></head><body></body></html>'});
  });
  await page.goto('https://support-context.test/'+(service?'service/':'pos/'));const button=page.getByRole('button',{name:'Bringness Hilfe öffnen',exact:true});await button.click();assert.equal(await button.textContent(),'? Hilfe');
  await page.locator('.help-topics button').first().click();await page.getByText('Automatische Antwort: Fixture answer',{exact:true}).waitFor();assert.equal(submissions.length,1);assert.equal(submissions[0].authorization,'Bearer '+token);assert.equal(typeof submissions[0].body.question,'string');await page.close();
 }}finally{await browser.close();}
});
test('POS admin navigation groups existing tools without duplicate entries at mobile and desktop widths',async()=>{
 const {adminHtml,adminRoot,adminApi}=await import('./ai-tests/admin-navigation-fixture.mjs');
 const browser=await engine.launch({headless:true});
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],writes=[];let platform=true;
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://admin-navigation.test/**',async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname;
   if(path.startsWith('/api/')){if(request.method()!=='GET'){writes.push(path);return route.fulfill({status:403,json:{error:'Read-only fixture'}});}const result=adminApi(url.href,{platform});return route.fulfill({status:result.status,json:result.data});}
   if(path==='/admin/')return route.fulfill({contentType:'text/html',body:adminHtml().replace('<head>','<head><script>localStorage.setItem("bringness-pos-token","synthetic-admin")</script>')});
   try{return route.fulfill({body:await readFile(new URL(path.slice(1),adminRoot)),contentType:path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.png')?'image/png':'text/plain'});}catch{return route.abort();}
  });
  await page.goto('https://admin-navigation.test/admin/');await page.locator('[data-tab=allRegisters]').waitFor({state:'attached'});
  await page.locator('.admin-nav-badge').waitFor();
  await page.locator('#platformSummary').waitFor({state:'visible'});assert.equal(await page.locator('#platformCompanyCount').textContent(),'1');assert.equal(await page.locator('#platformPrices [data-save-plan]').count(),1);
  assert.equal(await page.locator('#adminNavigation [data-admin-group]').count(),6);
  assert.equal(await page.locator('#adminMore').count(),0);assert.equal(await page.locator('#dash > .tabs').isVisible(),false);
  assert(await page.locator('#dash .topline h1').evaluate(n=>parseFloat(getComputedStyle(n).fontSize)<=40));
  for(const group of ['overview','registers','customers','team','support','system']){
   const button=page.locator('[data-admin-group="'+group+'"]');await button.click();
   await page.waitForFunction(id=>document.querySelector('#adminNavigation').dataset.group===id,group);
   assert.equal(await button.getAttribute('aria-pressed'),'true');
   assert.equal(await page.locator('#dash > .panel.active').count(),1);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'admin must not overflow at '+width+' in '+group);
   if(group==='registers'){await page.locator('#registerList [data-register]').waitFor();assert.equal(await page.locator('#registerList a[href^="/pos/place-terminology.html"]').count(),1);assert.equal(await page.locator('[data-admin-item=devices]').count(),0);}
   if(group==='support'){assert.equal(await page.locator('#adminNavigation a[href="/admin/mail.html"]').count(),1);assert.equal(await page.locator('[data-admin-item=mail]').isVisible(),true);}
   if(process.env.RUNNER_TEMP&&['overview','support'].includes(group)){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/admin-navigation-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+group+'-'+width+'.png',fullPage:true});}
  }
  await page.goBack();await page.waitForFunction(()=>document.querySelector('#adminNavigation').dataset.group==='support');
  await page.locator('[data-admin-group=team]').press('Enter');await page.waitForFunction(()=>document.querySelector('#adminNavigation').dataset.group==='team');
  await page.locator('[data-admin-group=system]').click();await page.locator('[data-admin-item=system]').click();await page.locator('#auditExport').waitFor({state:'visible'});
  const auditDownloads=[];page.on('download',download=>auditDownloads.push(download));
  for(const change of ['filter','session']){
   let release,arrived;const gate=new Promise(r=>release=r),started=new Promise(r=>arrived=r);
   const auditRoute=async route=>{arrived();await gate;await route.fulfill({contentType:'text/csv; charset=utf-8',body:'Zeitpunkt;Aktion\r\n2026-01-01;fixture\r\n'});};
   await page.route('https://admin-navigation.test/api/v1/admin/audit/export**',auditRoute);
   await page.locator('#auditExport').click();await started;
   if(change==='filter')await page.locator('#auditFrom').fill('2026-01-01');
   else await page.evaluate(()=>{localStorage.setItem('bringness-pos-token','other-fixture');window.dispatchEvent(new StorageEvent('storage',{key:'bringness-pos-token',newValue:'other-fixture'}));});
   const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/admin/audit/export');release();await response;
   await page.waitForFunction(()=>!document.getElementById('auditExport').disabled);
   if(change==='filter')await page.getByText('Auswahl geändert. Bitte den Export erneut starten.',{exact:true}).waitFor();
   else{assert.equal(await page.locator('#dash').isVisible(),false);assert.equal(await page.locator('#platformCustomers').textContent(),'');}
   assert.equal(auditDownloads.length,0,'late '+change+' audit must not download');await page.unroute('https://admin-navigation.test/api/v1/admin/audit/export**',auditRoute);
  }
  platform=false;await page.reload();await page.locator('[data-admin-group=registers]').click();await page.locator('[data-admin-item=devices]').waitFor();assert.equal(await page.locator('[data-admin-item=modules],[data-admin-item=online]').count(),0);
  await page.locator('[data-admin-group=support]').click();assert.equal(await page.locator('[data-admin-item=mail]').count(),0);
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});
const api=`async function api(path,options){const response=await fetch('/api/v1'+path,{...options,headers:{'content-type':'application/json'}});const body=await response.json();if(!response.ok){const error=Error(body.error);error.status=response.status;error.code=body.code;throw error;}return body;}`;
function html({empty=false,table=false}={}){
 return '<!doctype html><meta charset="utf-8"><select id="restaurant"><option value="'+restaurant+'">Fixture</option></select><div class="basket"><select id="paymentMethod"><option value="cash">Cash</option><option value="card">Card</option></select><button id="pay">Pay</button><p id="saleMsg"></p></div><button id="settle">Settle</button><p id="tableMsg"></p><script>var cart='+JSON.stringify(empty?[]:[{id:product,qty:1,price:2.5}])+';function renderCart(){};'+api+'</script><script src="/cash.js"></script><script src="/table.js"></script><script>document.getElementById("settle").onclick=async()=>{try{const result=await bnSettleTable({tableId:'+JSON.stringify(restaurant)+',paymentMethod:document.getElementById("paymentMethod").value,orderIds:'+JSON.stringify(empty?[]:[product])+',expectedTotalCents:'+(empty?0:250)+'});document.getElementById("tableMsg").textContent=result.receiptNumbers.join(",");}catch(error){document.getElementById("tableMsg").textContent=error.message;}};</script>';
}
async function fixture(onApi){
 const browser=await engine.launch({headless:true}),page=await browser.newPage();let visits=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://payment.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/pos/')return route.fulfill({contentType:'text/html',body:html({empty:visits++>0})});
  if(path==='/cash.js')return route.fulfill({contentType:'text/javascript',body:scripts.cash});
  if(path==='/table.js')return route.fulfill({contentType:'text/javascript',body:scripts.table});
  if(path.startsWith('/api/'))return onApi(route);
  return route.abort();
 });
 await page.goto('https://payment.test/pos/');return {browser,page,errors};
}
const cashResult=body=>({requestKey:body.requestKey,id:'33333333-3333-4333-8333-333333333333',restaurantId:restaurant,status:'paid',receiptNumber:'BN-1',totalCents:250});
test('online article photos resize real camera-sized files, persist and remove safely without changing the cart',async()=>{
 const {createHash}=await import('node:crypto'),hash=value=>createHash('sha256').update(value||'').digest('hex');
 for(const width of [390,1280]){
  let stored=null,loseReply=true;const details={id:product,restaurantId:restaurant,name:'Fototest',priceCents:1299,categoryId:'33333333-3333-4333-8333-333333333333',tax:7};const detailVersion=()=>hash(JSON.stringify(details));const detailWrites=[];const writes=[],created=[],category='33333333-3333-4333-8333-333333333333';
  const f=await authFixture({apiHandler:async(route,path)=>{
   if(path==='/api/v1/product-labels'){await route.fulfill({json:{allergens:[{code:'A',name:'Gluten'}],additives:[]}});return true;}
   if(path.endsWith('/labels')){await route.fulfill({json:{allergens:[],additives:[]}});return true;}
   if(path.endsWith('/translations')){await route.fulfill({json:{translations:[]}});return true;}
   if(path==='/api/v1/deposit/rules'){await route.fulfill({json:{rules:[]}});return true;}
   if(path==='/api/v1/bootstrap'){await route.fulfill({json:{user:{name:'Photo fixture'},restaurants:[{id:restaurant,name:'Testbetrieb',mode:'counter'}],categories:[{id:category,restaurantId:restaurant,name:'Speisen'}],products:[{id:product,restaurantId:restaurant,categoryId:category,name:details.name,price:details.priceCents/100,tax:details.tax,emoji:stored||'🍽️'},...created],orders:[]}});return true;}
   if(path==='/api/v1/products/'+product+'/details'){if(route.request().method()==='PUT'){const b=route.request().postDataJSON();assert.equal(b.expectedVersion,detailVersion());detailWrites.push(b);Object.assign(details,{name:b.name,priceCents:b.priceCents,categoryId:b.categoryId,tax:b.tax});}await route.fulfill({json:{...details,version:detailVersion()}});return true;}
   if(path==='/api/v1/products/'+product+'/image'){
    const request=route.request();if(request.method()==='PUT'){const b=request.postDataJSON();writes.push(b);assert.equal(b.restaurantId,restaurant);assert(b.image===null||b.image.length<=190000);if(b.expectedVersion!==hash(stored)&&b.image!==stored){await route.fulfill({status:409,json:{error:'Foto wurde inzwischen geändert.'}});return true;}stored=b.image;if(loseReply){loseReply=false;await route.fulfill({status:503,json:{error:'Synthetic lost acknowledgement'}});return true;}}
    await route.fulfill({json:{id:product,restaurantId:restaurant,image:stored,version:hash(stored)}});return true;
   }
   if(path==='/api/v1/products'&&route.request().method()==='POST'){const b=route.request().postDataJSON();assert.equal(b.price,4.5);assert(b.emoji.startsWith('data:image/'));assert(b.emoji.length<=190000);created.push({...b,id:'44444444-4444-4444-8444-444444444444'});await route.fulfill({status:201,json:created.at(-1)});return true;}
   return false;
  }});
  try{
   // This scenario asserts German editor labels even on English-language CI browsers.
   await f.page.selectOption('#pos-language','de');
   await f.page.setViewportSize({width,height:1000});await f.page.fill('#email','fixture@example.test');await f.page.fill('#password','synthetic password');await f.page.click('#authSubmit');await f.page.waitForSelector('#workspace.show');
   const camera=await f.page.evaluate(()=>{const c=document.createElement('canvas');c.width=1600;c.height=1200;const ctx=c.getContext('2d'),image=ctx.createImageData(c.width,c.height);let seed=12345;for(let i=0;i<image.data.length;i+=4){seed=(seed*1664525+1013904223)>>>0;image.data[i]=seed&255;image.data[i+1]=(seed>>>8)&255;image.data[i+2]=(seed>>>16)&255;image.data[i+3]=255;}ctx.putImageData(image,0,0);return c.toDataURL('image/jpeg',.95).split(',')[1];});
   const cameraBytes=Buffer.from(camera,'base64');assert(cameraBytes.length>150000);
   await f.page.locator('#products .product').first().click();await f.page.waitForFunction(()=>document.querySelector('#total').textContent.includes('12,99'));const total=await f.page.textContent('#total');
   await f.page.locator('#products .product-options summary').first().click();assert.equal(await f.page.locator('#products .product-options[open] button').count(),1,'one centralized article entry without translation/photo/deposit submenus');await f.page.getByRole('button',{name:'Artikelangaben',exact:true}).click();const editor=f.page.getByRole('region',{name:'Artikelfoto bearbeiten',exact:true});await editor.locator('input').waitFor({state:'visible'});await f.page.waitForFunction(()=>{const input=document.querySelector('.product-photo-inline input');return input&&!input.disabled;});
   await editor.locator('input').setInputFiles({name:'camera.jpg',mimeType:'image/jpeg',buffer:cameraBytes});await f.page.getByText('Vorschau bereit. Bitte Foto speichern.',{exact:true}).waitFor();
   assert.equal(writes.length,0,'preview must not write');await f.page.waitForFunction(()=>{const img=document.querySelector('.product-photo-inline img');return img?.complete&&img.naturalWidth>0;});assert(await editor.locator('img').evaluate(n=>n.complete&&n.naturalWidth>0&&n.naturalWidth<=1200));assert.equal(await f.page.locator('#productEmoji').inputValue(),'🍽️');
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await f.page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/article-photo-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:false});}
   await editor.getByRole('button',{name:'Foto speichern',exact:true}).click();await f.page.getByText('Speicherstatus unklar. Bitte denselben Vorgang erneut prüfen oder den gespeicherten Stand neu laden.',{exact:true}).waitFor();
   await f.page.getByRole('button',{name:'Artikelangaben speichern',exact:true}).click();await f.page.getByText('Artikelfoto gespeichert.',{exact:true}).waitFor().catch(async error=>{throw Error(error.message+'; photo state: '+JSON.stringify({dialog:await editor.count(),status:await f.page.locator('.product-photo-inline [role=status]').allTextContents(),errors:f.errors,writes:writes.length}));});assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);assert.equal(await f.page.textContent('#total'),total);
   await f.page.locator('#mainnav [data-view=kasse]').click();await f.page.locator('#products .pic img').waitFor();assert.equal(await f.page.locator('#products .pic img').getAttribute('src'),stored);assert.equal(await f.page.locator('#products .pic img').evaluate(n=>getComputedStyle(n).objectFit),'contain');assert(await f.page.locator('#products .pic img').evaluate(n=>{const a=n.getBoundingClientRect(),b=n.closest('button').getBoundingClientRect();return a.height>=70&&a.bottom<=b.bottom+2&&a.right<=b.right+2;}),'photo remains inside its product tile');
   await f.page.reload();await f.page.waitForSelector('#workspace.show');await f.page.locator('#products .pic img').waitFor();assert.equal(await f.page.locator('#products .pic img').getAttribute('src'),stored,'image survives reload');
   await f.page.locator('#products .product-options summary').first().click();assert.equal(await f.page.locator('#products .product-options[open] button').count(),1,'one centralized article entry without translation/photo/deposit submenus');await f.page.getByRole('button',{name:'Artikelangaben',exact:true}).click();await f.page.waitForFunction(()=>{const input=document.querySelector('.product-photo-inline input');return input&&!input.disabled;});
   await editor.locator('input').setInputFiles({name:'broken.jpg',mimeType:'image/jpeg',buffer:Buffer.from('not an image')});await f.page.getByText('Das Foto ist beschädigt oder wird von diesem Browser nicht unterstützt.',{exact:true}).waitFor();assert.equal(writes.length,2);
   await editor.getByRole('button',{name:'Foto entfernen',exact:true}).click();assert.equal(writes.length,2);await editor.getByRole('button',{name:'Foto speichern',exact:true}).click();await f.page.getByText('Artikelfoto gespeichert.',{exact:true}).waitFor();assert.equal(stored,null);await f.page.locator('#mainnav [data-view=kasse]').click();assert.equal(await f.page.locator('#products .pic img').count(),0);
   await f.page.locator('#products .product-options summary').first().click();await f.page.getByRole('button',{name:'Artikelangaben',exact:true}).click();await f.page.waitForFunction(()=>!document.querySelector('#productPrice').disabled);await f.page.locator('#productPrice').fill('9.95');await f.page.getByRole('button',{name:'Artikelangaben speichern',exact:true}).click();await f.page.getByText('Artikelangaben gespeichert.',{exact:true}).waitFor();assert.equal(detailWrites.length,1);assert.equal(details.priceCents,995);await f.page.locator('#mainnav [data-view=kasse]').click();await f.page.getByRole('button',{name:/Fototest 9,95/}).waitFor();await f.page.reload();await f.page.getByRole('button',{name:/Fototest 9,95/}).waitFor();
   await f.page.locator('#moreBtn').click();await f.page.locator('#moreMenu [data-view=artikel]').click();await f.page.locator('#articleEntrySelect').selectOption('');await f.page.waitForFunction(()=>!document.querySelector('#productName').disabled);await f.page.locator('#productPhotoFile').setInputFiles({name:'new-camera.jpg',mimeType:'image/jpeg',buffer:cameraBytes});await f.page.getByText('Foto vorbereitet. Es wird beim Anlegen des Artikels gespeichert.',{exact:true}).waitFor();
   await f.page.locator('#productName').fill('Neuer Fotoartikel');await f.page.locator('#productPrice').fill('4.50');await f.page.locator('#productForm button:not([type=button])').click();await f.page.getByText('Artikel mit Foto und zusätzlichen Angaben gespeichert.',{exact:true}).waitFor();assert.equal(created.length,1);assert.deepEqual(f.errors,[]);
  }finally{await f.browser.close();}
 }
});
// Use the complete POS document and every shipped extension for fresh sign-in.
async function authFixture({brokenMain=false,apiHandler}={}){
 const browser=await engine.launch({headless:true}),page=await browser.newPage({viewport:{width:1024,height:768}}),errors=[],requests=[];
 page.on('pageerror',error=>errors.push(error.message));let breakOnce=brokenMain;
 await page.route('https://auth.test/**',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(apiHandler&&await apiHandler(route,p))return;
  if(p==='/api/v1/pos-diagnostics')return route.fulfill({status:202,json:{accepted:true}});
  if(p==='/pos/')return route.fulfill({contentType:'text/html',body:await readFile(new URL('../apps/web/public/pos/index.html',import.meta.url),'utf8')});
  if(p==='/pos/app.js'&&breakOnce){breakOnce=false;return route.fulfill({contentType:'text/javascript',body:'const = invalid register script;'});}
  if(p.startsWith('/api/v1/auth/')){
   requests.push({path:p,headers:request.headers(),body:request.postDataJSON()});
   if(p.endsWith('/forgot-password'))return route.fulfill({json:{message:'Reset-Link angefordert.'}});
   if(request.postDataJSON().password==='incorrect')return route.fulfill({status:401,json:{error:'E-Mail oder Passwort stimmen nicht.'}});
   return route.fulfill({json:{token:'synthetic-session',user:{role:'owner'}}});
  }
  if(p==='/api/v1/bootstrap')return route.fulfill({json:{user:{name:'Synthetic owner'},restaurants:[{id:restaurant,name:'Synthetic business',mode:'restaurant'}],products:[],categories:[],orders:[]}});
  if(p==='/api/v1/billing/status')return route.fulfill({json:{features:{pos_base:true,restaurant:true,table_management:true}}});
  if(p==='/health')return route.fulfill({json:{status:'ok',database:'ok'}});
  if(p.startsWith('/api/'))return route.fulfill({json:{}});
  try{return route.fulfill({body:await readFile(new URL('../apps/web/public'+p,import.meta.url)),contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'application/octet-stream'});}catch{return route.abort();}
 });
 await page.goto('https://auth.test/pos/');return {browser,page,errors,requests};
}
test('fresh POS sign-in and password recovery work with the full register script chain',async()=>{
 const f=await authFixture();try{
  await f.page.fill('#email','fixture@example.test');await f.page.fill('#password','incorrect');await f.page.click('#authSubmit');
  await f.page.waitForFunction(()=>document.getElementById('authMsg').textContent.includes('stimmen nicht'));
  assert.equal(await f.page.locator('#workspace').isVisible(),false);
  await f.page.click('#forgotPassword');await f.page.waitForFunction(()=>document.getElementById('authMsg').textContent==='Reset-Link angefordert.');
  await f.page.fill('#password','synthetic password');await f.page.click('#authSubmit');await f.page.waitForSelector('#workspace.show');
  assert.equal(await f.page.textContent('#who'),'Synthetic owner');assert.equal(await f.page.locator('#auth').isVisible(),false);
  assert.deepEqual(f.requests.map(request=>request.path),['/api/v1/auth/login','/api/v1/auth/forgot-password','/api/v1/auth/login']);
  for(const request of f.requests)assert.equal(request.headers.authorization,undefined);
  assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});
test('full POS reports actual technical faults once and leaves normal screens without codes',async()=>{
 const reports=[];const f=await authFixture({apiHandler:async(route,path)=>{
  if(path!=='/api/v1/pos-diagnostics')return false;
  reports.push(route.request().postDataJSON());await route.fulfill({status:202,json:{accepted:true}});return true;
 }});try{
  assert.equal(await f.page.locator('#posDiagnostic').count(),0);assert.equal(reports.length,0);
  await f.page.fill('#email','fixture@example.test');await f.page.fill('#password','synthetic password');await f.page.click('#authSubmit');await f.page.waitForSelector('#workspace.show');
  const delivered=f.page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/pos-diagnostics');
  await f.page.evaluate(()=>{window.bnPosDiagnostics.clear();window.bnPosDiagnostics.report('STOCK','NETWORK');window.bnPosDiagnostics.report('STOCK','NETWORK');});
  await f.page.waitForFunction(()=>document.getElementById('posDiagnostic')?.textContent.includes('POS-STOCK-NETWORK'));
  await delivered;
  assert.equal(reports.length,1);assert.deepEqual(Object.keys(reports[0]).sort(),['code','eventId','online','restaurantId','version']);assert.equal(reports[0].restaurantId,restaurant);
  await f.page.evaluate(()=>window.bnPosDiagnostics.clear());assert.equal(await f.page.locator('#posDiagnostic').count(),0);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});
test('a failed POS main script keeps recovery usable and a new login reloads the register',async()=>{
 const f=await authFixture({brokenMain:true});try{
  await f.page.waitForFunction(()=>document.getElementById('authMsg').textContent.includes('POS-START'));
  await f.page.fill('#email','fixture@example.test');await f.page.click('#forgotPassword');
  await f.page.waitForFunction(()=>document.getElementById('authMsg').textContent==='Reset-Link angefordert.');
  await f.page.fill('#password','synthetic password');await f.page.click('#authSubmit');await f.page.waitForSelector('#workspace.show');
  assert.equal(await f.page.textContent('#who'),'Synthetic owner');assert.equal(f.requests.filter(request=>request.path.endsWith('/login')).length,1);
  assert(f.errors.some(message=>/Unexpected token|expected/.test(message)));
 }finally{await f.browser.close();}
});
test('per-business place terminology renders rooms across POS and resets when selecting another business',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage({viewport:{width:1024,height:768}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const index=await readFile(new URL('../apps/web/public/pos/index.html',import.meta.url),'utf8'),source=await readFile(new URL('../apps/web/public/pos/app.js',import.meta.url),'utf8'),copy=await readFile(new URL('../apps/web/public/place-terminology-copy.js',import.meta.url),'utf8');
 const second='33333333-3333-4333-8333-333333333333',features={pos_base:true,restaurant:true,table_management:true,kitchen:true};
 await page.addInitScript(()=>localStorage.setItem('bringness-pos-token','fixture'));
 await page.route('https://terms.test/**',async route=>{
  const url=new URL(route.request().url()),p=url.pathname;
  if(p==='/pos/')return route.fulfill({contentType:'text/html',body:index.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'').replace('</body>','<script src="/place-terminology-copy.js"></script><script src="/pos/app.js"></script></body>')});
  if(p==='/place-terminology-copy.js')return route.fulfill({contentType:'text/javascript',body:copy});
  if(p==='/pos/app.js')return route.fulfill({contentType:'text/javascript',body:source});
  if(p==='/api/v1/bootstrap')return route.fulfill({json:{user:{name:'Fixture'},restaurants:[{id:restaurant,name:'Hotel',mode:'restaurant',placeTerminology:{singular:'Zimmer',plural:'Zimmer'}},{id:second,name:'Restaurant',mode:'restaurant',placeTerminology:{singular:'Tisch',plural:'Tische'}}],products:[],categories:[],orders:[]}});
  if(p==='/api/v1/billing/status')return route.fulfill({json:{features}});
  if(p==='/api/v1/tables')return route.fulfill({json:{tables:[{id:product,name:url.searchParams.get('restaurantId')===restaurant?'Zimmer 101':'1',area:'Stockwerk 1',status:'free'}]}});
  if(p.endsWith('/details'))return route.fulfill({json:{orders:[]}});
  if(p==='/health')return route.fulfill({json:{status:'ok',database:'ok'}});
  if(p.startsWith('/api/'))return route.fulfill({json:{}});
  try{return route.fulfill({body:await readFile(new URL('../apps/web/public'+p,import.meta.url)),contentType:p.endsWith('.css')?'text/css':'application/octet-stream'})}catch{return route.abort()}
 });
 try{
  await page.goto('https://terms.test/pos/');await page.waitForFunction(()=>document.getElementById('workspace').classList.contains('show'));
  assert.equal(await page.textContent('#mainnav [data-view="tische"]'),'Zimmer');await page.click('#mainnav [data-view="tische"]');await page.waitForSelector('[data-table]');
  assert.equal(await page.textContent('.tableaction'),'Zimmer öffnen →');assert.equal(await page.textContent('.tabletile b'),'Zimmer 101');assert.match(await page.textContent('.tableareahead'),/Stockwerk 1/);
  await page.click('[data-table]');assert.match(await page.textContent('.tabledetail h3'),/Zimmer 101/);assert.match(await page.textContent('[data-table-action="settle"]'),/Zimmer abrechnen/);
  await page.selectOption('#restaurant',second);await page.waitForFunction(()=>document.querySelector('.tableaction')?.textContent==='Tisch öffnen →');assert.equal(await page.textContent('#mainnav [data-view="tische"]'),'Tische');assert.equal(await page.textContent('.tabletile b'),'Tisch 1');assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
test('cash checkout retries the same persisted operation after browser reload and a lost reply',async()=>{
 const requests=[],committed=new Set();const f=await fixture(async route=>{
  const b=route.request().postDataJSON();requests.push(b);if(!committed.has(b.requestKey)){committed.add(b.requestKey);return route.abort('failed');}
  return route.fulfill({contentType:'application/json',body:JSON.stringify({...cashResult(b),replayed:true})});
 });
 try{
  await f.page.click('#pay');await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('ungeklärt'));
  await f.page.reload();assert.equal(await f.page.evaluate(()=>cart.length),0);
  await f.page.click('#pay');await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('Verkauf gespeichert'));
  assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);assert.equal(committed.size,1);assert.equal(await f.page.evaluate(id=>localStorage.getItem('bringness.checkout.pending.v1:'+id),restaurant),null);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});
test('table replay after reload keeps the original order snapshot even when the table is now empty',async()=>{
 const requests=[],committed=new Set();const f=await fixture(async route=>{
  const b=route.request().postDataJSON();requests.push(b);if(!committed.has(b.requestKey)){committed.add(b.requestKey);return route.abort('failed');}
  return route.fulfill({contentType:'application/json',body:JSON.stringify({requestKey:b.requestKey,tableId:b.tableId,method:'cash',paidOrders:1,totalCents:250,receiptIds:[product],receiptNumbers:['BN-TABLE'],replayed:true})});
 });
 try{
  await f.page.click('#settle');await f.page.waitForFunction(()=>document.querySelector('#tableMsg').textContent.includes('nicht erneut kassieren'));
  await f.page.reload();await f.page.click('#settle');await f.page.waitForFunction(()=>document.querySelector('#tableMsg').textContent==='BN-TABLE');
  assert.deepEqual(requests[0],requests[1]);assert.equal(committed.size,1);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});
test('browser storage failure blocks a cash checkout before any request is sent',async()=>{
 let calls=0;const f=await fixture(async route=>{calls++;return route.abort();});
 try{
  await f.page.evaluate(()=>{Storage.prototype.setItem=function(){throw Error('quota');};});await f.page.click('#pay');
  await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('Keine neue Zahlung'));assert.equal(calls,0);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});
test('cash and table screens refuse unverified card confirmation without contacting a provider',async()=>{
 let calls=0;const f=await fixture(async route=>{
  if(route.request().method()==='GET'&&new URL(route.request().url()).pathname==='/api/v1/pos/terminal-ready')return route.fulfill({json:{ready:false}});
  calls++;return route.abort();
 });
 try{
  await f.page.selectOption('#paymentMethod','card');await f.page.click('#pay');await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('serverseitig'));
  await f.page.click('#settle');await f.page.waitForFunction(()=>document.querySelector('#tableMsg').textContent.includes('serverseitig'));assert.equal(calls,0);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('module overview exposes booking states and opens the real display editor from settings',async()=>{
 const app=await readFile(new URL('../apps/web/public/pos/app.js',import.meta.url),'utf8');
 const css=await readFile(new URL('../apps/web/public/pos/licensing.css',import.meta.url),'utf8');
 const index=await readFile(new URL('../apps/web/public/pos/index.html',import.meta.url),'utf8');
 const display=await readFile(new URL('../apps/web/public/pos/displays.js',import.meta.url),'utf8');
 const operationsFiles=Object.fromEntries(await Promise.all(['operations.html','device-checks.js','operations.js','operations.css'].map(async f=>[f,await readFile(new URL('../apps/web/public/pos/'+f,import.meta.url),'utf8')])));
 const personnel=await readFile(new URL('../apps/web/public/pos/personnel.js',import.meta.url),'utf8');
 assert.match(index,/<script\b[^>]*src="\/pos\/displays\.js(?:\?[^"]*)?"/, 'actual POS document must load the editor');
 const {moduleCatalog}=await import('./module-catalog.js');
 const baseStyles=(await Promise.all(['styles.css','category-colors.css','pos/sale-tools.css','pos/trade.css','pos/colors.css'].map(path=>readFile(new URL('../apps/web/public/'+path,import.meta.url),'utf8'))));
 const navigation=app.slice(app.indexOf('const moduleInfo='),app.indexOf('async function downloadReceipt'));
 const licensing=app.split('\n').find(line=>line.startsWith('async function renderLicensing'));
 const bootstrap={restaurants:[{id:restaurant,name:'Testbetrieb',mode:'restaurant'}],categories:[],products:[]};
 const state={features:{pos_base:true,display_control:true,restaurant:true},featureRows:[],plans:[{code:'pos_base_monthly',active:true,eligible:false,amount:34.99},...Object.entries(moduleCatalog).map(([code,plan])=>({code,active:false,eligible:!plan.requires.includes('table_management'),requires:plan.requires,amount:plan.netCents/100})),{code:'display_control_monthly',active:true,included:true,eligible:false,amount:14.99},{code:'personnel_monthly',active:false,eligible:true,amount:9.99},{code:'table_qr_monthly',active:false,eligible:false,requires:['pos_base','table_management'],amount:29.99}]};
 const restaurantChange=app.split('\n').find(line=>line.startsWith('$(')&&line.includes('"restaurant").onchange='));
 const branding=app.slice(app.indexOf('async function renderRestaurantBranding('),app.indexOf('let guestPresencePolling='));
 const fixtureScript=`let data=${JSON.stringify(bootstrap)};let cat='all';let cart=[{id:'kept-cart',qty:2}];const $=id=>document.getElementById(id);function isRestaurantMode(){return false}function applyBusinessMode(){}function render(){$('restaurant').dataset.posSelectedRestaurant=$('restaurant').value}function money(n){return n.toFixed(2)+' EUR'}function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}localStorage.setItem('bringness-pos-token','fixture-session');window.posPackageFeatures=${JSON.stringify(state.features)};${branding}async function api(path){if(path.endsWith('/branding'))return {restaurant:{id:'${restaurant}',name:'Testbetrieb',logo_data:null}};if(path.endsWith('/qr-service'))return {mode:'pickup'};if(path==='/billing/status')return ${JSON.stringify(state)};if(path==='/licensing')return {plans:[]};if(path==='/billing/invoices')return {invoices:[]};if(path==='/billing/profile')return {profile:{}};if(path==='/license/status')return {};if(path==='/billing/owner-email')return {email:'owner@example.test',verified:true};throw Error('Unexpected fixture request: '+path)};${navigation}\n${licensing}\n${restaurantChange}`;
 for(const width of [390,1280]){
  const browser=await engine.launch({headless:true}),page=await browser.newPage({viewport:{width,height:900}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));let inventoryReads=0,deviceReads=0;let holdInventory=false,releaseInventory=null,loseInventoryAck=false;const inventoryReceipts=new Map();let unlocks=0,locks=0,inventoryWrites=0,inventoryRow={id:product,name:'Einstellungsartikel',revision:null,counted_units:null,minimum_units:null,target_units:null,counted_at:null};
  await page.route('https://modules.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/pos/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+'<style>'+baseStyles[0]+'</style>'+[...index.matchAll(/<style>[\s\S]*?<\/style>/g)].map(match=>match[0]).join('')+'<style>'+baseStyles.slice(1).join('\n')+'\n'+css+'</style><div class="posapp"><select id="restaurant"><option value="'+restaurant+'">Testbetrieb</option></select><nav id="mainnav"><div id="moreMenu"></div></nav><button id="personnelBtn"></button><div id="kasseView"></div><div id="moduleView" class="modulepage"></div></div><script src="/displays.js"></script><script src="/fixture.js"></script><script src="/personnel.js"></script><script>showModule("einstellungen");</script>'});
   if(path==='/displays.js')return route.fulfill({contentType:'text/javascript',body:display});
   if(path==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:fixtureScript});
   if(path==='/personnel.js')return route.fulfill({contentType:'text/javascript',body:personnel});
   if(path==='/api/v1/personnel/access')return route.fulfill({json:{canManage:true,configured:true}});
   if(path==='/api/v1/personnel/unlock'){unlocks++;return route.fulfill({json:{unlockToken:'fixture-unlock'}});}
   if(path==='/api/v1/personnel/lock'){locks++;return route.fulfill({json:{ok:true}});}
   if(path.startsWith('/api/v1/displays')&&route.request().headers()['x-personnel-unlock']!=='fixture-unlock')return route.fulfill({status:403,json:{error:'Verwaltungs-PIN erforderlich'}});
   if(path==='/api/v1/displays')return route.fulfill({json:{displays:[]}});
   if(path==='/api/v1/displays/media')return route.fulfill({json:{media:[]}});
   const operationsFile=path.split('/').at(-1);if(operationsFiles[operationsFile])return route.fulfill({contentType:operationsFile.endsWith('.html')?'text/html':operationsFile.endsWith('.css')?'text/css':'text/javascript',body:operationsFiles[operationsFile]});
   if(path==='/api/v1/pos-device-checks'){deviceReads++;return route.fulfill({json:{restaurantId:new URL(route.request().url()).searchParams.get('restaurantId'),companyId:'33333333-3333-4333-8333-333333333333',asOf:'0',rows:[],nextCursor:null}});}
   if(path==='/api/v1/pos-inventory'){inventoryReads++;if(route.request().method()==='GET')return route.fulfill({json:{restaurantId:new URL(route.request().url()).searchParams.get('restaurantId'),rows:[inventoryRow],manualCounts:true}});const c=route.request().postDataJSON();if(!inventoryReceipts.has(c.requestId)){inventoryWrites++;inventoryRow={...inventoryRow,revision:c.expectedRevision+1,counted_units:c.countedUnits,minimum_units:c.minimumUnits,target_units:c.targetUnits,counted_at:'2026-11-07T09:00:00Z'};inventoryReceipts.set(c.requestId,{requestId:c.requestId,productId:product,revision:inventoryRow.revision});}if(holdInventory)await new Promise(resolve=>{releaseInventory=resolve;});if(loseInventoryAck){loseInventoryAck=false;return route.abort('failed');}return route.fulfill({json:inventoryReceipts.get(c.requestId)});}
   if(path==='/api/v1/bootstrap')return route.fulfill({json:route.request().frame().parentFrame()?{...bootstrap,restaurants:[{id:product,name:'Anderer Betrieb'},...bootstrap.restaurants]}:bootstrap});
   if(path==='/pos/licensing.css')return route.fulfill({contentType:'text/css',body:css});
   return route.abort();
  });
  try{
   await page.goto('https://modules.test/pos/');
   await page.getByRole('button',{name:'PIN vergessen?',exact:true}).waitFor();
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pin-recovery-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png'});}
   await page.getByRole('button',{name:'PIN vergessen?',exact:true}).click();
   await page.getByRole('heading',{name:'Verwaltungs-PIN neu setzen',exact:true}).waitFor();
   assert(await page.locator('.personnel-dialog input[name=password]').isVisible());assert.equal(unlocks,0,'forgotten PIN cannot unlock settings');
   await page.locator('.personnel-overlay [data-close]').click();
   await page.evaluate(()=>{void showModule('einstellungen')});
   await page.locator('.personnel-dialog input[name=pin]').fill('123456');await page.getByRole('button',{name:'Freigeben',exact:true}).click();await page.locator('#openDisplaySettings').waitFor();
   const cards=await page.locator('#moduleBody > .modulecard').evaluateAll(nodes=>nodes.map(n=>({title:n.querySelector('h3,summary')?.textContent,width:n.getBoundingClientRect().width,x:n.getBoundingClientRect().x,bottom:n.getBoundingClientRect().bottom,top:n.getBoundingClientRect().top})));
   assert.deepEqual(cards.slice(-2).map(c=>c.title),['Steuern & Finanzamt','Tests']);
   const displayCard=cards.find(c=>c.title==='Displaysteuerung');
   for(const title of ['QR-Bestellmodell','QR-Code & Center','Betriebsart','Restaurantname und QR-Logo']){const c=cards.find(c=>c.title===title);assert(c,title+' exists');assert(Math.abs(c.width-displayCard.width)<2,title+' matches display width');assert(Math.abs(c.x-displayCard.x)<2,title+' aligns');}
   for(let i=1;i<cards.length;i++)assert(cards[i].top-cards[i-1].bottom>=10,'consistent visible card gaps');
   assert(await page.locator('#businessMode').evaluate(n=>getComputedStyle(n).paddingTop==='11px'));
   await page.locator('#businessMode').selectOption('counter');assert.equal(await page.locator('#businessMode').inputValue(),'counter');await page.locator('#businessMode').selectOption('restaurant');
   assert(await page.locator('#qr-code a').evaluate(n=>getComputedStyle(n).display==='inline-flex'));
   if(process.env.RUNNER_TEMP)await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/settings-sizing-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),JSON.stringify(await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('#moduleBody *')].filter(n=>n.getBoundingClientRect().right>innerWidth).map(n=>({tag:n.tagName,id:n.id,cls:n.className,right:n.getBoundingClientRect().right,width:n.getBoundingClientRect().width})).slice(0,20)}))));
   await page.locator('#brandingName').fill('Unveränderter Entwurf');
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/settings-aligned-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}

   assert.equal(await page.locator('#posSettingsOperations').getAttribute('open'),null);await page.locator('#posSettingsOperations > summary').click();const operations=page.frameLocator('#posSettingsOperations iframe');await operations.getByRole('button',{name:'Betrieb für Tests laden',exact:true}).click();await operations.locator('#status').filter({hasText:'Betrieb für Geräteprüfungen geladen'}).waitFor();assert.equal(await operations.locator('#restaurant').inputValue(),restaurant);
   assert.equal(await operations.locator('#inventory').isVisible(),false);assert.equal(await operations.locator('#inventory-history').isVisible(),false);assert.equal(await operations.locator('.test-group').count(),4);assert.equal(await operations.locator('.test-group[open]').count(),0);assert.equal(inventoryReads,0);assert.equal(inventoryWrites,0);
   const fiscal=page.locator('details').filter({has:page.locator('summary').filter({hasText:'Steuern & Finanzamt'})}).first();assert.equal(await fiscal.getAttribute('open'),null);await fiscal.locator('summary').click();assert(await page.locator('#openFiscalSettings').isVisible());await fiscal.locator('summary').click();assert.equal(await page.locator('#brandingName').inputValue(),'Unveränderter Entwurf');
   await operations.getByText('Gespeicherte Geräte-Prüfprotokolle',{exact:true}).click();await operations.locator('#device-load').click();await operations.locator('#device-scanner-label:not([disabled])').waitFor({state:'attached'});assert.match(await operations.locator('#device-status').textContent(),/Benutzerprotokolle|Prüfprotokolle/);assert.equal(deviceReads,1);
   const scanner=operations.locator('.test-group').filter({has:operations.locator('summary').filter({hasText:'Scanner testen'})});await scanner.locator('summary').focus();await scanner.locator('summary').press('Enter');await operations.locator('#scan').fill('IN-SETTINGS');await operations.locator('#scan').press('Enter');assert.match(await operations.locator('#scan-result').textContent(),/Code empfangen: IN-SETTINGS/);
   await operations.locator('#device-scanner-label').fill('Tresen');await scanner.locator('summary').click();assert.equal(await operations.locator('#device-scanner-label').isVisible(),false);await scanner.locator('summary').click();assert.equal(await operations.locator('#device-scanner-label').inputValue(),'Tresen');
   page.once('dialog',dialog=>dialog.dismiss());await page.locator('#openDisplaySettings').click();assert.equal(await operations.locator('#device-scanner-label').inputValue(),'Tresen');assert.equal(await page.evaluate(()=>cart[0].id),'kept-cart');assert.equal(page.url(),'https://modules.test/pos/');assert.equal(page.context().pages().length,1);assert.equal(await operations.locator('header').isVisible(),false);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const before=await page.locator('#posSettingsOperations iframe').evaluate(f=>f.style.height);await page.evaluate(()=>dispatchEvent(new MessageEvent('message',{origin:'https://untrusted.test',source:document.querySelector('#posSettingsOperations iframe').contentWindow,data:{type:'bringness:pos-operations-height',height:19000}})));assert.equal(await page.locator('#posSettingsOperations iframe').evaluate(f=>f.style.height),before);
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/settings-tests-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}
   page.once('dialog',dialog=>dialog.accept());await page.locator('#openDisplaySettings').click();await page.locator('#displayForm').waitFor();assert.equal(await page.locator('#posSettingsOperations').count(),0);assert.equal(inventoryReads,0);assert.equal(inventoryWrites,0);assert.equal(unlocks,1);assert.equal(locks,0);await page.locator('#moduleBack').click();await page.locator('#openDisplaySettings').waitFor();
   await page.getByRole('button',{name:'Module verwalten',exact:true}).click();
   const owned=page.locator('[data-license-plan="display_control_monthly"]');await owned.waitFor();
   assert.match(await owned.innerText(),/Bereits enthalten/);assert.equal(await owned.locator('[data-buy-plan]').count(),0);
   assert(await page.locator('[data-buy-plan="personnel_monthly"]').isVisible());assert.equal(await page.locator('[data-buy-plan="table_qr_monthly"]').isEnabled(),false);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'module cards must fit viewport');
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}
   await page.locator('#openOwnedDisplay').click();await page.locator('#displayForm').waitFor();assert(await page.getByRole('heading',{name:'Bildschirme',exact:true}).isVisible());assert.deepEqual(errors,[]);assert.equal(unlocks,1,'one administrative PIN for settings and display subpages');assert.equal(locks,0);
   // The tests picker follows the parent business and keeps unsaved device input guarded.
   await page.evaluate(()=>showModule('einstellungen'));await page.locator('#openDisplaySettings').waitFor();await page.locator('#posSettingsOperations > summary').click();const switched=page.frameLocator('#posSettingsOperations iframe');await switched.locator('#load').click();await switched.getByText('Gespeicherte Geräte-Prüfprotokolle',{exact:true}).click();await switched.locator('#device-load').click();await switched.locator('#device-scanner-label:not([disabled])').waitFor({state:'attached'});await switched.getByText('Scanner testen',{exact:true}).click();await switched.locator('#device-scanner-label').fill('Nicht gespeichert');await page.evaluate(({old,next})=>{const select=document.getElementById('restaurant');select.dataset.posSelectedRestaurant=old;const option=document.createElement('option');option.value=next;option.textContent='Zweiter Betrieb';select.append(option);},{old:restaurant,next:product});
   page.once('dialog',dialog=>dialog.dismiss());await page.locator('#restaurant').selectOption(product);assert.equal(await page.locator('#restaurant').inputValue(),restaurant);assert.equal(await switched.locator('#device-scanner-label').inputValue(),'Nicht gespeichert');
   page.once('dialog',dialog=>dialog.accept());await page.locator('#restaurant').selectOption(product);await page.waitForFunction(id=>document.querySelector('#posSettingsOperations iframe')?.getAttribute('src').includes('restaurantId='+id),product);await page.locator('#posSettingsOperations > summary').click();await switched.locator('#load').click();await switched.locator('#status').filter({hasText:'Betrieb für Geräteprüfungen geladen'}).waitFor();assert.equal(await switched.locator('#restaurant').inputValue(),product);assert.equal(await page.locator('#restaurant').inputValue(),product);assert.equal(await page.evaluate(()=>cart.length),0);assert.equal(inventoryReads,0);assert.equal(inventoryWrites,0);assert.deepEqual(errors,[]);
  }finally{await browser.close();}
 }
});


test('actual POS document loads the display editor without a fixture-injected script',async()=>{
 const index=await readFile(new URL('../apps/web/public/pos/index.html',import.meta.url),'utf8');
 const browser=await engine.launch({headless:true}),page=await browser.newPage();const loaded=[];
 await page.route('https://entrypoint.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/pos/')return route.fulfill({contentType:'text/html',body:index});
  if(path.startsWith('/api/'))return route.fulfill({status:401,json:{error:'Fixture: not signed in'}});
  if(/\.(js|css)$/.test(path)){
   try{const body=await readFile(new URL('../apps/web/public'+path,import.meta.url),'utf8');loaded.push(path);return route.fulfill({contentType:path.endsWith('.js')?'text/javascript':'text/css',body});}catch{return route.abort();}
  }
  return route.abort();
 });
 try{
  await page.goto('https://entrypoint.test/pos/');
  assert(loaded.includes('/pos/displays.js'),'real HTML requested the editor asset');
  assert.equal(await page.evaluate(()=>typeof window.renderDisplaySettings),'function');
  assert.equal(await page.evaluate(()=>typeof window.showModule),'function');
  const names=await page.evaluate(()=>{
   const restaurantName='Café & <img src=x onerror="alert(1)">',categoryName='Food & </option><option data-pos-injected="yes" value="other">Fremd</option>';
   data={restaurants:[{id:'11111111-1111-4111-8111-111111111111',name:restaurantName,mode:'restaurant'}],categories:[{id:'22222222-2222-4222-8222-222222222222',restaurantId:'11111111-1111-4111-8111-111111111111',name:categoryName}],products:[],orders:[]};render();
   return {restaurantName,categoryName,restaurantText:document.querySelector('#restaurant option').textContent,categoryText:document.querySelector('#productCategory option').textContent,injected:document.querySelectorAll('[data-pos-injected]').length,options:document.querySelector('#productCategory').options.length};
  });
  assert.equal(names.restaurantText,names.restaurantName);assert.equal(names.categoryText,names.categoryName);assert.equal(names.injected,0);assert.equal(names.options,1);
 }finally{await browser.close();}
});

test('fixed counter player shows the ordering QR and live pickup numbers in landscape and portrait',async()=>{
 const browser=await engine.launch({headless:true});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));let ready=false,removed=false,orientation='landscape',restaurantLogo=null;
  const businessLogo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAKAAAABkCAIAAACO1KzYAAABzElEQVR4nO3cv03DQBhAcYyisAhLUGUCJLKAd0AswAbZwWWaCFFReghEQUETKXXKpKKg9t35D/bd0/vVdvRJT58jW5ar4/l0I67bpQfQ/zIwnIHhDAxnYDgDwxkYbjXgnE29nXwOJWqbQ6/jq14POkybifTMqYFNm6GUzEn/wdbNU0qXeGDr5ixaJxLYuvkLN/I2CS4U2PUtRaCUGwzXGdj1LUtXLzcYzsBwBoYzMJyB4QwMZ2A4A8MNeaMjK3fr9ee+jR72+Fx//XzPME9u3GA4A8MZGM7AcAaGMzCcgeEMDGdgOAPDGRjOwHAGhjMwnIHhDAxnYDgDwxkYzsBwBoYzMJyB4QwMZ2A4A8MZGM7AcAaGMzCcgeEMDGdgOAPDGRjOwHAGhiv+KzuJ3nfNmNPf2o+X3etEs8zKDYYzMJyB4QwMZ2A4A8MZGM7AcMU/6Lhcr/dPD0tPkS83GM7AcAaGMzCcgeEMDGdgOAPDGRjOwHCdgdvmMOccGqmrlxsMFwrsEpciUMoNhosEdonzF24U32Ab5yxaJ+kSbeM8pXSpjudT+i9u6u2IeTSZ9JXrF/iPmRfU92o6JLAK4m0SnIHhDAxnYDgDwxkY7hfzME1eeUlUuAAAAABJRU5ErkJggg==';
  // Fixed QR fixture; real encoder output is covered by the database integration test.
  const qr='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAYAAAA9zQYyAAAAAklEQVR4AewaftIAAAeBSURBVO3BQW4sS3DAQLKg+1+Z1jJXDQx69Pxdzgj7xVqXOKx1kcNaFzmsdZHDWhc5rHWRw1oXOax1kcNaFzmsdZHDWhc5rHWRw1oXOax1kcNaFzmsdZEfXlL5lyqeqPylik+ovFExqUwVk8pU8URlqphU/qWKNw5rXeSw1kUOa13khy+r+CaVb6qYVJ5UTCpTxaTypOKNiknlicqTik9UfJPKNx3WushhrYsc1rrID39M5RMVn1D5lyomlaliUplUpopJ5Y2Kf0nlExV/6bDWRQ5rXeSw1kV+uEzFN6lMFVPFpDJVfKJiUpkqJpVJ5RMVNzmsdZHDWhc5rHWRHy6jMlVMKn+pYlJ5o2JSmSqeqEwVNzusdZHDWhc5rHWRH/5Yxb9UMak8qfiEylQxqTypmFSmiicVT1Smikllqnij4r/ksNZFDmtd5LDWRX74MpX/sopJZaqYVKaKSWWqmFTeUJkqJpWpYlKZKiaVqeKJyn/ZYa2LHNa6yGGti9gv/g9TmSr+S1SmiknlScWk8qTi/7PDWhc5rHWRw1oXsV+8oDJVTCrfVPFE5UnFX1KZKiaVqeKJylQxqbxR8UTlmyr+0mGtixzWushhrYvYL15QmSqeqHyiYlKZKp6oPKmYVKaKSeVJxaTyiYonKlPFGypTxROVqWJSmSomlanimw5rXeSw1kUOa13EfvGHVKaKJypvVHyTylTxROVJxROVqeKJylQxqTypeKIyVUwq31TxxmGtixzWushhrYv88GUqU8Wk8omKN1SeVLyhMlVMKpPKVPEJlU9UfEJlqnhS8YbKNx3WushhrYsc1rqI/eKLVJ5UfEJlqniiMlVMKlPFN6lMFU9Upoo3VP5SxaTyTRVvHNa6yGGtixzWusgPL6k8qZhUpopJZap4Q2WqeKIyVTxRmSomlScVk8pUMalMFVPFJ1SmiicqU8V/yWGtixzWushhrYvYL75IZaqYVN6omFSmiicqU8UTlScVk8qTikllqnhDZaqYVJ5UTCpvVEwqTyreOKx1kcNaFzmsdZEfXlL5RMV/icpUMVV8omJS+YTKVPFEZar4popJ5UnFk4q/dFjrIoe1LnJY6yL2iz+k8l9W8UTljYo3VP5SxaTypGJSmSomlaliUpkq3jisdZHDWhc5rHWRH/6xikllqniiMlU8UXmiMlV8ouKJyicqpopJZap4Q2WqeKIyVUwqU8WkMlV802GtixzWushhrYvYL15QeVIxqXxTxRsqU8UTlTcqPqEyVUwqU8Wk8qRiUpkqnqh8U8Ubh7UucljrIoe1LvLDSxXfVPGGylTxpOKNiicqk8pUMak8UXmj4psq3lD5psNaFzmsdZHDWhexX7yg8qTiiconKr5J5Y2KSWWq+Esqb1RMKk8qJpVPVPylw1oXOax1kcNaF/nhf1nFpDJVPFF5UvGkYlJ5UjGpTBWTyl+qeKIyVUwqTyqeVEwqU8W/dFjrIoe1LnJY6yI/fFnFpDJVfELlScUTlW9SmSomlScV36TypGJSmSqeqHyTypOKNw5rXeSw1kUOa13EfvGCylTxRGWqmFSmiicqU8UTlTcqPqEyVUwqTyq+SeVJxROVJxX/mw5rXeSw1kUOa13EfvFFKlPFpDJVPFH5lyomlScVk8pU8YbKVDGpvFExqTypmFSmikllqphUpoo3Dmtd5LDWRQ5rXcR+8YLKVDGpTBWTylTxROUTFU9UpoonKk8qJpVPVDxRmSreUJkqnqhMFZPKVPEvHda6yGGtixzWuoj94gWVqeINlScVn1CZKp6oTBWfUHlS8QmVqWJSeVIxqUwVk8qTiknlmyreOKx1kcNaFzmsdZEf/uMqnqhMFVPFJyo+oTJVTCqTylQxqTxReVIxqUwV31TxCZW/dFjrIoe1LnJY6yL2ixdUpopvUpkqnqj8pYonKlPFGypTxROV/7KKSWWqeOOw1kUOa13ksNZF7Bf/h6lMFU9UpopJ5UnFpDJVTCpvVEwqU8UTlaliUpkqPqHypOJfOqx1kcNaFzmsdZEfXlL5lyqmikllqpgqJpWpYlKZVKaKSeVJxaQyVTypeKIyVbyhMlU8qZhUPlHxxmGtixzWushhrYvYL15QmSq+SWWqmFSmijdUpoo3VN6omFSmijdUpopPqDyp+JcOa13ksNZFDmtd5Ic/pvKJim9S+UTFpPKkYlKZKiaVqeKJyhOVb1J5o2JSmSomlanijcNaFzmsdZHDWhf54XIVT1S+qWJSeaLypGJSmSo+ofJGxaQyqUwVk8pfOqx1kcNaFzmsdZEfLqMyVUwqU8WkMlVMKk9UnlS8UTGpTBWTylQxqUwVn6iYVCaVf+mw1kUOa13ksNZFfvhjFX+p4onKVDGpPFGZKp5UTCqTylQxqXxTxaTyCZWpYlKZKj6h8k2HtS5yWOsih7UuYr94QeVfqphUpopJ5Y2KSWWqmFSmijdUpopJ5UnFX1L5poo3Dmtd5LDWRQ5rXcR+sdYlDmtd5LDWRQ5rXeSw1kUOa13ksNZFDmtd5LDWRQ5rXeSw1kUOa13ksNZFDmtd5LDWRQ5rXeR/AAF/EE2C/XVgAAAAAElFTkSuQmCC';
  await page.route('https://counter.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.startsWith('/api/v1/display-player/'))return route.fulfill({contentType:'application/json',body:JSON.stringify({mode:'pickup',restaurantName:'Café Linden',restaurantLogo,counterName:'Theke 1',orientation,qr,orders:removed?[]:[{number:'042',ready}]})});
   const files={'/display/index.html':'index.html','/display/player.js':'player.js','/display/player.css':'player.css'};
   if(files[path])return route.fulfill({contentType:path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html',body:await readFile(new URL('../apps/web/public/display/'+files[path],import.meta.url),'utf8')});
   return route.abort();
  });
  for(const size of [{width:1280,height:720},{width:720,height:1280}]){
   orientation=size.width<size.height?'portrait':'landscape';await page.setViewportSize(size);await page.goto('https://counter.test/display/index.html#'+'a'.repeat(48));
   await page.locator('.pickup-numbers strong').waitFor();assert.equal(await page.locator('.pickup-columns section').first().getByText('042').count(),1);
   assert.equal(await page.locator('.pickup aside img').evaluate(img=>img.complete&&img.naturalWidth>0),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await page.locator('.pickup-logo').count(),0);assert.equal(await page.locator('body').innerText().then(text=>text.includes('Bringness')),false);
   assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(245, 245, 239)');
   for(const grid of await page.locator('.pickup-numbers').all())assert.equal(await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2,'each status has exactly two number columns');
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pickup-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+orientation+'.png'});}
  }
  restaurantLogo=businessLogo;await page.reload();await page.locator('.pickup-logo img').waitFor();assert.equal(await page.locator('.pickup-logo img').evaluate(img=>img.complete&&img.naturalWidth>0),true);assert.equal(await page.locator('.pickup h1').innerText(),'Café Linden');
  if(process.env.RUNNER_TEMP)await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pickup-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-business-logo.png'});
  restaurantLogo='https://foreign.example/logo.svg';await page.reload();await page.locator('.pickup').waitFor();assert.equal(await page.locator('.pickup-logo').count(),0,'external logos are not loaded');
  ready=true;await page.locator('.pickup-columns section').nth(1).getByText('042').waitFor({timeout:10000});
  removed=true;await page.waitForFunction(()=>!document.querySelector('.pickup-numbers strong'),{},{timeout:10000});
  assert.equal(await page.locator('.pickup aside img').count(),1);assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});

test('display editor saves pickup selection and restores the same player after a delayed reply',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const counter='33333333-3333-4333-8333-333333333333',screen='44444444-4444-4444-8444-444444444444',token='a'.repeat(48);
 let saved={id:screen,token,name:'Theke',mode:'content',counterTableId:null,orientation:'landscape',fit:'contain',playlist:[]},release,started;
 const gate=new Promise(r=>release=r),saving=new Promise(r=>started=r);
 await page.route('https://display-save.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/pos/')return route.fulfill({contentType:'text/html',body:'<select id="restaurant"><option value="'+restaurant+'">Betrieb</option></select><div id="moduleBody"></div><script src="/pos/displays.js"></script><script>renderDisplaySettings()</script>'});
  if(path==='/pos/displays.js')return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../apps/web/public/pos/displays.js',import.meta.url),'utf8')});
  let body;
  if(path==='/api/v1/bootstrap')body={restaurants:[{id:restaurant,name:'Betrieb'}],products:[],categories:[]};
  else if(path.endsWith('/branding'))body={restaurant:{name:'Betrieb'}};
  else if(path==='/api/v1/displays/counters')body={counters:[{id:counter,name:'Theke 1'}]};
  else if(path==='/api/v1/displays/media')body={media:[]};
  else if(path==='/api/v1/displays/pickup')body={orders:[]};
  else if(path==='/api/v1/displays/'+screen){started();await gate;saved={...JSON.parse(route.request().postData()),id:screen,token};body={id:screen,token};}
  else if(path==='/api/v1/displays')body={displays:[saved]};
  else if(path==='/api/v1/display-player/'+token)body={...saved,restaurantName:'Betrieb',counterName:'Theke 1',orders:[],products:[]};
  else if(path.startsWith('/display/')){const file=path.split('/').pop();if(['index.html','player.js','player.css'].includes(file))return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(new URL('../apps/web/public/display/'+file,import.meta.url),'utf8')});}
  if(body!==undefined)return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
  return route.abort();
 });
 try{
  await page.goto('https://display-save.test/pos/');await page.locator('#displayForm').waitFor();
  // Submit initiates a delayed content save. Editing or changing screens during it must be impossible.
  await page.getByRole('button',{name:'Anzeigen',exact:true}).click();await saving;
  for(const selector of ['[name=mode]','#displaySelect','#displayNew'])assert.equal(await page.locator(selector).isDisabled(),true);
  release();await page.getByText(/Dauerhaft auf dem Server gespeichert/).waitFor();
  await page.locator('[name=mode]').selectOption('pickup');
  assert.equal(await page.locator('[name=counterTableId]').count(),0);
  await page.waitForFunction(()=>document.querySelector('[name=mode]').disabled===false&&document.querySelector('#displayStatus').textContent.includes('Dauerhaft'));
  assert.equal(saved.mode,'pickup');assert.equal(saved.counterTableId,undefined);assert.equal(saved.token,token);
  await page.reload();await page.locator('#displayForm').waitFor();
  assert.equal(await page.locator('[name=mode]').inputValue(),'pickup');assert.equal(await page.locator('[name=counterTableId]').count(),0);
  const url=await page.locator('#displayLink a').getAttribute('href');assert.equal(url,'/display/index.html#'+token);
  await page.goto('https://display-save.test'+url);await page.locator('.pickup').waitFor();assert.equal(await page.locator('.pickup h1').innerText(),'Betrieb');assert.deepEqual(errors,[]);
 }finally{release();await browser.close()}
});

test('ready pickup numbers expire offline using server time while preparation remains',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage();let first=true;const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://pickup-expiry.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.startsWith('/api/v1/display-player/')){
   if(!first)return route.abort();first=false;
   const serverNow=Date.now()+86400000;
   return route.fulfill({contentType:'application/json',body:JSON.stringify({mode:'pickup',restaurantName:'Testbetrieb',serverTime:new Date(serverNow).toISOString(),orders:[{number:'002',ready:true,expiresAt:new Date(serverNow+1500).toISOString()},{number:'001',ready:false,expiresAt:null}]})});
  }
  const file=path.split('/').pop();if(['index.html','player.js','player.css'].includes(file))return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(new URL('../apps/web/public/display/'+file,import.meta.url),'utf8')});
  return route.abort();
 });
 try{await page.goto('https://pickup-expiry.test/display/index.html#'+'b'.repeat(48));await page.locator('.pickup-ready').getByText('002',{exact:true}).waitFor();
  await page.locator('.pickup-ready').getByText('002',{exact:true}).waitFor({state:'detached',timeout:6000});
  assert.equal(await page.locator('.pickup-preparing').getByText('001',{exact:true}).count(),1);assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});

test('pickup statuses fill down the left column then down the right on resize',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://column-flow.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.startsWith('/api/v1/display-player/'))return route.fulfill({contentType:'application/json',body:JSON.stringify({mode:'pickup',restaurantName:'Testbetrieb',orders:[false,true].flatMap(ready=>Array.from({length:30},(_,i)=>({number:(ready?'R':'P')+String(30-i).padStart(3,'0'),ready})))})});
  const file=path.split('/').pop();if(['index.html','player.js','player.css'].includes(file))return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(new URL('../apps/web/public/display/'+file,import.meta.url),'utf8')});
  return route.abort();
 });
 try{await page.goto('https://column-flow.test/display/index.html#'+'c'.repeat(48));await page.locator('.pickup-numbers strong').first().waitFor();
  for(const size of [{width:1280,height:720},{width:720,height:1280},{width:1920,height:1080}]){
   await page.setViewportSize(size);
   await page.waitForFunction(()=>[...document.querySelectorAll('.pickup-numbers')].every(grid=>{const cards=[...grid.querySelectorAll('strong')],gap=parseFloat(getComputedStyle(grid).rowGap)||0,rows=Math.max(1,Math.floor((grid.clientHeight+gap)/(cards[0].getBoundingClientRect().height+gap)));return cards.every((card,i)=>Number(card.style.gridRow)===Math.floor(i/(2*rows))*rows+i%rows+1&&Number(card.style.gridColumn)===Math.floor(i/rows)%2+1)}));
   for(const selector of ['.pickup-preparing','.pickup-ready']){
    const grid=page.locator(selector+' .pickup-numbers');
    const geometry=await grid.evaluate(el=>({height:el.clientHeight,scroll:el.scrollHeight,cards:[...el.querySelectorAll('strong')].map(c=>({x:c.offsetLeft,y:c.offsetTop,col:Number(c.style.gridColumn),row:Number(c.style.gridRow)}))}));
    assert.equal(geometry.cards.length,30,'older active numbers remain available');assert.equal(geometry.cards[0].col,1);assert.equal(geometry.cards[0].row,1);
    const right=geometry.cards.findIndex(c=>c.col===2);assert(right>1,'visible left column holds several numbers');
    assert.equal(geometry.cards[1].x,geometry.cards[0].x);assert(geometry.cards[1].y>geometry.cards[0].y);
    assert(geometry.cards[right].x>geometry.cards[0].x);assert.equal(geometry.cards[right].y,geometry.cards[0].y);
    assert(geometry.scroll>geometry.height,'overflow remains scrollable rather than discarded');
   }
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pickup-column-flow-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+size.width+'.png'});}
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});

test('waiter removal reaches shared TV immediately and guest deposit survives checkout and reload',async()=>{
 const browser=await engine.launch({headless:true}),context=await browser.newContext({locale:'de-DE',viewport:{width:390,height:900}}),errors=[];
 const waiter=await context.newPage(),tv=await context.newPage(),guest=await context.newPage();for(const p of [waiter,tv,guest])p.on('pageerror',e=>errors.push(e.message));
 const order='33333333-3333-4333-8333-333333333333',request='44444444-4444-4444-8444-444444444444',table='55555555-5555-4555-8555-555555555555';let hidden=false,fail=false;const mutations=[];
 const files=new Map();for(const path of ['/service/index.html','/service/app.js','/service/style.css','/personnel-report.js','/display/index.html','/display/player.js','/display/player.css','/tisch/index.html','/tisch/language.js','/tisch/app.js','/tisch/collection.js','/tisch/guest-enhancements.js'])try{files.set(path,await readFile(new URL('../apps/web/public'+path,import.meta.url),'utf8'));}catch{}
 await context.addInitScript(()=>{if(location.hostname==='pickup.test')localStorage.setItem('bringness-waiter-token','waiter')});
 await context.route('https://pickup.test/**',async route=>{const u=new URL(route.request().url()),p=u.pathname;const json=body=>route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
  if(p.endsWith('/display-visibility')){const b=route.request().postDataJSON();mutations.push(b);if(fail)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Offline fixture'})});hidden=b.hidden;return json({ok:true,hidden,undoAllowed:hidden});}
  if(p.startsWith('/api/v1/display-player/'))return json({mode:'pickup',restaurantName:'Fixture',orientation:'landscape',counterName:'Abholung',serverTime:new Date().toISOString(),orders:hidden?[]:[{number:'077',ready:true,expiresAt:new Date(Date.now()+1800000).toISOString()}]});
  if(p==='/api/v1/waiter/bootstrap')return json({name:'Ada',employee:{id:restaurant,restaurant_id:restaurant,restaurant_name:'Fixture',duty_state:'working',stamp_pin_digits:4},products:[],tables:[]});
  if(p==='/api/v1/waiter/qr-orders')return json({orders:[]});
  if(p==='/api/v1/qr-service/display-queue')return json({orders:hidden?[]:[{id:order,pickup_number:77,source:'qr',status:'paid',qr_service_mode:'pickup',qr_ready_at:new Date().toISOString(),displayOnly:true,table_name:'Tisch 1',total_cents:1650,items:[]}]});
  if(p==='/api/v1/guest/menu')return json({restaurant:'Fixture',table:'1',products:[{id:product,name:'Getränk',category:'Getränke',price_cents:1600,deposit_cents:50}]});
  if(p==='/api/v1/guest/service-mode')return json({mode:'pickup'});
  if(p==='/api/v1/guest/order-v2'){const b=route.request().postDataJSON();assert.equal(b.depositCents,50);return json({orderId:order,number:'077',totalCents:1650});}
  if(p==='/api/v1/guest/collection')return json({orderId:order,number:'077',depositCents:50,mode:'pickup',ready:false,collected:false,closed:false});
  if(p==='/api/v1/guest/extras'||p==='/api/v1/waiter/extras')return json({extras:[]});
  if(p.startsWith('/api/'))return json({orders:[]});
  const file=p==='/service/'?'/service/index.html':p==='/tisch/'?'/tisch/index.html':p;let body=files.get(file);if(body!==undefined){if(file==='/tisch/index.html')body=body.replace('</body>','<script src="/tisch/collection.js"></script><script src="/tisch/guest-enhancements.js"></script></body>');return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body});}return route.abort();
 });
 try{
  await waiter.goto('https://pickup.test/service/');await waiter.locator('[data-dismiss]').waitFor();await tv.goto('https://pickup.test/display/index.html#'+'a'.repeat(48));await tv.getByText('077',{exact:true}).waitFor();
  await waiter.locator('[data-dismiss]').click();await waiter.waitForFunction(()=>!document.querySelector('[data-qr-card]'));await tv.waitForFunction(()=>!document.getElementById('screen').textContent.includes('077'));assert.equal(mutations.length,1);assert.equal(mutations[0].hidden,true);
  await waiter.getByRole('button',{name:'Rückgängig',exact:true}).click();await waiter.locator('[data-dismiss]').waitFor();await tv.getByText('077',{exact:true}).waitFor();assert.equal(mutations[1].hidden,false);assert.equal(mutations[1].requestId,mutations[0].requestId);
  fail=true;await waiter.locator('[data-dismiss]').click();await waiter.waitForFunction(()=>document.getElementById('message').textContent.includes('Anzeige nicht entfernt'));assert.equal(await waiter.locator('[data-qr-card]').count(),1);assert.equal(hidden,false);
  await guest.goto('https://pickup.test/tisch/?code='+'a'.repeat(48));await guest.locator('#menu [data-add]').click();await guest.getByText(/Davon Pfand:.*0,50/).first().waitFor();assert.match(await guest.locator('#total').textContent(),/16,50/);await guest.locator('#send').click();await guest.locator('#guestDepositSummary').waitFor();assert.equal(await guest.locator('#guestNumber').innerText(),'077');assert.match(await guest.locator('#guestDepositSummary').textContent(),/Pfand:.*0,50/);await guest.reload();await guest.locator('#guestDepositSummary').waitFor();assert.equal(await guest.locator('#guestNumber').innerText(),'077');assert.match(await guest.locator('#guestDepositSummary').textContent(),/Pfand:.*0,50/);assert(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await guest.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/guest-deposit-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'.png'});}
  assert.deepEqual(errors,[]);
 }finally{await context.close();await browser.close();}
});

test('POS introduction presents the complete system and prepares a private mail draft at mobile and desktop widths',async()=>{
 const document=await readFile(new URL('../apps/web/public/vorfuehrung/index.html',import.meta.url),'utf8');
 const assets={};for(const name of ['style.css','app.js'])assets[name]=await readFile(new URL('../apps/web/public/vorfuehrung/'+name,import.meta.url),'utf8');
 const browser=await engine.launch({headless:true});
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900}}),requests=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://pos-intro.test/**',route=>{const path=new URL(route.request().url()).pathname;requests.push(path);if(path==='/vorfuehrung/')return route.fulfill({contentType:'text/html',body:document});const name=path.split('/').pop();if(assets[name])return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':'text/css',body:assets[name]});return route.abort()});
  await page.goto('https://pos-intro.test/vorfuehrung/');
  assert.equal(await page.locator('header').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(7, 24, 39)','POS header stays black');
  for(const name of ['Kasse & Artikel','Tische & QR-Bestellung','Kellnerbestellungen','Küchenübersicht','Personal & Dienstplan','Belege & Rechnungen','Schicht & Auswertungen','Bildschirme & Abholung'])assert(await page.getByRole('heading',{name,exact:true}).isVisible());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'content fits viewport');
  if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pos-introduction-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}
  await page.getByRole('tab',{name:'Tisch & Küche',exact:true}).click();assert.match(await page.locator('#example').innerText(),/Küche verfolgen/);
  await page.getByRole('tab',{name:'Team & Schicht',exact:true}).click();assert.match(await page.locator('#example').innerText(),/Stempel-PIN/);
  await page.getByLabel('Betrieb *',{exact:true}).fill('Café Beispiel & Co');await page.getByLabel('Dein Name *',{exact:true}).fill('<Demo Person>');
  await page.getByLabel('E-Mail für die Rückmeldung *',{exact:true}).fill('kein-email');await page.getByRole('button',{name:'E-Mail-Anfrage vorbereiten',exact:true}).click();assert.equal(await page.locator('#draftbox').isVisible(),false);
  await page.getByLabel('E-Mail für die Rückmeldung *',{exact:true}).fill('demo+test@example.test');await page.getByRole('button',{name:'E-Mail-Anfrage vorbereiten',exact:true}).click();assert(await page.locator('#draftbox').isVisible());
  const href=await page.locator('#mailLink').getAttribute('href'),mail=new URL(href);assert.equal(mail.protocol,'mailto:');assert.equal(mail.pathname,'info@bringness.de');assert.match(mail.searchParams.get('body'),/Gesamtsystem kennenlernen/);assert.match(mail.searchParams.get('body'),/<Demo Person>/);assert.equal(await page.locator('#draftbox script').count(),0);
  assert.deepEqual(requests.filter(p=>p.startsWith('/api/')),[],'no personal information is sent to an API');assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close()}
});

test('guided cash close reviews before committing, rejects changed snapshots and downloads the saved CSV',async()=>{
 const baseCss=(await Promise.all(['styles.css','pos/sale-tools.css','pos/colors.css'].map(p=>readFile(new URL('../apps/web/public/'+p,import.meta.url),'utf8')))).join('\n');const source=await readFile(new URL('../apps/web/public/pos/cash-closing.js',import.meta.url),'utf8'),index=await readFile(new URL('../apps/web/public/pos/index.html',import.meta.url),'utf8'),styles=[...index.matchAll(/<style>[\s\S]*?<\/style>/g)].map(m=>m[0]).join('');
 for(const width of[390,1280]){
  const browser=await engine.launch({headless:true}),page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true}),errors=[];let writes=[],reject=true;const active={id:product,opening_cents:1000,expectedCents:1200,opened_at:'2026-11-07T08:00:00Z',closed_at:null,payments:[{method:'cash',mode:'retail',amount_cents:200}],movements:[],reviewToken:'a'.repeat(64)};let sessions=[active];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',dialog=>dialog.accept());
  await page.route('https://cash-close.test/**',async route=>{const u=new URL(route.request().url());if(u.pathname==='/pos/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'<style>'+baseCss+'</style><div class="posapp"><select id="restaurant"><option value="'+restaurant+'">Testbetrieb</option></select><div id="moduleBody"></div></div><script>'+api+'</script><script src="/cash-closing.js"></script><script>renderCashClosing()</script>'});if(u.pathname==='/cash-closing.js')return route.fulfill({contentType:'text/javascript',body:source});if(u.pathname==='/api/v1/cash-sessions'){if(route.request().method()==='GET')return route.fulfill({json:{sessions}});const body=route.request().postDataJSON();writes.push(body);if(reject)return route.fulfill({status:409,json:{error:'Kassenstand hat sich seit der Prüfung geändert.'}});sessions=[{...active,closed_at:'2026-11-07T09:00:00Z',countedCents:body.amountCents,differenceCents:-100,reason:body.reason}];return route.fulfill({json:{session:sessions[0]}});}return route.abort();});
  try{await page.goto('https://cash-close.test/pos/');await page.locator('[data-amount]').fill('11,00');await page.getByRole('button',{name:'Abschluss prüfen',exact:true}).click();await page.locator('[data-status]').filter({hasText:'Kassendifferenz begründen'}).waitFor();assert.equal(writes.length,0);await page.locator('[data-reason]').fill('Zählung bestätigt');await page.getByRole('button',{name:'Abschluss prüfen',exact:true}).click();await page.locator('[data-confirm-close]').waitFor();assert.equal(writes.length,0);assert.match(await page.locator('[data-review]').innerText(),/-1,00/);if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/cash-closing-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));await page.locator('[data-confirm-close]').click();await page.locator('[data-status]').filter({hasText:'seit der Prüfung geändert'}).waitFor();assert.equal(sessions[0].closed_at,null);reject=false;await page.getByRole('button',{name:'Abschluss prüfen',exact:true}).click();await page.locator('[data-confirm-close]').click();await page.getByRole('button',{name:'Abschluss als CSV exportieren',exact:true}).waitFor();assert.equal(writes.length,2);assert.equal(writes[1].reviewToken,'a'.repeat(64));const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Abschluss als CSV exportieren',exact:true}).click();const download=await downloadPromise;assert.match(download.suggestedFilename(),/^Bringness-Kassenschicht-.*\.csv$/);const stream=await download.createReadStream(),chunks=[];for await(const c of stream)chunks.push(c);const csv=Buffer.concat(chunks).toString('utf8');assert.ok(csv.includes('"Gezählt Cent";"1100"'));assert.ok(csv.includes('"Differenz Cent";"-100"'));assert.ok(csv.includes('kein fiskalischer'));assert.deepEqual(errors,[]);
  }finally{await browser.close();}
 }
});

test('POS inventory and device checks keep manual counts, real input and user print acknowledgement separate',async()=>{
 const files=Object.fromEntries(await Promise.all(['operations.html','device-checks.js','operations.js','operations.css'].map(async f=>[f,await readFile(new URL('../apps/web/public/pos/'+f,import.meta.url),'utf8')])));
 for(const width of[390,1280]){const browser=await engine.launch({headless:true}),page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));let row={id:product,name:'=Testprodukt',revision:null,counted_units:null,minimum_units:null,target_units:null,counted_at:null};
 await page.route('https://pos-operations.test/**',async route=>{const u=new URL(route.request().url());const name=u.pathname.split('/').at(-1);if(files[name])return route.fulfill({contentType:name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript',body:files[name]});if(u.pathname==='/api/v1/bootstrap'){assert.equal(route.request().headers().authorization,'Bearer pos-fixture');return route.fulfill({json:{restaurants:[{id:restaurant,name:'Testbetrieb'}]}});}if(u.pathname==='/api/v1/pos-inventory'){if(route.request().method()==='GET')return route.fulfill({json:{restaurantId:restaurant,rows:[row],manualCounts:true}});const c=route.request().postDataJSON();row={...row,revision:c.expectedRevision+1,counted_units:c.countedUnits,minimum_units:c.minimumUnits,target_units:c.targetUnits,counted_at:'2026-11-07T09:00:00Z'};return route.fulfill({json:{requestId:c.requestId,productId:product,revision:row.revision}});}return route.abort();});
 try{await page.goto('https://pos-operations.test/pos/operations.html');await page.evaluate(()=>{localStorage.setItem('bringness-pos-token','pos-fixture');localStorage.setItem('bringness-shop-token','untouched-shop');window.print=()=>{window.testPrintCalls=(window.testPrintCalls||0)+1;};});await page.getByRole('button',{name:'Betriebe und Zählstände laden',exact:true}).click();await page.locator('[name=countedUnits]').fill('2');await page.locator('[name=minimumUnits]').fill('3');await page.locator('[name=targetUnits]').fill('8');await page.getByRole('button',{name:'Zählstand speichern',exact:true}).click();await page.locator('#status').filter({hasText:'Zählstand gespeichert'}).waitFor();assert.match(await page.locator('#inventory').innerText(),/Mindestbestand erreicht/);await page.locator('#scan').fill('SCANNER-123');await page.locator('#scan').press('Enter');assert.match(await page.locator('#scan-result').textContent(),/Code empfangen: SCANNER-123/);await page.locator('#paper-confirm').check();assert.match(await page.locator('#print-result').textContent(),/Noch kein/);await page.getByRole('button',{name:'Testdruck öffnen',exact:true}).click();assert.equal(await page.evaluate(()=>testPrintCalls),1);assert.match(await page.locator('#print-result').textContent(),/Druckdialog geöffnet/);await page.locator('#paper-confirm').check();assert.match(await page.locator('#print-result').textContent(),/durch Nutzer bestätigt/);assert.equal(await page.evaluate(()=>localStorage.getItem('bringness-shop-token')),'untouched-shop');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pos-operations-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}assert.deepEqual(errors,[]);
 }finally{await browser.close();}}
});


test('public POS contact card fits phones and downloads the advertised contact without an account',async()=>{
 const document=await readFile(new URL('../apps/web/public/vorfuehrung/kontakt.html',import.meta.url),'utf8');
 const browser=await engine.launch({headless:true});
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true}),requests=[];
  await page.route('https://pos-contact.test/**',route=>{requests.push(route.request().url());return route.fulfill({contentType:'text/html',body:document})});
  await page.goto('https://pos-contact.test/vorfuehrung/kontakt.html');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await page.locator('a[href="tel:+491787256201"]').count(),1);
  assert.equal(await page.locator('a[href="mailto:info@bringness.de"]').count(),1);
  const download=page.waitForEvent('download');await page.getByRole('link',{name:'Kontakt speichern',exact:true}).click();
  const file=await download,contact=await readFile(await file.path(),'utf8');
  assert.equal(file.suggestedFilename(),'Bringness_POS_Kontakt.vcf');
  assert.match(contact,/TEL;TYPE=CELL,WORK:\+491787256201/);assert.match(contact,/Lübecker Str\. 1/);assert.match(contact,/Postfach 21 02 66/);
  assert.equal(await page.locator('img.qr').evaluate(el=>el.complete&&el.naturalWidth>0),true);
  assert.equal(requests.length,1,'card and contact require no remote assets, APIs or authentication');
  if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pos-contact-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}
  await page.close();
 }}finally{await browser.close()}
});

test('merchant categories open exclusively on touch and keyboard while preserving selected products',async()=>{
 const trade=await readFile(new URL('../apps/web/public/pos/trade.js',import.meta.url),'utf8');
 const css=await readFile(new URL('../apps/web/public/pos/trade.css',import.meta.url),'utf8');
 const products=[{id:product,restaurantId:restaurant,categoryId:'food',name:'Testbrot'},{id:'water',restaurantId:restaurant,categoryId:'drinks',name:'Testwasser'},{id:'old',restaurantId:restaurant,name:'Ohne Zuordnung'}];
 const bootstrap={products,categories:[{id:'food',restaurantId:restaurant,name:'Speisen'},{id:'drinks',restaurantId:restaurant,name:'Getränke'}]};
 for(const width of [390,1280]){
  const browser=await engine.launch({headless:true}),page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://trade.test/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/pos/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><select id="restaurant"><option value="'+restaurant+'">Testbetrieb</option></select><div id="moduleBody"></div><script>var data='+JSON.stringify(bootstrap)+';var token="fixture";var $=id=>document.getElementById(id);var esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(\'"\',"&quot;");'+api+'</script><script src="/trade.js"></script><script>renderTradeModule()</script>'});
   if(path==='/trade.js')return route.fulfill({contentType:'text/javascript',body:trade});
   if(path==='/api/v1/trade/settings')return route.fulfill({json:{enabled:true}});
   if(path==='/api/v1/trade/prices')return route.fulfill({json:{tiers:products.map(p=>({product_id:p.id,min_qty:1,price_cents:250}))}});
   return route.abort();
  });
  try{
   await page.goto('https://trade.test/pos/');await page.locator('.trade-category').first().waitFor();
   assert.equal(await page.locator('.trade-category[open]').count(),0);assert.equal(await page.locator('[data-add]').first().isVisible(),false);
   await page.getByText('Speisen (1)',{exact:true}).click();await page.locator('[data-add]').first().waitFor();await page.locator('[data-add]').first().click();
   const total=await page.locator('#tradeTotal').textContent();assert.match(total,/2,50/);
   await page.getByText('Getränke (1)',{exact:true}).click();assert.equal(await page.locator('.trade-category[open]').count(),1);assert.equal(await page.locator('[data-add]').first().isVisible(),false);
   await page.getByText('Getränke (1)',{exact:true}).press('Enter');assert.equal(await page.locator('.trade-category[open]').count(),0);
   await page.locator('#tradeSearch').fill('Testwasser');assert.equal(await page.locator('.trade-category').count(),1);
   await page.getByText('Getränke (1)',{exact:true}).click();assert(await page.locator('[data-add="water"]').isVisible());
   await page.locator('#tradeSearch').fill('nichts');assert.match(await page.locator('#tradeProducts').textContent(),/Keine passenden/);
   await page.locator('#tradeSearch').fill('');assert.equal(await page.locator('.trade-category').count(),3);assert.equal(await page.locator('#tradeTotal').textContent(),total);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  }finally{await browser.close();}
 }
});

// Dispatch actual browser submit events: currentTarget is cleared once dispatch
// ends. Calling an async .onsubmit with a hand-made event object hides this bug.
async function serviceAuthFixture(onApi,{fragment='',signedIn=false}={}){
 const browser=await engine.launch({headless:true}),page=await browser.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 if(signedIn)await page.addInitScript(()=>localStorage.setItem('bringness-waiter-token','synthetic-waiter-session'));
 const document=await readFile(new URL('../apps/web/public/service/index.html',import.meta.url),'utf8');
 const script=await readFile(new URL('../apps/web/public/service/app.js',import.meta.url),'utf8');
 await page.route('https://service-auth.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/service/')return route.fulfill({contentType:'text/html',body:document});
  if(path==='/service/app.js')return route.fulfill({contentType:'text/javascript',body:script});
  if(path==='/place-terminology-copy.js')return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../apps/web/public/place-terminology-copy.js',import.meta.url),'utf8')});
  if(path==='/personnel-report.js')return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../apps/web/public/personnel-report.js',import.meta.url),'utf8')});
  if(['/service/standby.js','/service/standby.css','/service/team.js','/service/team.css'].includes(path))return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await readFile(new URL('../apps/web/public'+path,import.meta.url),'utf8')});
  if(path.startsWith('/api/v1/'))return onApi(route,path.slice('/api/v1'.length));
  return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:''});
 });
 await page.goto('https://service-auth.test/service/'+fragment);return {browser,page,errors};
}
const serviceJson=(route,body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
test('hotel service uses room labels in headings, table details, basket and QR orders',async()=>{
 const f=await serviceAuthFixture(async(route,path)=>{
  if(path==='/waiter/bootstrap')return serviceJson(route,{employee:{id:product,restaurant_id:restaurant,restaurant_name:'Hotel',table_term:'Zimmer',table_term_plural:'Zimmer',stamp_pin_digits:4,duty_state:'working'},tables:[{id:restaurant,name:'Zimmer 101',area:'Stockwerk 1',open_total_cents:0}],products:[]});
  if(path==='/waiter/extras')return serviceJson(route,{extras:[]});
  if(path==='/waiter/qr-orders')return serviceJson(route,{orders:[{id:product,table_id:restaurant,table_name:'Zimmer 101',table_area:'Stockwerk 1',status:'open',total_cents:500,items:[]}]});
  if(path.startsWith('/waiter/tables/'))return serviceJson(route,{table:{id:restaurant,name:'Zimmer 101',area:'Stockwerk 1'},orders:[]});
  return serviceJson(route,{orders:[],tables:[],coworkers:[],requests:[],messages:[],swaps:[]});
 },{signedIn:true});
 try{
  await f.page.waitForSelector('[data-table]');assert.equal(await f.page.textContent('[data-place-text="Meine Tische"]'),'Meine Zimmer');assert.equal(await f.page.textContent('[data-table] strong'),'Stockwerk 1 · Zimmer 101');assert.match(await f.page.textContent('#qrOrders .row b'),/Stockwerk 1 · Zimmer 101/);
  await f.page.click('[data-table]');await f.page.waitForFunction(()=>document.querySelector('#tableName').textContent.includes('Zimmer 101'));assert.equal(await f.page.textContent('#selectedTable'),'Für Stockwerk 1 · Zimmer 101');assert(!await f.page.locator('#app').innerText().then(s=>s.includes('Tisch Zimmer')));assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close()}
});
for(const kind of ['password','pin'])test('Service auth: '+kind+' reset shows success after a delayed native submit',{timeout:45000},async()=>{
 const capability='a'.repeat(64),value=kind==='pin'?'5678':'NewServicePass2!',requests=[];let release,entered;
 const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
 const f=await serviceAuthFixture(async(route,path)=>{
  assert.equal(path,'/staff/reset');const body=route.request().postDataJSON();assert.equal(body.token,capability);
  if(body.inspect)return serviceJson(route,{kind});requests.push(body);entered();await gate;
  return serviceJson(route,{message:'Gespeichert. Du kannst dich jetzt anmelden.'});
 },{fragment:'#reset='+capability});
 try{
  await f.page.waitForFunction(()=>typeof document.querySelector('#resetForm').onsubmit==='function');
  assert.equal(await f.page.evaluate(()=>location.hash),'');
  await f.page.fill('#resetValue',value);await f.page.fill('#resetConfirm',value);
  await f.page.click('#resetForm button.primary');await started;
  assert.equal(await f.page.isDisabled('#resetForm button.primary'),true);assert.equal(await f.page.inputValue('#resetValue'),value);
  release();await f.page.waitForFunction(()=>document.querySelector('#resetForm').hidden&&document.querySelector('#resetMsg').textContent.includes('Gespeichert'));
  assert.equal(await f.page.inputValue('#resetValue'),'');assert.equal(await f.page.inputValue('#resetConfirm'),'');
  assert.equal(requests.length,1);assert.deepEqual(requests[0],{token:capability,value,confirm:value});
  await f.page.click('#reset a');assert.equal(await f.page.isVisible('#login'),true);assert.deepEqual(f.errors,[]);
 }finally{release();await f.browser.close();}
});
test('Service auth: rejected reset retains values and retries the original link',{timeout:45000},async()=>{
 const capability='b'.repeat(64),requests=[];
 const f=await serviceAuthFixture(async(route)=>{
  const body=route.request().postDataJSON();if(body.inspect)return serviceJson(route,{kind:'password'});requests.push(body);
  return requests.length===1?serviceJson(route,{error:'Bitte Passwort prüfen'},400):serviceJson(route,{message:'Gespeichert. Du kannst dich jetzt anmelden.'});
 },{fragment:'#reset='+capability});
 try{
  await f.page.waitForFunction(()=>typeof document.querySelector('#resetForm').onsubmit==='function');
  await f.page.fill('#resetValue','ServicePass2!');await f.page.fill('#resetConfirm','ServicePass2!');await f.page.click('#resetForm button.primary');
  await f.page.waitForFunction(()=>document.querySelector('#resetMsg').textContent==='Bitte Passwort prüfen'&&!document.querySelector('#resetForm button.primary').disabled);
  assert.equal(await f.page.inputValue('#resetValue'),'ServicePass2!');assert.equal(await f.page.isVisible('#resetForm'),true);
  await f.page.click('#resetForm button.primary');await f.page.waitForFunction(()=>document.querySelector('#resetForm').hidden);
  assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});
test('Service auth: two-step activation clears fields and offers login after a native submit',{timeout:45000},async()=>{
 let confirmed=0;
 const f=await serviceAuthFixture(async(route,path)=>{
  if(path==='/staff/invitation')return serviceJson(route,{state:'pending'});
  assert.equal(path,'/staff/confirm');confirmed++;return serviceJson(route,{message:'Zugang eingerichtet.'});
 },{fragment:'#activate='+'c'.repeat(64)});
 try{
  await f.page.waitForFunction(()=>!document.querySelector('#activationSubmit').disabled);
  await f.page.fill('#activationName','Synthetic Waiter');await f.page.fill('#activationPassword','ServicePass1!');await f.page.fill('#activationPasswordConfirm','ServicePass1!');
  await f.page.click('#activationSubmit');await f.page.waitForFunction(()=>!document.querySelector('#stampStep').hidden);
  await f.page.fill('#activationPin','1234');await f.page.fill('#activationPinConfirm','1234');await f.page.click('#activationSubmit');
  await f.page.waitForFunction(()=>document.querySelector('#activationForm').hidden);
  assert.equal(await f.page.textContent('#activationMessage'),'Zugang eingerichtet.');assert.equal(await f.page.inputValue('#activationPassword'),'');
  assert.equal(await f.page.isVisible('#activationMessage + a'),true);assert.equal(confirmed,1);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});
test('Service auth: required password change clears fields and reloads service after native submit',{timeout:45000},async()=>{
 let changed=false,changes=0;
 const f=await serviceAuthFixture(async(route,path)=>{
  if(path==='/profile/password'){changes++;changed=true;return serviceJson(route,{message:'Passwort geändert.'});}
  if(path==='/waiter/bootstrap')return changed?serviceJson(route,{employee:{id:product,restaurant_id:restaurant,restaurant_name:'Synthetic restaurant',stamp_pin_digits:4,duty_state:'working'},tables:[],products:[]}):serviceJson(route,{error:'Bitte Passwort ändern'},428);
  return serviceJson(route,path==='/waiter/extras'?{extras:[]}:{orders:[]});
 },{signedIn:true});
 try{
  await f.page.waitForFunction(()=>!document.querySelector('#passwordBox').hidden);
  await f.page.fill('#oldPassword','OldServicePass1!');await f.page.fill('#newPassword','NewServicePass2!');await f.page.click('#passwordForm button.primary');
  await f.page.waitForFunction(()=>!document.querySelector('#app').hidden);
  assert.equal(await f.page.inputValue('#oldPassword'),'');assert.equal(await f.page.inputValue('#newPassword'),'');
  assert.equal(await f.page.textContent('#passwordMsg'),'');assert.equal(changes,1);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('Service standby: white countdown, private alarm and automatic POS-duty transitions', {timeout:60000},async()=>{
 let onDuty=false;const calls=[],start=Date.now()+3600000;
 const shift={id:'11111111-1111-4111-8111-111111111119',starts_at:new Date(start).toISOString(),ends_at:new Date(start+3600000).toISOString(),coverage_state:'planned'};
 const boot=()=>({serverTime:new Date().toISOString(),employee:{id:product,restaurant_id:restaurant,restaurant_name:'Synthetic restaurant',stamp_pin_digits:4,duty_state:onDuty?'working':'off'},tables:[],products:[]});
 const f=await serviceAuthFixture(async(route,path)=>{
  calls.push({path,method:route.request().method()});
  if(path==='/waiter/bootstrap')return serviceJson(route,boot());
  if(path==='/waiter/duty')return serviceJson(route,{shifts:[shift],absences:[]});
  if(path.startsWith('/waiter/alerts'))return serviceJson(route,{orders:[],dutyState:onDuty?'working':'off',serverTime:new Date().toISOString()});
  return serviceJson(route,path==='/waiter/extras'?{extras:[]}:{orders:[]});
 },{signedIn:true});
 try{
  await f.page.waitForFunction(()=>!document.querySelector('#standby').hidden&&document.querySelector('#nextShiftDate').textContent);
  assert.equal(await f.page.isVisible('#app'),false);assert.equal(await f.page.isVisible('#serviceMore'),true);assert.equal(await f.page.textContent('#dutyState'),'Offline');
  assert(!calls.some(c=>['/waiter/extras','/waiter/qr-orders'].includes(c.path)));
  for(const width of [390,1280]){
   await f.page.setViewportSize({width,height:844});
   assert.equal(await f.page.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(255, 255, 255)');
   assert(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await f.page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/service-standby-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}
  }
  await f.page.setViewportSize({width:390,height:844});await f.page.click('#shiftAlarm summary');await f.page.selectOption('#alarmMinutes','30');await f.page.click('#armShiftAlarm');
  assert.match(await f.page.textContent('#shiftAlarmStatus'),/aktiviert: 30 Minuten/);
  const [download]=await Promise.all([f.page.waitForEvent('download'),f.page.click('#exportShiftAlarm')]);
  const stream=await download.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const calendar=Buffer.concat(chunks).toString('utf8');assert.match(calendar,/BEGIN:VALARM/);assert.match(calendar,/TRIGGER:-PT30M/);
  await f.page.evaluate(({shift,boot,start})=>window.bnWaiterStandby.update({...boot,serverTime:new Date(start+1000).toISOString()},[shift]),{shift,boot:boot(),start});
  assert.equal(await f.page.textContent('#shiftCountdown'),'00:00:00');assert.equal(await f.page.isDisabled('#exportShiftAlarm'),true);assert.equal(await f.page.isVisible('#app'),false);
  // Only the server state changed by onsite stamping can open the workplace.
  onDuty=true;await f.page.waitForFunction(()=>!document.querySelector('#app').hidden,{},{timeout:15000});
  assert.equal(await f.page.textContent('#dutyState'),'Online');assert.equal(await f.page.isVisible('#standby'),false);
  onDuty=false;await f.page.waitForFunction(()=>!document.querySelector('#standby').hidden,{},{timeout:15000});
  assert.equal(await f.page.isVisible('#app'),false);assert.equal(await f.page.textContent('#dutyState'),'Offline');
  await f.page.click('#serviceMore > summary');assert.equal(await f.page.locator('#serviceMore').getAttribute('open'),'');
  await f.page.evaluate(()=>load());assert.equal(await f.page.locator('#serviceMore').getAttribute('open'),'');
  assert(!calls.some(c=>c.method!=='GET'));assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('Service tables: repeated numbers identify the area in groups, basket, details and QR orders',{timeout:45000},async()=>{
 const terrace='11111111-1111-4111-8111-111111111111',inside='22222222-2222-4222-8222-222222222222',bar='33333333-3333-4333-8333-333333333333',terrace2='44444444-4444-4444-8444-444444444444';
 const tables=[{id:terrace,name:'1',area:'Terrasse',open_total_cents:1345},{id:inside,name:'1',area:'Innen',open_total_cents:0},{id:bar,name:'1',area:'Bar',open_total_cents:0},{id:terrace2,name:'Tisch 2',area:'Terrasse',open_total_cents:0}];const visits=[];
 const f=await serviceAuthFixture(async(route,path)=>{
  if(path==='/waiter/bootstrap')return serviceJson(route,{employee:{id:product,restaurant_id:restaurant,restaurant_name:'Fixture',duty_state:'working',stamp_pin_digits:4},tables,products:[{id:product,name:'Suppe',price_cents:500}]});
  if(path==='/waiter/extras')return serviceJson(route,{extras:[]});
  if(path==='/waiter/qr-orders')return serviceJson(route,{orders:[{id:'qr-fixture',table_id:bar,table_name:'1',status:'open',total_cents:100,items:[]}]});
  if(path.startsWith('/waiter/tables/')){const id=path.split('/').at(-1);visits.push(id);return serviceJson(route,{table:{id,name:'1'},orders:[]});}
  return serviceJson(route,{orders:[]});
 },{signedIn:true});
 try{
  await f.page.locator('[data-table="'+bar+'"]').waitFor();assert.deepEqual(await f.page.locator('.table-area-title').allTextContents(),['Terrasse','Innen','Bar']);
  for(const [id,area]of [[terrace,'Terrasse'],[inside,'Innen'],[bar,'Bar']])assert.equal(await f.page.locator('[data-table="'+id+'"] strong').textContent(),area+' · Tisch 1');
  assert.equal(await f.page.locator('[data-table="'+terrace2+'"] strong').textContent(),'Terrasse · Tisch 2');
  for(const width of [390,1280]){await f.page.setViewportSize({width,height:844});await f.page.locator('#tables').scrollIntoViewIfNeeded();assert(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await f.page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/waiter-table-areas-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}}
  await f.page.locator('[data-step="1"]').click();await f.page.locator('[data-table="'+bar+'"]').click();await f.page.waitForFunction(()=>document.querySelector('#tableName').textContent==='Bar · Tisch 1');
  assert.equal(visits[0],bar);assert.equal(await f.page.textContent('#selectedTable'),'Für Bar · Tisch 1');assert.equal(await f.page.locator('#qrOrders .row b').first().textContent(),'Bar · Tisch 1');assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('automatic roster requires explicit publication, preserves command after lost reply and exposes once/weekly edits',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage(),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 const root=new URL('../apps/web/public/pos/',import.meta.url),assets={};for(const name of ['roster-auto.html','roster-auto.js','roster-auto.css'])assets[name]=await readFile(new URL(name,root),'utf8');
 const employee='66666666-6666-4666-8666-666666666666',draftId='77777777-7777-4777-8777-777777777777';const state={actorId:'55555555-5555-4555-8555-555555555555',restaurantId:restaurant,week:'2099-11-16',version:0,policy:{enabled:false,timezone:'Europe/Berlin',needs:[],profiles:[]},people:[{id:employee,display_name:'Testmitarbeiter',role:'waiter',active:true}],drafts:[],patterns:[],published:[]};let lose=true,published=0;
 const slot={key:'synthetic-demand',employeeId:employee,startsAt:'2099-11-16T08:00:00Z',endsAt:'2099-11-16T16:00:00Z',role:'waiter',skills:[]};
 await page.addInitScript(()=>localStorage.setItem('bringness-pos-token','synthetic-owner'));
 await page.route('https://roster.test/**',async route=>{const path=new URL(route.request().url()).pathname;if(path.startsWith('/pos/')){const name=path.split('/').at(-1);return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body:assets[name]||''});}if(path==='/api/v1/roster-auto'){if(route.request().method()==='GET')return route.fulfill({json:state});const b=route.request().postDataJSON();writes.push(b);if(b.action==='settings'){state.version=1;state.policy=b.policy;state.drafts=[{id:draftId,state:'draft',revision:1,settings_version:1,payload:{slots:[slot],issues:[],openCount:0}}];if(lose){lose=false;return route.abort('failed');}}if(b.action==='draft-slot'){slot.manual=true;slot.startsAt=b.date+'T09:00:00Z';state.drafts[0].revision++;}if(b.action==='publish'){published++;state.drafts[0].state='published';state.published=[{id:product,employee_id:employee,starts_at:slot.startsAt,ends_at:slot.endsAt,manual_lock:true,planner_revision:1}];}return route.fulfill({json:{requestId:b.requestId,action:b.action,published:1,open:0}});}return route.abort();});
 try{
  await page.goto('https://roster.test/pos/roster-auto.html?restaurantId='+restaurant);await page.locator('#workset').waitFor();assert.equal(writes.length,0);assert.equal(published,0);
  await page.locator('#settings > summary').click();await page.check('#enabled');await page.click('#addNeed');await page.locator('[data-profile] summary').click();await page.check('[data-enabled]');await page.click('[data-add-window]');await page.click('#savePolicy');await page.waitForFunction(()=>!document.querySelector('#retry').hidden&&!window.rosterLeaveState().busy);assert.equal(published,0);
  await page.reload();await page.locator('#retry').waitFor();await page.click('#retry');await page.waitForFunction(()=>!window.rosterLeaveState().pending&&!window.rosterLeaveState().busy);assert.deepEqual(writes[0],writes[1]);assert.equal(published,0);
  for(const width of [390,1280]){await page.setViewportSize({width,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/auto-roster-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}}
  await page.locator('#proposal details summary').click();await page.locator('#proposal [name=start]').fill('10:00');await page.locator('#proposal [name=repeat]').selectOption('weekly');assert(await page.evaluate(()=>window.rosterLeaveState().dirty));await page.locator('#proposal button[type=submit]').click();await page.waitForFunction(()=>!window.rosterLeaveState().busy&&!window.rosterLeaveState().dirty);assert.equal(writes.at(-1).repeat,'weekly');assert.equal(published,0);
  await page.click('#publish');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Vorschlag freigegeben'));assert.equal(published,1);assert.match(await page.textContent('#published'),/geschützt/);assert.equal(writes.at(-1).action,'publish');assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('quiet waiter tasks stay collapsed, retry a lost help request and keep swaps under off-duty More',async()=>{
 const employee='88888888-8888-4888-8888-888888888888',peer='99999999-9999-4999-8999-999999999999',table=restaurant,message='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ownShift='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',peerShift='cccccccc-cccc-4ccc-8ccc-cccccccccccc';let onDuty=true,lost=true;const writes=[],dialogs=[];
 const state={restaurantId:restaurant,employeeId:employee,tables:[{id:table,name:'1',area:'Terrasse'}],coworkers:[{id:peer,display_name:'Kollege'}],requests:[],messages:[{id:message,table_name:'1',table_area:'Terrasse',body:'Rückfrage zur Beilage'}],orders:[{id:product,table_id:table,status:'ready',table_name:'1',table_area:'Terrasse'}]};
 const f=await serviceAuthFixture(async(route,path)=>{
  if(path==='/waiter/bootstrap')return serviceJson(route,{employee:{id:employee,restaurant_id:restaurant,restaurant_name:'Fixture',duty_state:onDuty?'working':'off',stamp_pin_digits:4},tables:onDuty?state.tables:[],products:[]});
  if(path==='/service-team'){const u=new URL(route.request().url());if(route.request().method()==='GET'){if(u.searchParams.get('mode')==='work')return serviceJson(route,state);return serviceJson(route,{restaurantId:restaurant,employeeId:employee,coworkers:[{id:peer,display_name:'Kollege'}],swaps:[],schedules:[{id:ownShift,employee_id:employee,starts_at:'2099-01-05T08:00Z',ends_at:'2099-01-05T16:00Z'},...u.searchParams.get('peerId')?[{id:peerShift,employee_id:peer,starts_at:'2099-01-06T08:00Z',ends_at:'2099-01-06T16:00Z'}]:[]]});}const b=route.request().postDataJSON();writes.push(b);if(b.action==='message-read')state.messages=[];if(b.action==='order-task-done')state.orders=[];if(b.action==='help'&&lost){lost=false;return route.abort('failed');}return serviceJson(route,{requestId:b.requestId,action:b.action});}
  if(path.startsWith('/waiter/tables/'))return serviceJson(route,{table:{id:table,name:'1'},orders:[]});
  if(path==='/waiter/duty')return serviceJson(route,{shifts:[],absences:[]});
  if(path.startsWith('/personnel/my-report'))return serviceJson(route,{month:'2026-11',totals:[],shifts:[],generatedAt:new Date().toISOString()});
  if(path==='/waiter/extras')return serviceJson(route,{extras:[]});return serviceJson(route,{orders:[],serverTime:new Date().toISOString()});
 },{signedIn:true});f.page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});
 try{
  await f.page.waitForFunction(()=>document.querySelector('#teamTaskCount').textContent==='2');assert.equal(await f.page.locator('#serviceTasks').getAttribute('open'),null);assert.equal(writes.length,0);
  for(const width of [390,1280]){await f.page.setViewportSize({width,height:844});assert(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await f.page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/waiter-team-collapsed-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}}
  await f.page.locator('#serviceTasks > summary').click();assert.match(await f.page.textContent('#teamWorkList'),/Terrasse · Tisch 1/);await f.page.locator('[data-team-action="message-read"]').click();await f.page.waitForFunction(()=>document.querySelector('#teamTaskCount').textContent==='1');assert.equal(writes[0].action,'message-read');
  await f.page.locator('[data-team-open]').click();await f.page.locator('#tableTeam > summary').click();await f.page.locator('#teamTableForm textarea').fill('Bitte beim Abräumen helfen');await f.page.locator('#teamTableForm button[type=submit]').click();await f.page.locator('#teamWorkRetry').waitFor();await f.page.reload();await f.page.locator('#serviceTasks > summary').click();await f.page.locator('#teamWorkRetry').click();await f.page.waitForFunction(()=>document.querySelector('#teamWorkRetry').hidden);assert.equal(writes.length,3);assert.deepEqual(writes[1],writes[2]);await f.page.locator('[data-team-action=order-task-done]').click();await f.page.waitForFunction(()=>document.querySelector('#serviceTasks').hidden);assert.equal(await f.page.evaluate(id=>seenQr.has(id),product),true,'task acknowledgement uses the existing QR read/signal state');
  onDuty=false;await f.page.evaluate(()=>load());await f.page.locator('#standby').waitFor();assert.equal(await f.page.locator('#serviceTasks').isVisible(),false);assert.equal(await f.page.locator('#tableTeam').isVisible(),false);await f.page.locator('#serviceMore > summary').click();await f.page.locator('#myTimes > summary').click();await f.page.locator('#teamSwaps > summary').click();await f.page.locator('#teamSwapForm [name=peerId]').selectOption(peer);await f.page.waitForFunction(()=>document.querySelector('#teamSwapForm [name=targetScheduleId]').options.length===1);await f.page.locator('#teamSwapForm button[type=submit]').click();await f.page.waitForFunction(()=>document.querySelector('#teamSwapNotice').textContent.includes('Erst nach Zustimmung'));assert.equal(writes.at(-1).action,'swap-create');assert.equal(writes.at(-1).mode,'swaps');assert.deepEqual(dialogs,[]);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('kitchen service questions and owner swap approval remain explicit and compact',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage(),errors=[],posts=[];page.on('pageerror',e=>errors.push(e.message));const source=await readFile(new URL('../apps/web/public/pos/service-team.js',import.meta.url),'utf8'),css=await readFile(new URL('../apps/web/public/pos/service-team.css',import.meta.url),'utf8');let approved=false;
 const owner='dddddddd-dddd-4ddd-8ddd-dddddddddddd',swap='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',snapshot={id:swap,from_name:'Anna',target_name:'Mehmet',from_start:'2099-01-05T08:00Z',from_end:'2099-01-05T16:00Z',target_start:'2099-01-06T08:00Z',target_end:'2099-01-06T16:00Z',state:'consented',revision:2};
 await page.addInitScript(()=>localStorage.setItem('bringness-pos-token','fixture-owner'));
 await page.route('https://team-pos.test/**',async route=>{const path=new URL(route.request().url()).pathname;if(path==='/pos/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px system-ui;margin:12px}*{box-sizing:border-box}article{max-width:650px}textarea{width:100%}details{padding:12px;border:1px solid #ddd}</style><select id="restaurant"><option value="'+restaurant+'">Fixture</option></select><div id="area"><article data-team-order="'+product+'"><div class="kitchenfoot">Terrasse · Tisch 1</div></article></div><link rel="stylesheet" href="/team.css"><script src="/team.js"></script><script>bnTeamPos.mountKitchen(document.getElementById("area"),"'+restaurant+'",[{id:"'+product+'",table_id:"'+restaurant+'",status:"preparing",qr_service_mode:"restaurant"}]);bnTeamPos.mountSwaps(document.getElementById("area"),"'+restaurant+'");</script>'});if(path==='/team.js')return route.fulfill({contentType:'text/javascript',body:source});if(path==='/team.css')return route.fulfill({contentType:'text/css',body:css});if(path==='/api/v1/service-team'){if(route.request().method()==='GET')return serviceJson(route,{restaurantId:restaurant,userId:owner,messages:[{order_id:product,body:'Rückfrage',read_at:'2026-11-12T10:00Z',read_name:'Anna'}],swaps:[{...snapshot,state:approved?'approved':'consented'}]});const b=route.request().postDataJSON();posts.push(b);if(b.action==='swap-approve')approved=true;return serviceJson(route,{requestId:b.requestId,action:b.action});}return route.abort();});
 try{
  await page.goto('https://team-pos.test/pos/');assert.equal(posts.length,0);assert.equal(await page.locator('[data-team-kitchen]').getAttribute('open'),null);assert.equal(await page.locator('#serviceSwapRequests').getAttribute('open'),null);await page.locator('[data-team-kitchen] > summary').click();await page.locator('[data-team-delivery]').filter({hasText:'Gesehen von Anna'}).waitFor();await page.locator('textarea').fill('Rückfrage zur Beilage');await page.locator('[data-team-kitchen-form] button[type=submit]').click();await page.waitForFunction(()=>document.querySelector('textarea').value==='');assert.equal(posts[0].action,'message-create');await page.locator('#serviceSwapRequests > summary').click();await page.locator('[data-swap-action=swap-approve]').click();await page.waitForFunction(()=>document.querySelector('#serviceSwapBody').textContent.includes('Freigegeben'));assert.equal(posts[1].action,'swap-approve');assert.equal(posts[1].revision,2);
  for(const width of [390,1280]){await page.setViewportSize({width,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/team-pos-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}}assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('waiter Pfand is visible and an uncertain order retains its original quote after reload',async()=>{
 const employee='33333333-3333-4333-8333-333333333333',extra='44444444-4444-4444-8444-444444444444';let amount=50,price=500,lost=true;const requests=[];
 const f=await serviceAuthFixture(async(route,path)=>{
  if(path==='/waiter/bootstrap')return serviceJson(route,{employee:{id:employee,restaurant_id:restaurant,restaurant_name:'Fixture',duty_state:'working',stamp_pin_digits:4},tables:[{id:restaurant,name:'1',area:'Terrasse'}],products:[{id:product,name:'Getränk',price_cents:price,deposit_cents:amount}]});
  if(path==='/waiter/extras')return serviceJson(route,{extras:[{id:extra,product_id:product,name:'Extra',price_cents:100}]});
  if(path.startsWith('/waiter/tables/'))return serviceJson(route,{table:{id:restaurant,name:'1'},orders:[]});
  if(path==='/waiter/order-v2'){requests.push(route.request().postDataJSON());if(lost)return route.abort('failed');return serviceJson(route,{orderId:product,totalCents:1300});}
  return serviceJson(route,{orders:[]});
 },{signedIn:true});
 try{
  await f.page.locator('[data-step="1"]').waitFor();assert.match(await f.page.textContent('.product .price'),/zzgl.*0,50.*Pfand/);await f.page.locator('[data-step="1"]').click();await f.page.locator('[data-step="1"]').click();await f.page.locator('[data-options]').click();await f.page.locator('#extraOptions input').check();await f.page.locator('#saveProductOptions').click();await f.page.locator('[data-table]').click();await f.page.waitForFunction(()=>document.querySelector('#total').textContent.includes('13,00'));assert.match(await f.page.textContent('#waiterDepositTotal'),/1,00/);
  for(const width of [390,1280]){await f.page.setViewportSize({width,height:844});assert(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await f.page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/waiter-pfand-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}}
  await f.page.locator('#send').click();await f.page.waitForFunction(()=>document.querySelector('#message').textContent.includes('unbestätigt'));assert.equal(requests[0].depositCents,100);assert.equal(requests[0].expectedTotalCents,1300);amount=75;price=900;await f.page.reload();await f.page.waitForFunction(()=>!document.querySelector('#send').disabled);assert.match(await f.page.textContent('#total'),/13,00/);assert.match(await f.page.textContent('#waiterDepositTotal'),/1,00/);lost=false;await f.page.locator('#send').click();await f.page.waitForFunction(()=>document.querySelector('#message').textContent==='An Küche gesendet.');assert.deepEqual(requests[0],requests[1]);await f.page.locator('#waiterDepositSummary').waitFor({state:'hidden'});assert.equal(await f.page.locator('#waiterDepositSummary').isVisible(),false);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('merchant percentage mode excludes Pfand and the owner choice survives reload',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage(),errors=[],paid=[];let mode='quantity',version=1;page.on('pageerror',e=>errors.push(e.message));
 const sources={};for(const file of ['sale-tools','deposit','trade'])sources[file]=await readFile(new URL('../apps/web/public/pos/'+file+'.js',import.meta.url),'utf8');
 await page.route('https://trade-mode.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/pos/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/trade.css"><style>body{font:16px system-ui;margin:12px}*{box-sizing:border-box}[hidden]{display:none!important}</style><select id="restaurant"><option value="'+restaurant+'">Fixture</option></select><div id="moduleBody"></div><script>var token="synthetic",data={products:[{id:"'+product+'",name:"Getränk",price:10,restaurantId:"'+restaurant+'"}]};var $=id=>document.getElementById(id),esc=x=>String(x);'+api+';window.ensurePersonnelAccess=async()=>true;window.bnMountCustomerDelivery=()=>({check:async()=>{},merchantRecipient:()=>({merchantId:"'+product+'"})});</script><script src="/deposit.js"></script><script src="/sale-tools.js"></script><script src="/trade.js"></script><script>renderTradeModule();</script>'});
  if(path==='/trade.css')return route.fulfill({contentType:'text/css',body:await readFile(new URL('../apps/web/public/pos/trade.css',import.meta.url),'utf8')});
  if(path.endsWith('.js'))return route.fulfill({contentType:'text/javascript',body:sources[path.slice(1,-3)]||''});
  if(path==='/api/v1/trade/settings'){if(route.request().method()==='PUT'){const b=route.request().postDataJSON();assert.equal(b.version,version);mode=b.discountMode;version++;}return serviceJson(route,{enabled:true,discountMode:mode,version});}
  if(path==='/api/v1/trade/prices')return serviceJson(route,{tiers:[{product_id:product,min_qty:5,price_cents:800}]});
  if(path==='/api/v1/deposit/rules')return serviceJson(route,{rules:[{product_id:product,amount_cents:25,units:2,label:'Flasche',tax_rate:19}]});
  if(path.startsWith('/api/v1/receipts/'))return serviceJson(route,{error:'Synthetic unavailable invoice preview'},503);
  if(path==='/api/v1/orders/checkout'){const b=route.request().postDataJSON();paid.push(b);return serviceJson(route,{requestKey:b.requestKey,restaurantId:restaurant,status:'paid',receiptId:product,receiptNumber:'SYNTHETIC',totalCents:b.payments[0].amountCents});}
  return serviceJson(route,{invoices:[]});
 });
 try{
  await page.goto('https://trade-mode.test/pos/');await page.locator('#tradeProducts .trade-category > summary').click();await page.locator('#tradePriceSettings > summary').click();await page.locator('#tradeDiscountMode').check();await page.waitForFunction(()=>document.querySelector('#tradeDiscountStatus').textContent.includes('gespeichert'));await page.locator('[data-addqty]').fill('5');await page.locator('[data-add]').click();await page.waitForFunction(()=>document.querySelector('#tradeTotal').textContent.includes('52,50'));assert.equal(await page.locator('[data-kind] option').count(),1);assert.equal(await page.locator('#tradePriceEditor').isVisible(),false);assert.equal(await page.locator('[data-kind]').isVisible(),false);await page.locator('[data-value]').fill('10');await page.waitForFunction(()=>document.querySelector('#tradeTotal').textContent.includes('47,50'));for(const width of [390,1280]){await page.setViewportSize({width,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/trade-inline-switch-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}}await page.locator('.trade-recipient > summary').click();for(const [k,v]of Object.entries({name:'Synthetic',street:'Example 1',postalCode:'10115',city:'Berlin'}))await page.locator('#trade-'+k).fill(v);await page.locator('#tradePay').click();await page.waitForFunction(()=>document.querySelector('#tradeStatus').textContent.includes('SYNTHETIC'));assert.equal(paid[0].discount.value,1000);assert.equal(paid[0].payments[0].amountCents,4750);assert.equal(paid[0].tradeDiscountMode,'percent');
  await page.locator('#tradeDiscountMode').uncheck();await page.waitForFunction(()=>!document.querySelector('#tradeDiscountMode').disabled);assert.equal(mode,'quantity');await page.reload();await page.waitForFunction(()=>document.querySelector('#tradeModeLabel')?.textContent.includes('Mengenrabatt'));assert.equal(mode,'quantity');await page.locator('#tradeProducts .trade-category > summary').click();await page.locator('[data-addqty]').fill('5');await page.locator('[data-add]').click();await page.waitForFunction(()=>document.querySelector('#tradeTotal').textContent.includes('42,50'));await page.evaluate(rid=>renderTradeSettings(rid),restaurant);assert.equal(await page.locator('#tradeDiscountMode').count(),1,'only the sales switch exists; settings have no duplicate');assert.equal(await page.locator('#tradeEnabled').count(),1);assert.equal(await page.locator('#tradeEnabled').isChecked(),true);assert.equal(await page.locator('#tradeToggleSave').count(),0,'activation is saved by the existing switch');assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('direct extras and partial cash payments survive native dialog interaction and lost replies',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage(),requests=[],committed=new Set(),errors=[];
 const extras=await readFile(new URL('../apps/web/public/pos/direct-extras.js',import.meta.url),'utf8'),partial=await readFile(new URL('../apps/web/public/pos/partial-payments.js',import.meta.url),'utf8');
 const extra='33333333-3333-4333-8333-333333333333';page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('https://partial.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/pos/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><select id="restaurant"><option value="'+restaurant+'">Fixture</option></select><div id="cart"></div><button id="partial">Teilzahlung</button><script>var token="fixture",cart=[{id:"'+product+'",name:"Pizza",price:10,qty:2}];function euro(n){return n+" cents"};function renderCart(){document.getElementById("cart").replaceChildren()};async function renderTableDashboard(){};'+api+'</script><script src="/extras.js"></script><script src="/partial.js"></script><script>renderCart();document.getElementById("partial").onclick=()=>bnOpenPartialTable("'+restaurant+'");</script>'});
  if(path==='/extras.js')return route.fulfill({contentType:'text/javascript',body:extras});if(path==='/partial.js')return route.fulfill({contentType:'text/javascript',body:partial});
  if(path==='/api/v1/pos/extras')return route.fulfill({json:{extras:[{id:extra,product_id:product,name:'Käse',price_cents:150}]}});
  if(path==='/api/v1/tables/partial'){
   if(route.request().method()==='GET')return route.fulfill({json:{remainingCents:1200,lines:[{id:product,product_name_snapshot:'Pizza',unit_price_cents:400,remainingCents:1200}],confirmations:[]}});
   const body=route.request().postDataJSON();requests.push(body);if(!committed.has(body.requestKey)){committed.add(body.requestKey);return route.abort('failed');}
   return route.fulfill({json:{requestKey:body.requestKey,tableId:restaurant,method:'cash',amountCents:333,remainingCents:867}});
  }return route.abort();
 });
 try{
  await page.goto('https://partial.test/pos/');await page.locator('[data-direct-extras] summary').click();await page.locator('[data-direct-extras] button').click();await page.locator('dialog input[type=checkbox]').check();await page.getByRole('button',{name:'Übernehmen',exact:true}).click();await page.waitForFunction(()=>cart[0].price===11.5);assert.equal(await page.evaluate(()=>cart[0].price),11.5);
  await page.click('#partial');await page.locator('[data-amount]').fill('3,33');await page.locator('[data-pay-amount]').click();await page.waitForFunction(()=>!document.querySelector('[data-retry]').hidden&&!document.querySelector('[data-retry]').disabled);await page.reload();await page.click('#partial');await page.locator('[data-retry]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('bestätigt'));assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);assert.equal(committed.size,1);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('customer display follows exact basket totals read-only and settings include seven collapsed groups for an owner',async()=>{
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext(),errors=[];let apiCalls=0;context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
  const fixture=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/pos/customer-display.css"><body data-pos-view="einstellungen"><div id="workspace" class="show"></div><select id="restaurant"><option value="r1">Test</option><option value="r2">Zweiter Betrieb</option></select><div id="moduleBody"><section class="modulecard"><h3>Betrieb</h3><input id="brandingName" value="Entwurf"></section><section class="modulecard" data-settings-group="account"><h3>Module</h3></section></div><script>${api};var token='synthetic';var data={user:{id:'owner'},restaurants:[{id:'r1',name:'Testbetrieb'}]};var cart=[{id:'p1',name:'Artikel <b>Text</b>',qty:2,price:10}];localStorage.setItem('bringness-pos-token',token);window.ensurePersonnelAccess=async()=>true;window.bnRetailSales={extras:()=>({discount:{kind:'amount',value:100}}),total:()=>1950};window.bnDiscountTotal=()=>1900;window.bnDepositBreakdown=()=>[{label:'Pfand',totalCents:50}];</script><script src="/pos/settings-groups.js"></script><script src="/pos/customer-display.js"></script><script>bnRenderCustomerDisplaySettings(document.getElementById('moduleBody'));bnGroupPosSettings(document.getElementById('moduleBody'));</script>`;
  await context.route('https://customer-screen.test/**',async route=>{const path=new URL(route.request().url()).pathname;if(path==='/fixture')return route.fulfill({contentType:'text/html',body:fixture});if(path==='/api/v1/pos/delivery-push'){assert.equal(route.request().headers().authorization,'Bearer synthetic');return route.fulfill({json:{restaurants:[{id:'r1',name:'Testbetrieb'}]}});}if(path.startsWith('/api/')){apiCalls++;assert.equal(path,'/api/v1/receipts/customer-display');return route.fulfill({json:{receiptNumber:'BN-TEST',qrDataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7xQAAAAASUVORK5CYII='}});}try{const body=await readFile(new URL('../apps/web/public'+path,import.meta.url),'utf8');return route.fulfill({contentType:path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html',body});}catch{return route.abort();}});
  const page=await context.newPage();
  for(const width of [390,1280]){
   await page.setViewportSize({width,height:900});await page.goto('https://customer-screen.test/fixture');await page.locator('[data-settings-section=apps]>summary').waitFor();assert.equal(await page.locator('.pos-settings-group').count(),7);assert.deepEqual(await page.locator('.pos-settings-group>summary').allTextContents(),['Betrieb & Produkte','Marktplätze','Geräte & Anzeigen','Mitarbeiter & Zugriff','Zahlung & Buchhaltung','Konto & Module','Apps']);assert.equal(await page.locator('.pos-settings-group[open]').count(),0);
   await page.locator('[data-settings-section=devices]>summary').click();
   assert.equal(await page.locator('#customerDisplayArtworkGroup #customerDisplayArtwork').count(),1);assert.equal(await page.locator('#customerDisplayArtworkGroup #customerDisplayOpen').count(),0);
   await page.locator('#customerDisplayOpen').click();assert.match(await page.locator('#customerDisplayStatus').textContent(),/CD-DISABLED/);
   await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true}));await page.locator('#customerDisplayDiagnosticCopy').click();await page.locator('#customerDisplayDiagnosticText:not([hidden])').waitFor();const diagnostic=JSON.parse(await page.locator('#customerDisplayDiagnosticText').inputValue());assert.equal(diagnostic.code,'CD-DISABLED');assert.equal(Object.hasOwn(diagnostic,'token'),false);
   await page.locator('#customerDisplayEnabled').check();await page.waitForFunction(()=>localStorage.getItem('bringness.customer-display.enabled.v1:owner:r1')==='yes');const opening=page.waitForEvent('popup');await page.locator('#customerDisplayOpen').click();const display=await opening;await display.waitForLoadState();await page.evaluate(()=>document.body.dataset.posView='kasse');await display.locator('#display-total').filter({hasText:'19,50'}).waitFor();assert.match(await display.locator('#display-lines').textContent(),/2 × Artikel <b>Text<\/b>/);assert.equal(await display.locator('#display-lines b').count(),0);assert.match(await display.locator('#display-adjustments').textContent(),/Rabatt.*1,00.*Pfand.*0,50/);assert.equal(await display.locator('button,input,form,a').count(),0);assert.equal(await display.evaluate(()=>!!opener),true);assert.match(new URL(display.url()).hash,/^#[a-f0-9]{64}$/);await display.reload();await display.locator('#display-total').filter({hasText:'19,50'}).waitFor();assert.equal(await display.locator('.customer-brand,header').count(),0);await display.setViewportSize({width,height:900});assert.ok(await display.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await display.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/customer-display-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}
   await page.evaluate(()=>document.body.dataset.posView='einstellungen');
   await page.locator('#customerDisplayArtwork').setInputFiles({name:'advert.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7xQAAAAASUVORK5CYII=','base64')});
   await page.waitForFunction(()=>!!localStorage.getItem('bringness.customer-display.artwork.v1:owner:r1'));
   const noisyJpeg=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(canvas.width,canvas.height);let seed=17;for(let i=0;i<pixels.data.length;i+=4){for(let j=0;j<3;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;pixels.data[i+j]=seed>>>24;}pixels.data[i+3]=255;}ctx.putImageData(pixels,0,0);return canvas.toDataURL('image/jpeg',0.15).split(',')[1];});
   await page.locator('#customerDisplayArtwork').setInputFiles({name:'compressed-advert.jpg',mimeType:'image/jpeg',buffer:Buffer.from(noisyJpeg,'base64')});await page.waitForFunction(()=>{const preview=document.querySelector('#customerDisplayArtworkGroup img'),value=localStorage.getItem('bringness.customer-display.artwork.v1:owner:r1');return preview&&!preview.hidden&&value?.startsWith('data:image/jpeg;')&&value.length<=1000000&&document.getElementById('customerDisplayArtworkStatus').textContent.includes('gespeichert');});

   await page.evaluate(()=>{cart=[];document.dispatchEvent(new CustomEvent('bringness:cart-changed'));});await display.locator('#display-artwork:not([hidden])').waitFor();assert.equal(await display.locator('#display-welcome').isVisible(),false);assert.equal(await display.locator('#display-business').isVisible(),false);const artworkBounds=await display.locator('#display-artwork').evaluate(img=>{const r=img.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,viewportWidth:innerWidth,viewportHeight:innerHeight,fit:getComputedStyle(img).objectFit};});assert.equal(artworkBounds.x,0);assert.equal(artworkBounds.y,0);assert.equal(artworkBounds.width,artworkBounds.viewportWidth);assert.equal(artworkBounds.height,artworkBounds.viewportHeight);assert.equal(artworkBounds.fit,'cover');
   await page.evaluate(()=>document.body.dataset.posView='kasse');
   await page.evaluate(()=>{cart=[];bnCustomerDisplayPaid({id:'paid-sale',restaurantId:'r1',receiptNumber:'BN-TEST',status:'paid'});});await display.locator('#display-receipt:not([hidden])').waitFor();await display.locator('#display-receipt-qr:not([hidden])').waitFor();assert.match(await display.locator('#display-receipt').textContent(),/Vielen Dank für Ihren Einkauf/);await display.reload();await display.locator('#display-receipt-qr:not([hidden])').waitFor();await page.evaluate(()=>{cart=[{id:'new',name:'Nächster Einkauf',qty:1,price:10}];});await display.locator('#display-lines').filter({hasText:'Nächster Einkauf'}).waitFor();assert.equal(await display.locator('#display-receipt').isVisible(),false);
   await page.evaluate(()=>{cart=[];document.dispatchEvent(new CustomEvent('bringness:cart-changed'));});await display.locator('#display-artwork:not([hidden])').waitFor();
   await page.evaluate(()=>document.body.dataset.posView='einstellungen');await page.locator('#customerDisplayArtworkRemove').click();await display.locator('#display-welcome:not([hidden])').waitFor();assert.equal(await display.locator('#display-artwork').isVisible(),false);
   await page.evaluate(()=>{cart=[];});await display.locator('#display-order[hidden]').waitFor({state:'attached'});assert.equal(await display.locator('#display-lines').textContent(),'');await page.evaluate(()=>document.body.dataset.posView='einstellungen');const closing=display.waitForEvent('close');await page.locator('#customerDisplayEnabled').uncheck();await closing;assert.equal(await page.locator('#customerDisplayOpen').isDisabled(),false);await page.reload();await page.locator('[data-settings-section=devices]>summary').click();assert.equal(await page.locator('#customerDisplayEnabled').isChecked(),false);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  }
  assert.equal(apiCalls,2,'only the parent POS looks up each confirmed receipt; no order or payment API');assert.deepEqual(errors,[]);await context.close();
 }finally{await browser.close();}
});

test('POS support codes preserve readable errors, private copy fallback and uncertain writes on narrow screens',async()=>{
 const f=await authFixture();try{
  await f.page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('blocked');}}}));
  for(const width of [390,1280]){
   await f.page.setViewportSize({width,height:900});
   await f.page.fill('#email','private@example.test');await f.page.fill('#password','incorrect');await f.page.click('#authSubmit');
   await f.page.locator('#authMsg').filter({hasText:'POS-LOGIN-AUTH'}).waitFor();
   await f.page.getByRole('button',{name:'Fehlerdiagnose kopieren',exact:true}).click();
   const diagnostic=f.page.getByRole('textbox',{name:'Fehlerdiagnose zum Kopieren',exact:true});await diagnostic.waitFor();
   const copied=JSON.parse(await diagnostic.inputValue());assert.deepEqual(Object.keys(copied).sort(),['code','online','time','version']);assert.equal(copied.code,'POS-LOGIN-AUTH');assert(!JSON.stringify(copied).includes('private'));
   if(process.env.RUNNER_TEMP){const {mkdir}=await import('node:fs/promises');await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});await f.page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pos-diagnostics-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});}
   assert(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  }
  let writes=0;await f.page.route('**/api/v1/products/private-id',route=>{writes++;return route.abort('failed');});
  const result=await f.page.evaluate(async()=>{try{await api('/products/private-id',{method:'PUT',body:'private-body'});}catch(error){return {message:error.message,code:error.diagnosticCode};}});
  assert.equal(writes,1);assert.equal(result.code,'POS-SAVE-NETWORK');assert.match(result.message,/Speicherstatus ist unklar/);
  const moduleResult=await f.page.evaluate(async()=>{try{await bnPosDiagnostics.jsonRequest('PERSONNEL','/api/v1/products/private-id',{method:'POST',body:'private-personnel'});}catch(error){return {code:error.diagnosticCode,message:error.message};}});
  assert.equal(writes,2);assert.equal(moduleResult.code,'POS-PERSONNEL-NETWORK');assert.match(moduleResult.message,/Speicherstatus ist unklar/);
  await f.page.evaluate(()=>{if(!document.getElementById('moduleBody')){const area=document.createElement('section');area.id='moduleBody';document.body.append(area);}});
  await f.page.route('**/api/v1/personnel/**',route=>route.fulfill({status:503,json:{error:'Vorübergehend nicht erreichbar'}}));
  const personnel=await f.page.evaluate(async()=>{try{await renderPersonnelModule('zeiterfassung');}catch(error){return {code:error.diagnosticCode,status:error.status};}});
  assert.equal(personnel.code,'POS-PERSONNEL-SERVER');assert.equal(personnel.status,503);
  await f.page.route('**/api/v1/displays**',route=>route.fulfill({status:503,json:{error:'Vorübergehend nicht erreichbar'}}));
  await f.page.evaluate(()=>renderDisplaySettings({restaurantId:'synthetic'}));
  assert.match(await f.page.locator('#moduleBody').textContent(),/POS-DISPLAY-SERVER/);


  await f.page.getByRole('button',{name:'Fehlerdiagnose kopieren',exact:true}).click();const text=await f.page.getByRole('textbox',{name:'Fehlerdiagnose zum Kopieren',exact:true}).inputValue();assert(!/private|password|token|body/.test(text));
  await f.page.getByRole('button',{name:'Schließen',exact:true}).click();assert.equal(await f.page.locator('#posDiagnostic').count(),0);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('standalone inventory shows a private STOCK code and replays an uncertain count once',async()=>{
 const browser=await engine.launch({headless:true}),page=await browser.newPage({viewport:{width:390,height:844}}),errors=[],commands=[];let ack=null;
 page.on('pageerror',error=>errors.push(error.message));await page.addInitScript(()=>{localStorage.setItem('bringness-pos-token','synthetic');Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('fixture denied');}}});});
 await page.route('https://stock.test/**',async route=>{
  const p=new URL(route.request().url()).pathname;
  if(p==='/api/v1/bootstrap')return route.fulfill({json:{restaurants:[{id:restaurant,name:'Fixture'}]}});
  if(p==='/api/v1/pos-inventory'){
   if(route.request().method()==='POST'){const body=route.request().postDataJSON();commands.push(body);if(!ack){ack={requestId:body.requestId,productId:product,revision:2};return route.abort('failed');}return route.fulfill({json:ack});}
   return route.fulfill({json:{restaurantId:restaurant,rows:[{id:product,name:'Fixture article',revision:ack?2:1,counted_units:ack?9:5,minimum_units:2,target_units:10,counted_at:'2026-11-16T09:00:00Z'}]}});
  }
  if(p.startsWith('/api/'))return route.fulfill({json:{rows:[],nextCursor:null}});
  try{return route.fulfill({body:await readFile(new URL('../apps/web/public'+p,import.meta.url)),contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html'});}catch{return route.abort();}
 });
 try{
  await page.goto('https://stock.test/pos/operations.html');await page.click('#load');await page.locator('[name=countedUnits]').fill('9');await page.locator('#inventory form button[type=submit]').click();
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('POS-STOCK-NETWORK'));assert.equal(commands.length,1);assert(await page.locator('#retry').isVisible());
  await page.getByRole('button',{name:'Fehlerdiagnose kopieren',exact:true}).click();await page.locator('#posDiagnostic textarea:visible').waitFor();const record=JSON.parse(await page.locator('#posDiagnostic textarea').inputValue());assert.deepEqual(Object.keys(record).sort(),['code','online','time','version']);assert.equal(record.code,'POS-STOCK-NETWORK');assert(!JSON.stringify(record).includes(product));
  await page.click('#retry');await page.waitForFunction(()=>document.getElementById('retry').hidden);assert.equal(commands.length,2);assert.deepEqual(commands[0],commands[1]);assert.equal(await page.locator('[name=countedUnits]').inputValue(),'9');assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('real trade invoice lookup diagnoses denied and invalid PDFs without creating another sale',async()=>{
 let pdfMode='denied',writes=0;
 const f=await authFixture({apiHandler:async(route,p)=>{
  if(p.startsWith('/api/v1/trade/')){
   if(route.request().method()!=='GET')writes++;
   const value=p.endsWith('/settings')?{enabled:true,discountMode:'quantity'}:p.endsWith('/prices')?{tiers:[]}:p.endsWith('/invoices')?{invoices:[{id:product,receipt_number:'HR-FIXTURE',issued_at:'2026-11-16T09:00:00Z',total_cents:250}]}:{};
   await route.fulfill({json:value});return true;
  }
  if(p==='/api/v1/customers'){await route.fulfill({json:{customers:[]}});return true;}
  if(p==='/api/v1/receipts/'+product+'/invoice'){
   if(pdfMode==='denied')await route.fulfill({status:403,json:{error:'Keine Berechtigung'}});
   else if(pdfMode==='html')await route.fulfill({contentType:'text/html',body:'private error page'});
   else await route.fulfill({contentType:'application/pdf',body:'%PDF-1.4\n%%EOF\n'});
   return true;
  }
 }});
 try{
  await f.page.fill('#email','fixture@example.test');await f.page.fill('#password','synthetic password');await f.page.click('#authSubmit');await f.page.waitForSelector('#workspace.show');
  await f.page.evaluate(()=>showModule('handel'));await f.page.locator('[data-invoice-search]').fill('HR-FIXTURE');await f.page.locator('[data-invoice-find]').click();
  await f.page.waitForFunction(()=>document.querySelector('[data-invoice-feedback]').textContent.includes('POS-TRADE-ACCESS'));assert.equal(await f.page.locator('.trade-issued-invoice').count(),0);
  pdfMode='html';await f.page.locator('[data-invoice-find]').click();await f.page.waitForFunction(()=>document.querySelector('[data-invoice-feedback]').textContent.includes('POS-TRADE-RESPONSE'));assert.equal(await f.page.locator('.trade-issued-invoice').count(),0);
  pdfMode='pdf';await f.page.locator('[data-invoice-find]').click();await f.page.locator('.trade-issued-invoice[open]').waitFor();assert.equal(writes,0);assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('accountant access exports original positions and closed cash reports and clears private state at mobile and desktop widths',async()=>{
 const browser=await engine.launch({headless:true}),root=new URL('../apps/web/public/',import.meta.url);
 const meta={restaurantId:restaurant,from:'2026-01-01',to:'2026-12-31',asOf:'2026-11-17T12:00:00.123456Z',nextCursor:null};
 const receipt={id:product,receipt_number:'BN-fixture',issued_at:'2026-01-15T10:00:00Z',fiscal_status:'pending',total_cents:250,payments:[{method:'cash',amountCents:250}],items:[{id:product,name:'Fixture item',quantity:1,unitPriceCents:300,discountCents:50,lineTotalCents:250,taxRate:19}]};
 const closing={id:restaurant,opened_at:'2026-01-15T09:00:00Z',closed_at:'2026-01-15T18:00:00Z',openingCents:10000,expectedCents:10250,countedCents:10225,differenceCents:-25,payments:[{method:'cash',mode:'retail',amount_cents:250}],reason:'Fixture difference'};
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],requests=[];let hold=null;
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());if(url.origin!=='https://accountant.test')return route.abort();
   if(url.pathname.startsWith('/api/')){
    requests.push({path:url.pathname,method:request.method(),auth:request.headers().authorization});assert.equal(request.method(),'GET');assert.equal(request.headers().authorization,'Bearer synthetic-accountant');assert(!url.href.includes('synthetic-accountant'));
    if(url.pathname.endsWith('/cash-closings')){if(hold)await hold;return route.fulfill({json:{...meta,closings:[closing]}})}
    return route.fulfill({json:{...meta,receipts:[receipt]}});
   }
   try{return route.fulfill({body:await readFile(new URL(url.pathname.slice(1),root)),contentType:url.pathname.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8'});}catch{return route.abort();}
  });
  await page.goto('https://accountant.test/accountant.html#synthetic-accountant');await page.locator('#status').filter({hasText:'1 Belege ·'}).waitFor();assert(!page.url().includes('#'));
  const positionDownload=page.waitForEvent('download');await page.locator('#positions').click();const positions=await positionDownload;
  assert.equal(positions.suggestedFilename(),'Bringness-Belegpositionen.csv');assert((await readFile(await positions.path(),'utf8')).includes('"2,50"'));
  const closingDownload=page.waitForEvent('download');await page.locator('#closingsJson').click();const json=JSON.parse(await readFile(await (await closingDownload).path(),'utf8'));
  assert.equal(json.officialDsfinvk,false);assert.equal(json.closings[0].differenceCents,-25);assert(!JSON.stringify(json).includes('synthetic-accountant'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  let release;hold=new Promise(resolve=>{release=resolve});let unexpected=0;page.on('download',()=>unexpected++);
  await page.locator('#closings').click();await page.waitForFunction(()=>document.getElementById('closings').disabled);await page.locator('#leave').click();release();await page.waitForLoadState('networkidle');
  assert.equal(unexpected,0);assert.equal(await page.locator('#rows tr').count(),0);assert.equal(await page.locator('#csv').isDisabled(),true);assert.equal(await page.locator('#closings').isDisabled(),true);assert.deepEqual(errors,[]);
  assert(requests.length>=3);await page.close();
 }}finally{await browser.close();}
});

test('owner accounting cancels a pending export after changing restaurant without financial writes',async()=>{
 const browser=await engine.launch({headless:true}),root=new URL('../apps/web/public/',import.meta.url);
 try{
  const page=await browser.newPage(),errors=[];let pending=false,release,entered;page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.dismiss());
  const arrived=new Promise(resolve=>{entered=resolve}),barrier=new Promise(resolve=>{release=resolve});
  await page.route('https://owner-accounting.test/**',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.pathname==='/pos/')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html><head><meta charset="utf-8"><script>localStorage.setItem("bringness-pos-token","synthetic-owner")</script></head><body><select id="restaurant"><option value="'+restaurant+'">First</option><option value="'+product+'">Second</option></select><div class="modulepage">Belege</div><script src="/pos/accounting-export.js"></script><script src="/pos/tax-export.js"></script></body></html>'});
   if(url.pathname.startsWith('/api/')){assert.equal(req.method(),'GET');if(pending&&url.pathname.endsWith('/receipts')){pending=false;entered();await barrier}
    const data=url.pathname.endsWith('/grants')?{grants:[]}:url.pathname.includes('/fiscal/')?{certified:false}: {restaurantId:url.searchParams.get('restaurantId'),from:url.searchParams.get('from'),to:url.searchParams.get('to'),asOf:'2026-11-17T12:00:00.123456Z',receipts:[],nextCursor:null};return route.fulfill({json:data});}
   return route.fulfill({body:await readFile(new URL(url.pathname.slice(1),root)),contentType:'text/javascript; charset=utf-8'});
  });
  await page.goto('https://owner-accounting.test/pos/');await page.locator('#taxExportCenter > summary').click();await page.locator('#taxExportStatus').filter({hasText:'0 Belege'}).waitFor();
  let downloads=0;page.on('download',()=>downloads++);pending=true;await page.locator('#taxAuditJson').click();await arrived;await page.locator('#restaurant').selectOption(product);release();await page.waitForLoadState('networkidle');assert.equal(downloads,0);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('cash reconnect looks up the original receipt without another sale',async()=>{
 const calls=[];
 const f=await fixture(async route=>{
  const body=route.request().postDataJSON();
  calls.push({path:new URL(route.request().url()).pathname,body});
  if(calls.length===1)return route.abort('failed');
  return route.fulfill({json:{...cashResult(body),replayed:true}});
 });
 try{
  await f.page.click('#pay');
  await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('ungeklärt'));
  await f.page.evaluate(()=>window.dispatchEvent(new Event('bringness:pos-restored')));
  await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('Verkauf gespeichert'));
  assert.deepEqual(calls.map(c=>c.path),['/api/v1/orders/checkout','/api/v1/orders/checkout/status']);
  assert.deepEqual(calls[0].body,calls[1].body);
  assert.equal(await f.page.evaluate(()=>cart.length),0);
  assert.deepEqual(f.errors,[]);
 }finally{await f.browser.close();}
});

test('unconfirmed reconnect keeps the original cash operation for manual retry',async()=>{
 const calls=[];
 const f=await fixture(async route=>{
  calls.push(route.request().postDataJSON());
  if(calls.length===1)return route.abort('failed');
  return route.fulfill({json:calls.length===2?{status:'unconfirmed'}:cashResult(calls[0])});
 });
 try{
  await f.page.click('#pay');
  await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('ungeklärt'));
  await f.page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('Noch kein bestätigter Beleg'));
  assert.equal(await f.page.evaluate(()=>cart.length),1);
  await f.page.click('#pay');
  await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('Verkauf gespeichert'));
  assert.deepEqual(calls,[calls[0],calls[0],calls[0]]);
 }finally{await f.browser.close();}
});

test('terminal sale uses existing card selector, retains the key and waits for server receipt',async()=>{
 const sent=[];
 const f=await fixture(async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{ready:true}});
  const body=route.request().postDataJSON();sent.push(body);
  return route.fulfill({json:sent.length===1?{status:'processing'}:cashResult(body)});
 });
 try{
  await f.page.selectOption('#paymentMethod','card');await f.page.click('#pay');
  await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('Terminal verwenden'));
  assert.equal(await f.page.evaluate(()=>cart.length),1);
  await f.page.waitForFunction(()=>document.querySelector('#saleMsg').textContent.includes('Verkauf gespeichert'));
  assert.equal(sent.length,2);assert.deepEqual(sent[0],sent[1]);assert.equal(sent[0].payments[0].method,'card');
  assert.equal(await f.page.evaluate(()=>cart.length),0);
 }finally{await f.browser.close();}
});

test('pickup consent button explains a browser block and activates the same order after permission recovery',async()=>{
 const browser=await engine.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const orderId='33333333-3333-4333-8333-333333333333',requestId='44444444-4444-4444-8444-444444444444';
  let subscriptions=0,revocations=0;
  await page.addInitScript(()=>{
   window.fixturePermission='denied';window.fixturePermissionRequests=0;
   Object.defineProperty(window,'Notification',{configurable:true,value:{get permission(){return window.fixturePermission},requestPermission:async()=>{
    if(!navigator.userActivation.isActive)throw Error('Permission must be requested inside tap');
    window.fixturePermissionRequests++;return window.fixturePermission;
   }}});
   window.PushManager=class{};
   const subscription={toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys:{auth:'fixture',p256dh:'fixture'}})};
   const registration={pushManager:{getSubscription:async()=>null,subscribe:async()=>subscription}};
   Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{register:async()=>registration,ready:Promise.resolve(registration),getRegistration:async()=>null}});
  });
  await page.route('https://pickup.test/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/tisch/')return route.fulfill({contentType:'text/html',body:'<html lang="de"><head><meta charset="utf-8"></head><main><section class="panel"><h1 id="heading">Bestellung übermittelt</h1></section><p id="status"></p></main><script src="/tisch/push.js"></script></html>'});
   if(url.pathname==='/tisch/push.js')return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../apps/web/public/tisch/push.js',import.meta.url),'utf8')});
   assert.equal(url.pathname,'/api/v1/guest/collection-push');
   if(route.request().method()==='POST'){
    const body=route.request().postDataJSON();assert.equal(body.orderId,orderId);assert.equal(body.requestId,requestId);
    if(body.action==='subscribe'){assert.equal(body.consent,true);subscriptions++;return route.fulfill({json:{subscribed:true}});}
    assert.equal(body.action,'disable');revocations++;return route.fulfill({json:{ok:true}});
   }
   return route.fulfill({json:{publicKey:'AQID'}});
  });
  await page.goto('https://pickup.test/tisch/?orderId='+orderId+'&requestId='+requestId);
  const button=page.locator('#guestPushEnable'),status=page.locator('#guestPushStatus');
  await page.getByRole('button',{name:'Freigabe erneut prüfen',exact:true}).waitFor();
  await button.click();assert.match(await status.innerText(),/Browsereinstellungen.*bringness.de/);
  assert.equal(subscriptions,0);assert.equal(await page.evaluate(()=>window.fixturePermissionRequests),0);
  await page.evaluate(()=>{window.fixturePermission='default'});
  await button.click();assert.match(await status.innerText(),/Freigabe nicht bestätigt/);
  assert.equal(subscriptions,0);assert.equal(await page.evaluate(()=>window.fixturePermissionRequests),1);
  await page.evaluate(()=>{window.fixturePermission='granted'});
  await button.click();await page.locator('#guestPushDisable').waitFor({state:'visible'});
  assert.match(await status.innerText(),/Mitteilungen aktiviert/);assert.equal(subscriptions,1);
  assert.equal(await button.isVisible(),false);
  await page.locator('#guestPushDisable').click();await button.waitFor({state:'visible'});
  assert.equal(revocations,1);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
