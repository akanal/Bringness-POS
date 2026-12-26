import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const html=read('apps/web/public/pos/index.html'),diagnostics=read('apps/web/public/pos/diagnostics.js'),auth=read('apps/web/public/pos/auth.js'),app=read('apps/web/public/pos/app.js');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){const w=new JSDOM(html,{url:'https://pos.test/pos/?token=never-export',runScripts:'outside-only'}).window;w.console.error=()=>{};w.eval(diagnostics);return {w,el:id=>w.document.getElementById(id)};}
{
 const {w,el}=fixture();try{
  w.eval(auth);w.bnPosAuth.connect(async()=>{});el('email').value='private@example.test';el('password').value='private-password';
  w.fetch=async()=>({ok:false,status:401,json:async()=>({error:'E-Mail oder Passwort stimmen nicht.'})});el('authForm').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();
  assert.match(el('authMsg').textContent,/POS-LOGIN-AUTH/);assert(!el('authSubmit').disabled);
  let copied;Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}}});el('posDiagnostic').querySelector('button').click();await tick();
  const record=JSON.parse(copied);assert.deepEqual(Object.keys(record).sort(),['code','online','time','version']);assert.equal(record.code,'POS-LOGIN-AUTH');assert(!/private|never-export|password|example|token=/.test(copied));
  w.fetch=async()=>({ok:false,status:429,json:async()=>({error:'Bitte warten.'})});el('forgotPassword').click();await tick();assert.match(el('authMsg').textContent,/POS-RESET-LIMIT/);
  w.fetch=async()=>({ok:true,status:200,json:async()=>({})});el('forgotPassword').click();await tick();assert.match(el('authMsg').textContent,/POS-RESET-RESPONSE/);
  w.fetch=async()=>{throw new w.TypeError('secret raw error');};el('authForm').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();assert.match(el('authMsg').textContent,/POS-LOGIN-NETWORK/);assert(!el('authMsg').textContent.includes('secret'));
  w.navigator.clipboard.writeText=async()=>{throw Error('denied');};el('posDiagnostic').querySelector('button').click();await tick();const text=el('posDiagnostic').querySelector('textarea');assert(!text.hidden);assert(text.readOnly);assert.equal(JSON.parse(text.value).code,'POS-LOGIN-NETWORK');
  w.bnPosDiagnostics.report('CONNECTION','NETWORK');assert.match(el('posDiagnostic').textContent,/POS-LOGIN-NETWORK/);
  el('restaurant').dispatchEvent(new w.Event('change'));assert.equal(el('posDiagnostic'),null);
 }finally{w.close();}
}
{
 const {w,el}=fixture();try{
  w.eval(auth);w.bnPosAuth.connect(async()=>{});el('email').value='private@example.test';let expire;
  w.setTimeout=(fn,ms)=>{assert.equal(ms,60000);expire=fn;return 1;};w.clearTimeout=()=>{};w.fetch=()=>new Promise(()=>{});
  el('forgotPassword').click();await tick();expire();await tick();assert.match(el('authMsg').textContent,/POS-RESET-TIMEOUT/);assert(!el('forgotPassword').disabled);
 }finally{w.close();}
}
{
 const {w,el}=fixture();try{
  w.eval(app);let count=0;w.fetch=async()=>{count++;throw new w.TypeError('private body');};
  await assert.rejects(w.api('/products/private-id',{method:'PUT',body:'secret-customer'}),e=>/POS-SAVE-NETWORK/.test(e.message)&&/Speicherstatus ist unklar/.test(e.message));assert.equal(count,1);
  w.fetch=async()=>({ok:false,status:403,json:async()=>({error:'Keine Freigabe',code:'business-rule',retryAfter:42})});
  await assert.rejects(w.api('/products/private-id'),e=>e.status===403&&e.code==='business-rule'&&e.retryAfter===42&&e.diagnosticCode==='POS-LOAD-ACCESS');
  w.fetch=async()=>({ok:false,status:400,json:async()=>({error:'Betrieb auswählen.'})});
  await assert.rejects(w.api('/ai-price-actions?restaurantId=private-id'),/POS-LOAD-REQUEST/);
  assert.match(el('posDiagnostic').textContent,/Aufruf: \/ai-price-actions/);assert.match(el('posDiagnostic').textContent,/HTTP 400/);
  let loadCopy;Object.defineProperty(w.navigator,'clipboard',{configurable:true,value:{writeText:async text=>{loadCopy=text;}}});
  el('posDiagnostic').querySelector('button').click();await tick();
  assert.equal(JSON.parse(loadCopy).operation,'/ai-price-actions');assert.equal(JSON.parse(loadCopy).httpStatus,400);assert(!loadCopy.includes('private-id'));
  await assert.rejects(w.api('/private-customer/secret-id'),/POS-LOAD-REQUEST/);
  el('posDiagnostic').querySelector('button').click();await tick();assert(!loadCopy.includes('private-customer'));assert(!JSON.parse(loadCopy).operation);
  // A read-only POST can happen automatically on reconnect or input blur.
  for(const operation of ['/orders/checkout/status','/address-check']){
   w.fetch=async()=>({ok:false,status:409,json:async()=>({error:'Synthetische Ablehnung'})});
   await assert.rejects(w.api(operation+'?private-id=secret',{method:'POST',body:'private-body'}),e=>e.status===409&&e.diagnosticCode==='POS-LOAD-REQUEST');
   el('posDiagnostic').querySelector('button').click();await tick();
   assert.equal(JSON.parse(loadCopy).operation,operation);assert.equal(JSON.parse(loadCopy).httpStatus,409);
   assert(!/private-id|private-body|secret/.test(loadCopy));
   w.fetch=async()=>{throw new w.TypeError('private body');};
   await assert.rejects(w.api(operation,{method:'POST'}),e=>e.diagnosticCode==='POS-LOAD-NETWORK'&&!e.message.includes('Speicherstatus ist unklar'));
  }
  w.fetch=async()=>({ok:false,status:400,json:async()=>({error:'Synthetische Ablehnung'})});
  await assert.rejects(w.api('/orders/checkout',{method:'POST'}),e=>e.diagnosticCode==='POS-SAVE-REQUEST');
  el('posDiagnostic').querySelector('button').click();await tick();assert.equal(JSON.parse(loadCopy).operation,'/orders/checkout');assert.equal(JSON.parse(loadCopy).httpStatus,400);
  await assert.rejects(w.api('/products/private-id',{method:'PUT'}),e=>e.diagnosticCode==='POS-SAVE-REQUEST');
  el('posDiagnostic').querySelector('button').click();await tick();assert(!JSON.parse(loadCopy).operation);assert(!loadCopy.includes('private-id'));
  w.fetch=async()=>({ok:true,status:200,json:async()=>null});await assert.rejects(w.api('/bootstrap'),/POS-LOAD-RESPONSE/);
  let restored=0;w.addEventListener('bringness:pos-restored',()=>restored++);
  w.bnPosDiagnostics.clear();w.fetch=async()=>({ok:true,status:200,json:async()=>({status:'bad',database:'bad'})});await w.checkConnection();assert.match(el('posDiagnostic').textContent,/POS-CONNECTION-SERVER/);
  w.fetch=async()=>({ok:true,status:200,json:async()=>({status:'ok',database:'ok'})});await w.checkConnection();assert.equal(el('posDiagnostic'),null,'recovered connection no longer shows obsolete error');
  w.bnPosDiagnostics.report('LOAD','SERVER');await w.checkConnection();assert.match(el('posDiagnostic').textContent,/POS-LOAD-SERVER/,'health recovery preserves unrelated error');w.bnPosDiagnostics.clear();
  assert.equal(restored,1,'only a transition to healthy triggers receipt recovery');
  let checks=0;w.fetch=async()=>{if(++checks===1)throw new w.DOMException('timeout','AbortError');return {ok:true,status:200,json:async()=>({status:'ok',database:'ok'})}};await w.checkConnection();assert.equal(checks,2);assert.equal(el('posDiagnostic'),null,'transient health timeout is retried');
  const error=new w.Error('Original');error.commandId='private-order';error.pending=true;const decorated=w.bnPosDiagnostics.decorate(error,'SAVE');assert.equal(decorated,error);assert.equal(decorated.commandId,'private-order');assert(decorated.pending);assert.equal(w.bnPosDiagnostics.decorate(error,'LOAD'),error);assert.equal(error.message.match(/POS-/g).length,1);
  w.bnPosDiagnostics.report('private-path','secret-token');assert.match(el('posDiagnostic').textContent,/POS-LOAD-FAILED/);assert(!el('posDiagnostic').textContent.includes('secret'));
  w.dispatchEvent(new w.StorageEvent('storage',{key:'bringness-pos-token'}));assert.equal(el('posDiagnostic'),null);
  // Late Clipboard failure must not redisplay cleared diagnostics.
  let reject;Object.defineProperty(w.navigator,'clipboard',{value:{writeText:()=>new Promise((_,r)=>reject=r)}});w.bnPosDiagnostics.report('LOAD','SERVER');el('posDiagnostic').querySelector('button').click();w.bnPosDiagnostics.clear();reject(Error());await tick();assert.equal(el('posDiagnostic'),null);
 }finally{w.close();}
}
{
 const {w,el}=fixture();try{
  for(const scope of ['DISPLAY','PERSONNEL','CATALOG','TAX','AVAILABILITY']){
   let calls=0;w.fetch=async()=>{calls++;throw new w.TypeError('private-customer-token');};
   await assert.rejects(w.bnPosDiagnostics.jsonRequest(scope,'/private-customer',{method:'POST',body:'private-secret'}),e=>e.diagnosticCode==='POS-'+scope+'-NETWORK'&&/Speicherstatus ist unklar/.test(e.message)&&!e.message.includes('private'));
   assert.equal(calls,1);
   w.fetch=async()=>({ok:false,status:403,json:async()=>({error:'Keine Freigabe',code:'locked',retryAfter:12})});
   await assert.rejects(w.bnPosDiagnostics.jsonRequest(scope,'/private-customer'),e=>e.status===403&&e.code==='locked'&&e.retryAfter===12&&e.diagnosticCode==='POS-'+scope+'-ACCESS');
   w.fetch=async()=>({ok:false,status:401,json:async()=>{throw Error('html');}});
   await assert.rejects(w.bnPosDiagnostics.jsonRequest(scope,'/private-customer'),e=>e.diagnosticCode==='POS-'+scope+'-AUTH');
   w.fetch=async()=>({ok:true,status:200,json:async()=>null});
   await assert.rejects(w.bnPosDiagnostics.jsonRequest(scope,'/private-customer',{method:'PUT'}),e=>e.diagnosticCode==='POS-'+scope+'-RESPONSE'&&/Speicherstatus ist unklar/.test(e.message));
   w.fetch=async()=>({ok:true,status:200,json:async()=>({saved:true})});
   assert.equal((await w.bnPosDiagnostics.jsonRequest(scope,'/private-customer',{method:'POST'})).saved,true);
  }
  w.bnPosDiagnostics.clear();let reject;w.fetch=()=>new Promise((_,r)=>reject=r);
  const pending=w.bnPosDiagnostics.jsonRequest('PERSONNEL','/private');w.localStorage.setItem('bringness-pos-token','new-session');reject(new w.TypeError('private'));
  await assert.rejects(pending);assert.equal(el('posDiagnostic'),null,'old session cannot report into new session');
  let sent;w.fetch=async(url,options)=>{sent=options;return {ok:true,json:async()=>({ok:true})}};
  const headers={'x-personnel-unlock':'private-unlock'},body='private-body';await w.bnPosDiagnostics.jsonRequest('PERSONNEL','/private',{method:'POST',headers,body});assert.equal(sent.headers,headers);assert.equal(sent.body,body);
 }finally{w.close();}
}
assert(html.indexOf('/pos/diagnostics.js?')<html.indexOf('/pos/auth.js?'));
console.log('POS diagnostics passed: auth/reset/network/deadline, API status preservation, unknown write status, no retries, fixed privacy fields, clipboard fallback, stale-copy and scope clearing.');

