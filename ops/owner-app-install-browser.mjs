import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=new URL('../apps/web/public/',import.meta.url);
const {chromium}=await import(process.env.PREVIEW_TEST_PLAYWRIGHT);
const assets=new Set([
 '/pos/lieferapp/index.html','/pos/lieferapp/app.js','/pos/lieferapp/app.css',
 '/pos/lieferapp/manifest.webmanifest','/pos/lieferapp/sw.js','/pos/owner-app-sw.js',
 '/service/bringness-icon-192.png','/service/bringness-icon-512.png'
]);
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1').pathname;
 res.setHeader('cache-control','no-store');
 if(path.startsWith('/api/v1/pos/')){
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify(path.endsWith('/delivery-push')?{restaurants:[{id:'test-business',name:'Testbetrieb'}],publicKey:null}:{orders:[]}));
  return;
 }
 if(path==='/pos/'){res.setHeader('content-type','text/html');res.end('<!doctype html><title>Kasse</title><h1>Test-Kasse</h1>');return;}
 if(!assets.has(path)){res.writeHead(404);res.end();return;}
 try{
  res.setHeader('content-type',path.endsWith('.html')?'text/html':path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':path.endsWith('.png')?'image/png':'application/manifest+json');
  res.end(await readFile(new URL(path.slice(1),root)));
 }catch{res.writeHead(404);res.end();}
});
let context,profile;
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 profile=await mkdtemp(join(tmpdir(),'bringness-owner-app-'));
 // A real, disposable browser profile is required: Chrome blocks installation in incognito.
 context=await chromium.launchPersistentContext(profile,{headless:true,...(process.env.PREVIEW_TEST_BROWSER_CHANNEL==='chrome'?{channel:'chrome'}:{})});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('bringness-pos-token','synthetic-test-owner'));
 await page.goto(origin+'/pos/lieferapp/index.html?install=1');
 await page.locator('#install').waitFor({state:'visible'});
 await page.waitForFunction(async()=>{
  const registrations=await navigator.serviceWorker.getRegistrations();
  return registrations.length===2&&registrations.every(r=>!!r.active)&&!!navigator.serviceWorker.controller;
 });
 const cdp=await context.newCDPSession(page);
 const manifest=await cdp.send('Page.getAppManifest');
 assert.deepEqual(manifest.errors,[]);
 const installability=await cdp.send('Page.getInstallabilityErrors');
 assert.deepEqual(installability.installabilityErrors,[]);
 console.log('Chromium PWA installability passed: valid manifest, two active workers, install button, no installability errors.');
 await page.goto(origin+'/pos/lieferapp/index.html');
 await page.waitForURL(origin+'/pos/?view=kasse&restaurantId=test-business&ownerApp=1');
 await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/pos/owner-app-sw.js'));
 assert.equal(await page.title(),'Kasse');assert.deepEqual(errors,[]);
 console.log('Installed app launch selects authorized business and navigates to the cashier within POS app scope.');
}finally{
 await context?.close();if(profile)await rm(profile,{recursive:true,force:true});
 server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
