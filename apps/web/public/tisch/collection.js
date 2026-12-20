(()=>{
  const t=window.guestText||(key=>key);
  const params=new URLSearchParams(location.search);
  const code=params.get("code")||params.get("collection");
  if(!code)return;
  const key="bringness-collection-"+code;
  let orders=[],audio=null,busy=false,mode="restaurant";
  try{orders=JSON.parse(sessionStorage.getItem(key)||"[]").filter(o=>o.orderId&&o.requestId).slice(-40)}catch{}
  // Keep the order capability in the return URL as well as session storage.
  const urlOrder=params.get('orderId'),urlRequest=params.get('requestId'),valid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if(valid.test(urlOrder||'')&&valid.test(urlRequest||'')&&!orders.some(o=>o.orderId===urlOrder))orders.push({orderId:urlOrder,requestId:urlRequest,number:null});
  const save=()=>{try{sessionStorage.setItem(key,JSON.stringify(orders))}catch{}};
  function unlock(){
    try{const C=window.AudioContext||window.webkitAudioContext;if(C){audio ||= new C();audio.resume().catch(()=>{})}}catch{}
  }
  document.addEventListener("pointerdown",unlock,{passive:true});
  function signal(){
    try{
      if(audio?.state==="running"){
        const start=audio.currentTime;
        [880,1174,880].forEach((hz,i)=>{
          const o=audio.createOscillator(),g=audio.createGain(),t=start+i*.28;
          o.frequency.value=hz;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.18,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.23);
          o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.25);
        });
      }
    }catch{}
    try{navigator.vibrate?.([300,100,300])}catch{}
  }
  function currentOrders(){
    const id=new URLSearchParams(location.search).get("orderId");
    return id?orders.filter(o=>o.orderId===id):orders;
  }
  function renderDeposit(){
    let host=document.getElementById('guestDepositSummary');const deposited=currentOrders().filter(o=>Number.isSafeInteger(o.depositCents)&&o.depositCents>0).slice(-10);
    if(!host&&!deposited.length)return;
    if(!host){host=document.createElement('div');host.id='guestDepositSummary';host.setAttribute('aria-live','polite');host.style.cssText='margin:16px 0;padding:16px;border:1px solid #d6dde5;border-radius:12px';(document.getElementById('status')?.parentElement||document.body).appendChild(host)}
    host.replaceChildren();for(const o of deposited){const p=document.createElement('p');p.textContent=(window.guestText?t('Bestellnummer'):'Bestellung')+' '+o.number+' · '+t('Pfand')+': '+(o.depositCents/100).toLocaleString(document.documentElement?.lang||'de-DE',{style:'currency',currency:'EUR'})+(window.guestText?' ('+t('im Gesamtbetrag enthalten')+')':' (im Bestellbetrag enthalten)');host.appendChild(p)}host.hidden=!deposited.length;
  }
  function render(){
    const active=new URLSearchParams(location.search).has("orderId")&&currentOrders()[0];
    if(active)window.showGuestNumber?.(active.number);
    renderDeposit();
    let host=document.getElementById("guestCollection");
    if(mode!=="pickup"&&!orders.some(o=>o.mode==="pickup")){if(host)host.hidden=true;return;}
    if(!host){host=document.createElement("div");host.id="guestCollection";host.setAttribute("aria-live","polite");host.style.cssText="margin:16px 0;padding:18px;background:#fff3e7;border-radius:14px;font-size:20px;font-weight:700";(document.getElementById("status")?.parentElement||document.body).appendChild(host)}
    host.replaceChildren();
    const visible=currentOrders().filter(o=>o.mode==="pickup"&&(!o.closed||o.ready)).slice(-10);
    if(!visible.length){host.textContent=window.guestText?"":"Abholung am Tresen";host.hidden=true;return}
    host.hidden=false;for(const o of visible){
      const row=document.createElement("p");row.style.margin="8px 0";
      row.textContent=o.ready?"✓ "+o.number+" · "+t("Bitte am Tresen abholen"):(window.guestText?t("Bestellnummer"):"Bestellung")+" "+o.number+" · "+t("Wird zubereitet. Bitte diese Seite für die Abholmeldung geöffnet lassen.");
      host.appendChild(row);
    }
    host.style.background=visible.some(o=>o.ready)?"#dcfce7":"#fff3e7";

  }
  window.addEventListener("bringness-guest-order",event=>{
    const d=event.detail;if(!d?.orderId||!d?.requestId)return;
    try{const next=new URL(location.href);next.searchParams.set('orderId',d.orderId);next.searchParams.set('requestId',d.requestId);history.replaceState(null,'',next.pathname+next.search+next.hash)}catch{}
    if(!orders.some(o=>o.orderId===d.orderId))orders.push({...d,number:d.number||d.orderId.slice(0,8).toUpperCase(),mode});
    orders=orders.slice(-40);save();window.showGuestNumber?.(d.number);poll();
  });
  async function poll(){
    if(busy||document.hidden)return;busy=true;
    try{
      for(const o of orders){
        if(o.collected||o.closed&&!o.ready)continue;
        const r=await fetch("/api/v1/guest/collection?orderId="+encodeURIComponent(o.orderId)+"&requestId="+encodeURIComponent(o.requestId),{cache:"no-store"});
        if(!r.ok)continue;
        const j=await r.json();Object.assign(o,j);
        if(o.mode==="pickup"&&o.ready&&!o.notified){signal();o.notified=true}
      }
      save();render();
    }catch{}finally{busy=false}
  }
  fetch("/api/v1/guest/service-mode?code="+encodeURIComponent(code),{cache:"no-store"}).then(async r=>{if(r.ok){mode=(await r.json()).mode;render()}}).catch(()=>{});
  if(urlOrder)render();
  setInterval(poll,4000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)poll()});poll();
})();