{
 const {w,el}=fixture();try{
  w.eval(app);
  for(const [path,scope] of [['/trade/prices','TRADE'],['/pos-inventory','STOCK']]){
   let calls=0;w.fetch=async()=>{calls++;throw new w.TypeError('secret-body');};
   await assert.rejects(w.api(path,{method:'POST',body:'private'}),error=>error.diagnosticCode==='POS-'+scope+'-NETWORK'&&/Speicherstatus ist unklar/.test(error.message));assert.equal(calls,1);
  }
  w.setTimeout=(fn,ms)=>{if(ms<=1000){queueMicrotask(fn);return 0;}return 1;};w.clearTimeout=()=>{};let calls=0;
  w.fetch=async()=>{if(calls++===0)return {ok:true,status:202,json:async()=>({commandId:'private-command',pending:true})};throw new w.TypeError('lost poll');};
  await assert.rejects(w.api('/products/private',{method:'POST',body:'private'}),error=>error.pending===true&&error.commandId==='private-command'&&error.diagnosticCode==='POS-STOCK-NETWORK');assert.equal(calls,2);
  w.fetch=async()=>({ok:false,status:403,json:async()=>({error:'Kein Zugriff',code:'LOCKED',retryAfter:3})});
  await assert.rejects(w.bnPosDiagnostics.pdfRequest('TRADE','/private',{headers:{authorization:'private'}}),error=>error.status===403&&error.code==='LOCKED'&&error.retryAfter===3&&error.diagnosticCode==='POS-TRADE-ACCESS');
  for(const blob of [new w.Blob([],{type:'application/pdf'}),new w.Blob(['private html'],{type:'text/html'})]){w.fetch=async()=>({ok:true,blob:async()=>blob});await assert.rejects(w.bnPosDiagnostics.pdfRequest('TRADE','/private'),error=>error.diagnosticCode==='POS-TRADE-RESPONSE');}
  const blob=new w.Blob(['%PDF-fixture'],{type:'application/pdf'}),headers={authorization:'private'};let sent;
  w.fetch=async(url,options)=>{sent=options;return {ok:true,blob:async()=>blob};};assert.equal(await w.bnPosDiagnostics.pdfRequest('TRADE','/private',{headers}),blob);assert.equal(sent.headers,headers);
  w.bnPosDiagnostics.clear();let reject;w.fetch=()=>new Promise((_,r)=>reject=r);const pending=w.bnPosDiagnostics.pdfRequest('TRADE','/private');w.localStorage.setItem('bringness-pos-token','new');reject(new w.TypeError('private'));await assert.rejects(pending);assert.equal(el('posDiagnostic'),null);
 }finally{w.close();}
}
console.log('Stock/trade diagnostics passed: uncertain count replay, stock polling metadata, scoped actions, PDF validation/status and stale-session privacy.');

