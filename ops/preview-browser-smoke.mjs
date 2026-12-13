import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import {execFileSync} from 'node:child_process';
const env=Object.fromEntries((await readFile(process.argv[2]||'.env.preview.local','utf8')).trim().split('\n').map(line=>{const at=line.indexOf('=');return [line.slice(0,at),line.slice(at+1)];}));
const secrets=Object.values(env);let browser,proxy,directory;
try{
 const {chromium}=await import(process.env.PREVIEW_TEST_PLAYWRIGHT);
 directory=await mkdtemp(path.join(os.tmpdir(),'bringness-preview-tls-'));
 const key=path.join(directory,'key.pem'),cert=path.join(directory,'cert.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost'],{stdio:'ignore'});
 proxy=https.createServer({key:await readFile(key),cert:await readFile(cert)},(req,res)=>{
  const upstream=http.request({hostname:'127.0.0.1',port:3016,path:req.url,method:req.method,headers:req.headers},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res);});upstream.on('error',()=>{res.writeHead(502);res.end();});req.pipe(upstream);
 });
 await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
 const origin='https://127.0.0.1:'+proxy.address().port;
 browser=await chromium.launch({headless:true,...(process.env.PREVIEW_TEST_BROWSER_CHANNEL==='chrome'?{channel:'chrome'}:{})});
 const context=await browser.newContext({ignoreHTTPSErrors:true,httpCredentials:{username:'bringness-preview',password:env.PREVIEW_ACCESS_PASSWORD}});
 const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{const original=window.setInterval;window.setInterval=(fn,ms,...args)=>typeof fn==='function'&&fn.name==='update'&&ms===1500?0:original.call(window,fn,ms,...args);});
 await page.goto(origin+'/pos/');await page.fill('#email','preview@example.test');await page.fill('#password',env.PREVIEW_OWNER_PASSWORD);await page.click('#authSubmit');await page.waitForSelector('#workspace.show');
 await page.waitForFunction(()=>document.getElementById('who')?.textContent.includes('Vorschau'));
 // Actual app/bootstrap/PIN/settings/product clicks, with customer sender polling disabled.
 await page.click('#userMenuBtn');await page.click('[data-user-view="einstellungen"]');
 await page.locator('input[name="pin"]').waitFor();
 const setupPassword=page.locator('input[name="password"]');if(await setupPassword.count())await setupPassword.fill(env.PREVIEW_OWNER_PASSWORD);
 await page.locator('input[name="pin"]').fill('583921');await page.getByRole('button',{name:'Freigeben',exact:true}).click();
 await page.locator('[data-settings-section="devices"] > summary').click();await page.locator('#customerDisplayEnabled').check();
 const opened=page.waitForEvent('popup');await page.locator('#customerDisplayOpen').click();const display=await opened;display.on('pageerror',error=>errors.push(error.message));
 await display.locator('#display-welcome').waitFor();await page.locator('#mainnav button[data-view="kasse"]').click();
 await page.locator('#products button.product').filter({hasText:'Vorschau Kaffee'}).click();
 await display.locator('#display-lines').filter({hasText:'Vorschau Kaffee'}).waitFor();assert.match(await display.locator('#display-total').textContent(),/2,50/);
 await display.reload();await display.locator('#display-lines').filter({hasText:'Vorschau Kaffee'}).waitFor();
 await page.locator('#products button.product').filter({hasText:'Vorschau Kaffee'}).click();await display.locator('#display-lines').filter({hasText:'2 × Vorschau Kaffee'}).waitFor();assert.match(await display.locator('#display-total').textContent(),/5,00/);
 // Reopening from Settings must immediately show the existing basket without returning to Kasse.
 await display.close();await page.click('#userMenuBtn');await page.click('[data-user-view="einstellungen"]');
 await page.locator('input[name="pin"]').fill('583921');await page.getByRole('button',{name:'Freigeben',exact:true}).click();
 await page.locator('[data-settings-section="devices"] > summary').click();const reopened=page.waitForEvent('popup');await page.locator('#customerDisplayOpen').click();const settingsDisplay=await reopened;
 await settingsDisplay.locator('#display-lines').filter({hasText:'2 × Vorschau Kaffee'}).waitFor();assert.match(await settingsDisplay.locator('#display-total').textContent(),/5,00/);
 await page.evaluate(()=>{cart=[];renderCart();});await settingsDisplay.locator('#display-welcome').waitFor();await settingsDisplay.close();
 console.log('Actual POS customer display passed: real bootstrap, PIN/settings activation, live product clicks, quantity change and reload without sender polling; no payment made.');
 if(process.env.RESTAURANT_GIFTS_PREVIEW==='true'){
  // Entire browser test operates on the disposable CI database, never Netcup.
  const rid=await page.locator('#restaurant').inputValue();assert.match(rid,/^[0-9a-f-]{36}$/i);
  const fixturePng='iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAYAAACinX6EAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAB5SURBVGiB7dkxEYBADAVRjsEDQk4FiKLAFCrQBA6gglfkb5sUOzvp0ua1X0NhRi2gSQAtoEkALaBJAC2gmd4Wzm35x+Qj+n48zstfQAJoAU0CaAFNAmgBTQJoAU0CaAFNAmgBTQJoAU3LX6A4CaAFNAmgBTQJoAU0N1HWBmf0LO4SAAAAAElFTkSuQmCC';
  // Synthetic artwork and logo, scoped to the disposable seeded restaurant.
  execFileSync('docker',['compose','--env-file',process.argv[2]||'.env.preview.local','-f','ops/isolated-preview.compose.json','exec','-T','preview-db','psql','-v','ON_ERROR_STOP=1','-U','preview_admin','-d','bringness_preview'],{input:"UPDATE restaurants SET logo_data='data:image/png;base64,"+fixturePng+"' WHERE id='"+rid+"' AND name='Vorschau Restaurant';\n",stdio:['pipe','ignore','pipe']});
  await page.goto(origin+'/pos/restaurant-gifts.html?restaurantId='+encodeURIComponent(rid));
  await page.locator('#workspace').waitFor();
  await page.locator('#draft input[name="title"]').fill('TEST – Bringness Geschenkkarte');
  await page.locator('#draft input[name="amount"]').fill('50');
  await page.locator('#draft input[name="quantity"]').fill('1');
  await page.locator('#artwork').setInputFiles({name:'synthetic-gift.png',mimeType:'image/png',buffer:Buffer.from(fixturePng,'base64')});
  await page.locator('#artworkStatus').filter({hasText:'Bild bereit'}).waitFor();
  await page.locator('#draft button[type="submit"]').click();
  const card=page.locator('#offers li').filter({hasText:'TEST – Bringness Geschenkkarte'});
  await card.waitFor();
  page.once('dialog',dialog=>dialog.accept());
  await card.getByRole('button',{name:'Intern freigeben'}).click();
  await card.getByText('Intern freigegeben',{exact:true}).waitFor();
  await page.goto(origin+'/admin/restaurant-gifts.html');
  await page.locator('#adminGiftWorkspace').waitFor();
  await page.locator('#search input').fill('Vorschau Restaurant');
  await page.locator('#search button').click();
  const adminRestaurant=page.locator('#giftRestaurants li').filter({hasText:'Vorschau Restaurant'});
  await adminRestaurant.getByRole('link',{name:'Geschenkkarten verwalten'}).click();
  await page.locator('#workspace').waitFor();assert.match(await page.locator('#returnLink').textContent(),/Betreiberübersicht/);
  // Create only an expiring synthetic customer session in the local container.
  // A real OTP flow is not invoked: external mail is intentionally disabled.
  const buyerToken=randomBytes(32).toString('hex');secrets.push(buyerToken);
  const digest=createHash('sha256').update(buyerToken).digest('hex');
  assert.match(digest,/^[a-f0-9]{64}$/);
  execFileSync('docker',['compose','--env-file',process.argv[2]||'.env.preview.local','-f','ops/isolated-preview.compose.json','exec','-T','preview-db','psql','-v','ON_ERROR_STOP=1','-U','preview_admin','-d','bringness_preview'],{input:"INSERT INTO storefront_customer_sessions(token_hash,email,expires_at) VALUES ('"+digest+"','gift-browser@example.test',now()+interval '15 minutes');\n",stdio:['pipe','ignore','pipe']});
  await context.addCookies([{name:'__Host-bringness-customer',value:buyerToken,url:origin+'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
  const buyer=await context.newPage();buyer.on('pageerror',error=>errors.push(error.message));
  await buyer.goto(origin+'/bestellen/restaurant-gifts-preview.html');
  const catalog=buyer.locator('#offers li').filter({hasText:'TEST – Bringness Geschenkkarte'});
  await catalog.waitFor();
  await buyer.waitForFunction(()=>{const e=[...document.querySelectorAll('#offers li')].find(x=>x.textContent.includes('TEST – Bringness Geschenkkarte'));return e&&['.gift-logo','.gift-artwork'].every(s=>e.querySelector(s)?.complete&&e.querySelector(s)?.naturalWidth>0);});
  await catalog.getByRole('button',{name:'Testgutschein reservieren'}).click();
  const purchased=buyer.locator('#orders li').filter({hasText:'TEST – Bringness Geschenkkarte'});
  await purchased.getByRole('button',{name:'Testzahlung simulieren'}).click();
  await buyer.locator('#qrPanel').waitFor();assert.match(await buyer.locator('#balance').textContent(),/50,00/);
  await buyer.waitForFunction(()=>['#detailLogo img','#detailArtwork img'].every(s=>document.querySelector(s)?.complete&&document.querySelector(s)?.naturalWidth>0));
  const voucherCode=await buyer.locator('#code').textContent();assert.match(voucherCode,/^BGTEST1-/);secrets.push(voucherCode);
  await page.bringToFront();await page.locator('#redeemMode').selectOption('standalone');
  await page.locator('#giftRedeem input[name="code"]').fill(voucherCode);
  await page.locator('#giftRedeem input[name="amount"]').fill('20');
  await page.locator('#redeemSubmit').click();await page.locator('#redeemStatus').filter({hasText:'30,00'}).waitFor();
  await buyer.bringToFront();await buyer.reload();
  await purchased.getByRole('button',{name:'Gutschein und QR anzeigen'}).click();
  await buyer.locator('#qrPanel').waitFor();assert.match(await buyer.locator('#balance').textContent(),/30,00/);assert.match(await buyer.locator('#history').textContent(),/20,00/);
  await buyer.close();
  console.log('Actual gift-card browser flow passed: POS creation and approval, synthetic customer session, test payment, QR, partial redemption, refreshed balance and history. No real money or SMTP.');
 }
 const aiResponse=await context.request.post(origin+'/api/ai/login',{data:{email:'preview@example.test',password:env.PREVIEW_OWNER_PASSWORD}});assert.equal(aiResponse.status(),200);const token=(await aiResponse.json()).token;secrets.push(token);
 await page.evaluate(token=>sessionStorage.setItem('bringness-ai-session',token),token);await page.goto(origin+'/ai-workspace.html');
 await page.waitForFunction(()=>!document.getElementById('workspace').hidden&&document.getElementById('identity').textContent.includes('Vorschau'));
 await page.locator('#tabs [data-view="stock"]').evaluate(button=>button.click());await page.waitForFunction(()=>document.getElementById('content').textContent.includes('Vorschau Mehl'));
 const fenced=await page.evaluate(()=>new Promise(resolve=>{document.addEventListener('securitypolicyviolation',event=>resolve(event.violatedDirective==='connect-src'),{once:true});fetch('https://example.invalid/blocked').catch(()=>{});setTimeout(()=>resolve(false),2000);}));assert.equal(fenced,true);
 assert.deepEqual(errors,[]);
 console.log('Actual preview browser passed: HTTPS access cookie, POS login, separate AI workspace/stock rendering, no page errors and browser external-connection fence.');
}catch(error){let message=String(error.message);for(const value of secrets)if(value)message=message.replaceAll(value,'[redacted]');console.error('Preview browser smoke failed: '+message);process.exitCode=1;}
finally{await browser?.close();if(proxy){proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));}if(directory)await rm(directory,{recursive:true,force:true});}
