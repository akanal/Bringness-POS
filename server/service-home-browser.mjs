import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
const playwright=await import(process.env.CENTER_TEST_PLAYWRIGHT||'playwright');
const browser=await playwright[process.env.CENTER_TEST_BROWSER||'chromium'].launch({headless:true,...process.env.SERVICE_BROWSER_EXECUTABLE?{executablePath:process.env.SERVICE_BROWSER_EXECUTABLE,args:['--no-sandbox']}:{}});
const root=new URL('../apps/web/public/',import.meta.url),rid='11111111-1111-4111-8111-111111111111';
try{
 for(const width of [390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],writes=[];let duty='off',sick=false;
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url()),p=url.pathname;
   if(p.startsWith('/api/')){
    const body=request.postDataJSON();if(request.method()==='POST')writes.push({p,body});
    const response=p==='/api/v1/waiter/bootstrap'?{name:'Yasemin Kanal',email:'service@example.test',employee:{id:'employee-a',restaurant_id:rid,restaurant_name:'Testbistro',stamp_pin_digits:4,duty_state:duty},tables:[],products:[]}:
     p==='/api/v1/waiter/duty'?{shifts:[{starts_at:new Date(Date.now()+3600000).toISOString(),ends_at:new Date(Date.now()+7200000).toISOString(),note:'Terrasse'}],absences:sick?[{id:'absence-a',kind:'sick',state:'approved',ends_at:null}]:[]}:
     p==='/api/v1/service-team'?{coworkers:[{id:'employee-b',display_name:'Kollegin'}],schedules:[],swaps:[],orders:[],requests:[],messages:[],tables:[]}:
     p==='/api/v1/staff/recovery'?{message:'Link wurde per E-Mail angefordert.'}:p.includes('/qr-orders')?{orders:[]}:p.includes('/display-queue')?{orders:[]}:p.includes('/extras')?{extras:[]}:p.includes('/alerts')?{orders:[],serverTime:new Date().toISOString(),dutyState:duty}:{ok:true};
    if(p==='/api/v1/waiter/duty'&&request.method()==='POST'){sick=true;return route.fulfill({json:{message:'Krankmeldung gespeichert.'}});}
    return route.fulfill({json:response});
   }
   if(p==='/service/'||p==='/service/index.html')return route.fulfill({contentType:'text/html',body:(await readFile(new URL('service/index.html',root),'utf8')).replace('</body>','<script src="/service/duty-planning.js"></script><script src="/service/presence.js"></script></body>')});
   if(p.endsWith('.js')||p.endsWith('.css')){try{return await route.fulfill({contentType:p.endsWith('.js')?'text/javascript':'text/css',body:await readFile(new URL('.'+p,root),'utf8')});}catch{}}
   return route.abort();
  });
  await page.addInitScript(()=>localStorage.setItem('bringness-waiter-token','fixture'));
  await page.goto('https://service.test/service/');await page.locator('.home-shift').waitFor();
  assert.match(await page.locator('#homeGreeting').innerText(),/Yasemin/);assert.equal(await page.locator('#serviceAvatar').innerText(),'YK');
  if(process.env.RUNNER_TEMP){const dir=join(process.env.RUNNER_TEMP,'module-previews');await mkdir(dir,{recursive:true});await page.screenshot({path:join(dir,'service-home-'+(process.env.CENTER_TEST_BROWSER||'chromium')+'-'+width+'.png')});}
  assert(await page.locator('#serviceHome').isVisible());assert.match(await page.locator('#homePosState').innerText(),/einstempeln/);
  await page.locator('[data-home-action=schedule]').click();await page.locator('#myTimes').waitFor({state:'visible'});await page.locator('#serviceMore > summary').click();
  await page.locator('#serviceBell > summary').click();await page.locator('#signalTone').waitFor({state:'visible'});await page.locator('#signalTone').selectOption('bell');assert.equal(await page.locator('#signalTone').inputValue(),'bell');
  await page.locator('#serviceBell > summary').click();await page.locator('[data-home-action=team]').click();await page.locator('#homeTeamList').getByText('Kollegin',{exact:true}).waitFor();await page.locator('[data-home-close]').click();
  page.on('dialog',dialog=>dialog.accept());await page.locator('[data-home-action=sick]').click();await page.locator('[data-action=sick]').waitFor({state:'visible'});await page.locator('[data-action=sick]').click();await page.locator('[data-action=return]').waitFor();assert.equal(writes.filter(x=>x.p==='/api/v1/waiter/duty').length,1);
  assert.equal(await page.locator('[data-home-action=schedule]').count(),1);assert.equal(await page.locator('[data-home-action=schedule]').innerText(),'Mein Dienstplan');assert.equal(await page.locator('[data-home-action=swap]').count(),0);assert.equal(await page.getByText('Alle ansehen',{exact:true}).count(),0);
  await page.locator('#teamSwaps > summary').click();await page.locator('#teamSwapForm').waitFor({state:'visible'});
  await page.locator('#serviceMore > summary').click();await page.locator('#serviceAvatar').click();await page.locator('#accessSettings').waitFor({state:'visible'});
  for(const [id,kind]of [['moreForgotPassword','password'],['moreForgotPin','pin']]){await page.locator('#'+id).click();await page.getByText('Link wurde per E-Mail angefordert.',{exact:true}).waitFor();assert.equal(writes.at(-1).body.kind,kind);assert(await page.locator('#accessRecoveryMessage').isVisible());}
  await page.goBack();await page.waitForFunction(()=>!document.querySelector('#serviceMore').open);
  await page.locator('[data-home-action=team]').click();await page.locator('#homeTeamList').getByText('Kollegin',{exact:true}).waitFor();await page.goBack();await page.waitForFunction(()=>!document.querySelector('#homeTeamDialog').open);
  await page.locator('#serviceAvatar').click();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width);
  await page.locator('#logout').click();await page.locator('#login').waitFor({state:'visible'});assert(!await page.locator('#serviceHome').isVisible());assert.equal(await page.locator('#homeTeamList').innerText(),'');
  // Re-enter with active duty using the actual bootstrap and POS script chain.
  duty='working';await page.reload();await page.locator('.home-shift').waitFor();assert.match(await page.locator('#homePosState').innerText(),/Service öffnen/);assert(!await page.locator('#app').isVisible());assert(!await page.locator('#standby').isVisible());await page.locator('[data-home-action=pos]').click();assert(await page.locator('#app').isVisible());assert(!await page.locator('#serviceHome').isVisible());assert(await page.locator('#serviceBack').isVisible());assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'POS header overflow at '+width);await page.evaluate(()=>load());assert(await page.locator('#app').isVisible());assert(!await page.locator('#serviceHome').isVisible());await page.goBack();await page.locator('#serviceHome').waitFor({state:'visible'});assert(!await page.locator('#app').isVisible());await page.locator('[data-home-action=pos]').click();await page.locator('#serviceBack').click();await page.locator('#serviceHome').waitFor({state:'visible'});assert(!await page.locator('#app').isVisible());
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Service home native browser passed at 390/768/1280: full app bootstrap, bell, own sickness confirmation, shift swap, team dialog, logout, active/off duty and no overflow.');
}finally{await browser.close();}