{
 const {w}=fixture();try{
  for(const method of ['jsonRequest','pdfRequest']){
   w.fetch=async()=>{throw Object.assign(Error('private timeout'),{name:'TimeoutError'});};
   await assert.rejects(w.bnPosDiagnostics[method]('TRADE','/private'),error=>error.diagnosticCode==='POS-TRADE-TIMEOUT');
  }
 }finally{w.close();}
}

{
 const {w,el}=fixture();try{
  const owner='test-owner-session',saved='a'.repeat(64),fresh='b'.repeat(64),next='c'.repeat(64),expiry=new Date(Date.now()+3600000).toISOString();
  const area=w.document.createElement('div');area.id='moduleBody';w.document.body.append(area);
  w.localStorage.setItem('bringness-pos-token',owner);w.localStorage.setItem('bringness-owner-app-admin',JSON.stringify({unlockToken:saved,expiresAt:expiry}));
  w.matchMedia=()=>({matches:true});w.alert=()=>assert.fail('Unexpected alert');
  const calls=[];let resolveRestore,restoring=true,wrong=true,revoked=false;
  const response=(status,body)=>({ok:status<400,status,json:async()=>body});
  w.fetch=async(path,options={})=>{
   const grant=new w.Headers(options.headers).get('x-personnel-unlock');calls.push({path,grant});
   if(path==='/api/v1/personnel/access')return response(200,{configured:true,canManage:true,ownerAppEligible:true});
   if(path==='/api/v1/personnel/touch'){
    if(restoring){restoring=false;return new Promise(resolve=>{resolveRestore=resolve;});}
    return revoked?response(403,{error:'Verwaltungs-PIN erforderlich'}):response(200,{ok:true});
   }
   if(path==='/api/v1/personnel/owner-app-unlock')return wrong?response(403,{error:'Kontokennwort stimmt nicht'}):response(200,{unlockToken:revoked?next:fresh,expiresAt:expiry});
   return response(200,{ok:true});
  };
  w.eval(read('apps/web/public/pos/personnel.js'));
  const opening=w.ensurePersonnelAccess();await tick();assert(resolveRestore);
  await w.fetch('/api/v1/billing/profile',{headers:{authorization:'Bearer '+owner}});
  assert.equal(calls.at(-1).grant,null,'unverified restored token must never reach another API');
  resolveRestore(response(403,{error:'Verwaltungs-PIN erforderlich'}));await tick();
  const submit=async password=>{const form=w.document.querySelector('.personnel-dialog form');assert(form);form.querySelector('input').value=password;form.dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();};
  assert.equal(el('posDiagnostic'),null,'expired saved grant is normal renewal, not a global fault');
  await submit('incorrect');assert.match(w.document.querySelector('.personnel-dialog [data-message]').textContent,/Kontokennwort stimmt nicht/);
  assert.equal(el('posDiagnostic'),null,'incorrect password belongs to its own dialog');
  wrong=false;await submit('synthetic');assert.equal(await opening,true);
  assert.equal(JSON.parse(w.localStorage.getItem('bringness-owner-app-admin')).unlockToken,fresh);
  assert.equal(el('posDiagnostic'),null);
  w.personnelViewChanged('einstellungen');w.personnelViewChanged('kasse');
  assert(!calls.some(c=>c.path.endsWith('/lock')||c.path.endsWith('/release')));
  assert.equal(await w.ensurePersonnelAccess(),true);
  w.personnelViewChanged('einstellungen');revoked=true;
  const reopened=w.ensurePersonnelAccess();await tick();
  assert.equal(el('posDiagnostic'),null);assert.match(el('moduleBody').textContent,/erneut freigeben/i);
  assert(calls.some(c=>c.path.endsWith('/release')&&c.grant===fresh));await submit('synthetic');assert.equal(await reopened,true);
  assert.equal(JSON.parse(w.localStorage.getItem('bringness-owner-app-admin')).unlockToken,next);
  // Real authorization failures elsewhere remain visible, with only allowlisted operation and status.
  w.fetch=async()=>response(403,{error:'Keine Berechtigung'});
  await assert.rejects(w.bnPosDiagnostics.jsonRequest('PERSONNEL','/api/v1/personnel/employees?restaurantId=private-id'),/POS-PERSONNEL-ACCESS/);
  assert.match(el('posDiagnostic').textContent,/Aufruf: \/employees/);assert.match(el('posDiagnostic').textContent,/HTTP 403/);assert(!el('posDiagnostic').textContent.includes('private-id'));
 }finally{w.close();}
}
{
 const {w}=fixture();try{
  w.localStorage.setItem('bringness-pos-token','test-owner');w.matchMedia=()=>({matches:false});w.alert=()=>assert.fail('Unexpected alert');
  const calls=[],pinGrant='d'.repeat(64);
  w.fetch=async(path,options={})=>{calls.push({path,grant:new w.Headers(options.headers).get('x-personnel-unlock')});return {ok:true,status:200,json:async()=>path.endsWith('/access')?{configured:true,canManage:true,ownerAppEligible:true}:path.endsWith('/unlock')?{unlockToken:pinGrant}:{ok:true}};};
  w.eval(read('apps/web/public/pos/personnel.js'));const opening=w.ensurePersonnelAccess();await tick();
  const form=w.document.querySelector('.personnel-dialog form');assert(form);form.querySelector('input').value='123456';form.dispatchEvent(new w.Event('submit',{cancelable:true}));assert.equal(await opening,true);
  w.personnelViewChanged('einstellungen');w.personnelViewChanged('kasse');await tick();
  assert(!calls.some(c=>c.path.endsWith('/release')&&c.grant===pinGrant),'8-hour grant not released on view change');assert(!calls.some(c=>c.path.endsWith('/lock')));
 }finally{w.close();}
}
console.log('Personnel access recovery passed: no unverified token leakage, expired/revoked grant recovery, password feedback, isolated automatic release and safe actionable diagnostics.');
