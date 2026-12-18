import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {initialMarketplaceSetup,marketplaceSetupProgress} from './pos-marketplace-setup.js';
const playwright=await import(process.env.CENTER_TEST_PLAYWRIGHT||'playwright');
const engine=playwright[process.env.CENTER_TEST_BROWSER||'chromium'];
const browser=await engine.launch({headless:true,...(process.env.MARKETPLACE_BROWSER_EXECUTABLE?{executablePath:process.env.MARKETPLACE_BROWSER_EXECUTABLE,args:['--no-sandbox']}:{})});
const root=new URL('../apps/web/public/',import.meta.url),rid='11111111-1111-4111-8111-111111111111';
const scripts=await Promise.all(['settings-groups.js','marketplace-setup.js','marketplaces.js'].map(name=>readFile(new URL('pos/'+name,root),'utf8')));
try {
  for(const width of [390,1440]) {
    const page=await browser.newPage({viewport:{width,height:1000}}),errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    let answers=initialMarketplaceSetup(),revision=0;
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.pathname==='/api/v1/pos/marketplaces/amazon/setup'){
        if(route.request().method()==='PUT'){const b=route.request().postDataJSON();answers=b.answers;revision++;}
        return route.fulfill({json:{restaurantId:rid,provider:'amazon',revision,acknowledgedRevision:revision,answers,company:null,connection:{configured:true,mode:'sandbox',proof:null},progress:marketplaceSetupProgress(answers,{configured:true})}});
      }
      if(url.pathname==='/api/v1/pos/marketplaces')return route.fulfill({json:{restaurantId:rid,channels:[{provider:'amazon',configured:true,mode:'sandbox',orders:[{externalId:'Order-fixture',fulfillment:'UNSHIPPED',itemCount:2}],moreOrders:false}]}});
      if(url.pathname==='/api/v1/pos/marketplaces/amazon/check') {
        requests.push(route.request().postDataJSON());
        return route.fulfill({json:{restaurantId:rid,provider:'amazon',mode:'sandbox',access:'orders_read_verified'}});
      }
      if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font:16px sans-serif;margin:16px}button,input{font:inherit;margin:8px;max-width:90%;box-sizing:border-box}section{padding:16px;border:1px solid #ccc}p,li{overflow-wrap:anywhere}</style><body data-pos-view="einstellungen"><select id="restaurant"><option value="'+rid+'">Testbetrieb</option></select><div id="moduleBody"></div></body>'});
      return route.abort();
    });
    await page.goto('https://pos.test/fixture');
    await page.evaluate(()=>{localStorage.setItem('bringness-pos-token','fixture');window.ensurePersonnelAccess=async()=>true;});
    await page.addStyleTag({content:await readFile(new URL('pos/marketplaces.css',root),'utf8')});
    for(const source of scripts)await page.addScriptTag({content:source});
    await page.evaluate(()=>{const area=document.getElementById('moduleBody');window.bnRenderPosMarketplaces(area);window.bnGroupPosSettings(area);});
    await page.locator('[data-settings-section=marketplaces] > summary').click();
    const card=page.locator('[data-pos-marketplace=amazon]');
    await card.locator(':scope > details > summary').click();
    await card.locator('.marketplace-operations > summary').click();
    assert.equal(await card.getByRole('button',{name:'Artikel auswählen und inserieren',exact:true}).isDisabled(),true);
    assert.equal(await card.getByRole('button',{name:'Verbindung prüfen',exact:true}).isDisabled(),true);
    await card.getByRole('button',{name:'Verbindungsstatus laden',exact:true}).click();
    await card.getByText('Order-fixture · Lieferstatus: UNSHIPPED · 2 Positionen',{exact:true}).waitFor();
    await card.getByRole('button',{name:'Verbindung prüfen',exact:true}).click();
    await card.locator('[role=status]').filter({hasText:'Bestellzugriff zuletzt erfolgreich geprüft'}).waitFor();
    assert.equal(requests.length,1);assert.equal(requests[0].restaurantId,rid);assert.ok(requests[0].requestId);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
    assert.deepEqual(errors,[]);
    await card.getByRole('button',{name:'Konto einrichten / fortsetzen',exact:true}).click();
    await card.locator('[data-step-index="0"]').waitFor();
    await card.locator('[name=accountKind]').selectOption('new');
    await card.locator('[data-setup-next-button]').click();
    await card.locator('.marketplace-step h3').filter({hasText:'2. Unterlagen'}).waitFor();
    assert.equal(await card.locator('.marketplace-step input[type=checkbox]').count(),3);
    for(const name of ['businessReady','identityReady','criteriaReviewed'])await card.locator('[name='+name+']').check();
    await card.locator('[data-setup-next-button]').click();
    await card.locator('[name=accountStage]').waitFor();
    assert.match(await card.locator('.marketplace-step a').first().getAttribute('href'),/^https:\/\/sell\.amazon\.de\//);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
    if(process.env.RUNNER_TEMP) {
      await mkdir(process.env.RUNNER_TEMP+'/module-previews',{recursive:true});
      await page.screenshot({path:process.env.RUNNER_TEMP+'/module-previews/pos-marketplaces-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png',fullPage:true});
    }
    await page.close();
  }
  console.log('Native POS marketplace controller: 390/1440, explicit checks, staging labels, disabled publishing and responsive layout passed.');
} finally {await browser.close();}
