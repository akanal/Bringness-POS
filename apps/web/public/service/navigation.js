(()=>{
'use strict';
// Browser/Android Back unwinds an open app panel without leaving the service app.
// This records UI state only; it never replays requests, credentials or form values.
const token=()=>localStorage.getItem('bringness-waiter-token');
const selectors=['#serviceMore','#serviceBell','#accessSettings','#signalSettings','#myTimes','#teamSwaps','#shiftAlarm','#serviceTasks','#tableTeam','#myAbsences>details:nth-of-type(1)','#myAbsences>details:nth-of-type(2)','#homeTeamDialog','#detail','#productDialog'];
let restoring=false,scheduled=false,activeSession=token(),last='[]',inPos=false,scope=crypto.randomUUID();
const visible=el=>!!el&&!el.closest('[hidden]')&&!el.parentElement?.closest('details:not([open])');
const snapshot=()=>[...inPos?['@pos']:[],...selectors.filter(s=>{const el=document.querySelector(s);return visible(el)&&(el.matches('details,dialog')?el.open:true);})];
function remember(){
 scheduled=false;if(restoring)return;
 const session=token();if(session!==activeSession){clear();return;}
 const panels=snapshot(),key=JSON.stringify(panels);if(key===last)return;
 const before=JSON.parse(last);last=key;
 // A close action returns to the preceding UI state; it must not create another
 // forward step that would reopen the same panel on the next Back press.
 const state={...(history.state||{}),serviceUI:{scope,panels}};
 if(panels.some(p=>!before.includes(p)))history.pushState(state,'');else history.replaceState(state,'');
}
function queue(){if(!scheduled){scheduled=true;queueMicrotask(remember);}}
function clear(){inPos=false;activeSession=token();scope=crypto.randomUUID();last='[]';history.replaceState({...history.state,serviceUI:{scope,panels:[]}},'');}
window.bnServiceNavigation={clear};clear();
new MutationObserver(queue).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','hidden']});
window.addEventListener('popstate',event=>{
 restoring=true;
 const state=event.state?.serviceUI,panels=state?.scope===scope&&activeSession===token()?state.panels||[]:[];
 inPos=panels.includes('@pos');window.bnServiceHome?.setPos(inPos);
 for(const selector of selectors){const el=document.querySelector(selector);if(!el)continue;const open=panels.includes(selector);
  if(el.tagName==='DIALOG'){if(!open&&el.open)el.close();else if(open&&!el.open&&visible(el))el.showModal();}
  else if(el.tagName==='DETAILS')el.open=open;
  else el.hidden=!open;
 }
 last=JSON.stringify(snapshot());activeSession=token();
 // Details toggle events are queued by the browser after the attribute mutation.
 setTimeout(()=>{restoring=false;last=JSON.stringify(snapshot());},0);
});
document.addEventListener('click',event=>{if(event.target.closest('[data-home-action=pos]')&&document.body.classList.contains('service-pos-view')){inPos=true;queue();}});
document.getElementById('serviceBack')?.addEventListener('click',()=>{if(history.state?.serviceUI?.scope===scope&&inPos)history.back();else window.bnServiceHome?.setPos(false);});
window.addEventListener('storage',e=>{if(e.key==='bringness-waiter-token'||e.key===null)clear();});
})();
