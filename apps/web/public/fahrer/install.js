(()=>{
const box=document.getElementById("installBox"),btn=document.getElementById("installApp"),hint=document.getElementById("installHint"),fallback=document.getElementById("installFallback");
if(!box||!btn)return;
if("serviceWorker" in navigator)navigator.serviceWorker.register("/fahrer/sw.js?v=fahrer-navigation-passkey-20261229-v11",{scope:"/fahrer/"}).then(reg=>reg.update()).catch(()=>{});
const standalone=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
if(standalone){box.hidden=true;return}
let deferred=null;
const activating=()=>/(?:^|[#&])(?:activate|login)=/.test(location.hash)||document.getElementById("activation")?.hidden===false;
function refresh(){const wait=activating();btn.disabled=wait;btn.textContent=wait?"Nach Anmeldung installieren":"Fahrer-App installieren";if(hint)hint.textContent=wait?"Bestätige zunächst oben deine Anmeldung. Danach kannst du die App ohne App Store installieren.":"Kein App Store nötig: Tippe auf Installieren und bestätige. Die App erscheint dann auf deinem Startbildschirm."}
addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferred=e;refresh()});
addEventListener("appinstalled",()=>{box.hidden=true});
addEventListener("hashchange",refresh);setInterval(refresh,1000);refresh();
btn.addEventListener("click",async()=>{if(activating()){refresh();return}if(deferred){deferred.prompt();const choice=await deferred.userChoice.catch(()=>null);deferred=null;if(choice&&choice.outcome==="accepted"){if(hint)hint.textContent="Installation gestartet. Öffne die Bringness Fahrer-App danach vom Startbildschirm.";btn.hidden=true;return}}if(fallback){fallback.hidden=false;fallback.scrollIntoView({behavior:"smooth",block:"nearest"})}else if(hint){hint.textContent="Im Browser-Menü: Zum Startbildschirm hinzufügen / App installieren."}});
})();
