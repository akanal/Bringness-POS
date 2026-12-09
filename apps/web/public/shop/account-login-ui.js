import {paintPasswordEye,placePasswordEye} from './password-eye.js';
import {requestShopLogin,validShopLogin,shopLoginDestination} from './account-login-client.js';
const key='bringness-shop-token';
const messages={MFA_CANCELLED:'Zwei-Faktor-Anmeldung abgebrochen. Du kannst dich erneut anmelden.',INVALID_INPUT:'Bitte E-Mail und Passwort vollständig eingeben.',INVALID_CREDENTIALS:'E-Mail oder Passwort stimmen nicht. Bitte die Angaben prüfen.',LOGIN_LIMIT:'Zu viele gleichzeitige Anmeldeversuche. Bitte später ausdrücklich erneut versuchen.',SHOP_ACCOUNT_REQUIRED:'Für den Shop wird ein Inhaber- oder Administratorkonto benötigt.',LOGIN_UNAVAILABLE:'Anmeldung derzeit nicht möglich. Bitte später erneut versuchen.',STORAGE_UNAVAILABLE:'Die Anmeldung konnte im Browser nicht gespeichert werden. Bitte die Browsereinstellungen prüfen.',ACCOUNT_CHANGED:'Das Konto hat sich geändert. Bitte erneut anmelden.'};
export function mountShopLogin({host,storage,request=requestShopLogin,hash='',timeoutMs=15000,onAuthenticated,destination=shopLoginDestination(hash),destinationLabel,authenticatedMessage}){
 const d=host.ownerDocument,w=d.defaultView;let generation=0,active=null,timer=null,disposed=false,loggedToken=null,mfaActive=false;
 const el=(tag,text)=>{const e=d.createElement(tag);if(text)e.textContent=text;return e;};
 const form=el('form'),email=el('input'),password=el('input'),toggle=el('button','Passwort anzeigen'),submit=el('button','Anmelden'),note=el('p'),next=el('a','Weiter zur Bestellprüfung');
 const field=(label,input)=>{const e=el('label',label);e.append(input);form.append(e);};
 email.type='email';email.name='email';email.autocomplete='username';email.maxLength=254;email.required=true;email.setAttribute('autocapitalize','none');email.spellcheck=false;
 password.type='password';password.name='password';password.autocomplete='current-password';password.maxLength=128;password.required=true;field('E-Mail',email);field('Passwort',password);
 toggle.type='button';toggle.setAttribute('aria-pressed','false');submit.type='submit';note.setAttribute('role','status');note.tabIndex=-1;next.href=destination;next.referrerPolicy='no-referrer';next.hidden=true;if(hash!=='#review')next.textContent=hash==='#customer'?'Weiter zu Profil und Lieferadressen':hash==='#documents'?'Weiter zu meinen Dokumenten':hash==='#merchant'?'Weiter zum Händlerbereich':hash==='#marketplace'?'Weiter zu Händlerangeboten und Bestellungen':hash==='#licences'?'Weiter zu meinen Lizenzen':'Weiter zum Shop';placePasswordEye(password,toggle);submit.className='action-primary';form.append(submit);host.replaceChildren(form,note,next);
 if(destinationLabel)next.textContent=destinationLabel;
 function mask(){password.type='password';paintPasswordEye(toggle,false);}
 function clear(){password.value='';mask();}
 function stop(message='',preservePassword=false){generation++;active?.abort();active=null;mfaActive=false;w.clearTimeout(timer);timer=null;form.hidden=false;form.setAttribute('aria-busy','false');submit.disabled=false;email.disabled=false;toggle.disabled=false;password.disabled=false;if(preservePassword)mask();else clear();next.hidden=true;loggedToken=null;note.textContent=message;}
 function available(){return !disposed&&host.isConnected&&d.visibilityState!=='hidden'&&w.navigator.onLine!==false;}
 function readToken(){return storage.getItem(key)||'';}
 toggle.onclick=()=>{if(!available()||active)return;const reveal=password.type==='password';password.type=reveal?'text':'password';paintPasswordEye(toggle,reveal);};
 const send=async event=>{
  event.preventDefault();if(!available()||active||form.hidden)return;
  if(!validShopLogin(email.value,password.value)){note.textContent=messages.INVALID_INPUT;mask();return;}
  let original;try{original=readToken();}catch{note.textContent=messages.STORAGE_UNAVAILABLE;mask();return;}
  const credentials={email:email.value,password:password.value},epoch=++generation,controller=new AbortController();active=controller;submit.disabled=true;email.disabled=true;toggle.disabled=true;next.hidden=true;password.disabled=true;mask();form.setAttribute('aria-busy','true');note.textContent='Anmeldung wird geprüft …';
  timer=w.setTimeout(()=>stop('Die Anmeldung hat zu lange gedauert. Bitte ausdrücklich erneut versuchen.',true),timeoutMs);
  try{
   const pending=request({...credentials,signal:controller.signal,onMfaRequired:()=>{if(epoch!==generation)return;mfaActive=true;w.clearTimeout(timer);timer=w.setTimeout(()=>stop('Die Zwei-Faktor-Anmeldung ist abgelaufen. Bitte erneut anmelden.',true),300000);note.textContent='Bitte die Anmeldung mit dem Handy-Code bestätigen.';}});credentials.password='';const result=await pending;if(epoch!==generation||!available())return;
   if(readToken()!==original)throw Object.assign(Error(),{code:'ACCOUNT_CHANGED'});
   try{storage.setItem(key,result.token);if(readToken()!==result.token)throw Error();}catch{throw Object.assign(Error(),{code:'STORAGE_UNAVAILABLE'});}
   clear();form.hidden=true;loggedToken=result.token;next.hidden=false;note.textContent=authenticatedMessage||('Mit deinem Bringness-Konto angemeldet: '+email.value.trim()+'. Du kannst im Shop fortfahren; Händlerrechte und Kontopreise werden im jeweiligen Bereich geprüft.');note.focus();onAuthenticated?.(destination);
  }catch(e){if(epoch===generation&&available()){if(e.code==='ACCOUNT_CHANGED')clear();note.textContent=messages[e.code]||messages.LOGIN_UNAVAILABLE;}}
  finally{credentials.password='';if(epoch===generation){w.clearTimeout(timer);active=null;mfaActive=false;submit.disabled=false;email.disabled=false;toggle.disabled=false;password.disabled=false;mask();form.setAttribute('aria-busy','false');}}
 };
 form.addEventListener('submit',send);
 const hide=()=>stop();w.addEventListener('pagehide',hide);
 const privacy=()=>{if(d.visibilityState==='hidden'){mask();if(active&&!mfaActive)stop('Die Anmeldeprüfung wurde unterbrochen. Deine Eingaben bleiben erhalten. Bitte erneut anmelden.',true);}},offline=()=>stop('Offline. Für die Anmeldung wird eine Verbindung benötigt.',true),change=e=>{if(e.key===key||e.key===null)stop(messages.ACCOUNT_CHANGED);},focus=()=>{if(loggedToken){try{if(readToken()!==loggedToken)stop(messages.ACCOUNT_CHANGED);}catch{stop(messages.STORAGE_UNAVAILABLE);}}};
 next.onclick=e=>{try{if(!available()||!loggedToken||readToken()!==loggedToken){e.preventDefault();stop(messages.ACCOUNT_CHANGED);}}catch{e.preventDefault();stop(messages.STORAGE_UNAVAILABLE);}};
 d.addEventListener('visibilitychange',privacy);w.addEventListener('offline',offline);w.addEventListener('storage',change);w.addEventListener('focus',focus);
 return {dispose(){if(disposed)return;disposed=true;stop();w.removeEventListener('pagehide',hide);form.removeEventListener('submit',send);d.removeEventListener('visibilitychange',privacy);w.removeEventListener('offline',offline);w.removeEventListener('storage',change);w.removeEventListener('focus',focus);host.replaceChildren();}};
}
