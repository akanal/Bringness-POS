(()=>{
  const t=window.guestText||(key=>key);
  const unavailable=()=>t('Keine Hintergrundmeldung möglich. Bitte diese Seite geöffnet lassen.');
  const enabled=()=>t('Mitteilungen aktiviert. Ton und Sperrbildschirm hängen von den Geräteeinstellungen ab.');
  let current=null,config=null,registration=null,subscription=null,generation=0;
  const apple=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const standalone=()=>navigator.standalone===true||window.matchMedia?.('(display-mode: standalone)').matches;
  const api=async(action,data={})=>{const r=await fetch('/api/v1/guest/collection-push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...current,action,...data})});const j=await r.json();if(!r.ok)throw Error(j.error||'Aktivierung fehlgeschlagen');return j};
  function controls(){
    let host=document.getElementById('guestPushControls');if(host)return host;
    host=document.createElement('section');host.id='guestPushControls';host.className='panel';
    const title=document.createElement('h2');title.textContent=t('Abholmeldung');
    const text=document.createElement('p');text.id='guestPushInfo';text.textContent=t('Freiwillig, nur für diese Bestellung. Zuordnung für maximal 24 Stunden.');
    const button=document.createElement('button');button.id='guestPushEnable';button.className='primary';button.textContent=t('Abholmitteilungen erlauben');
    const disable=document.createElement('button');disable.id='guestPushDisable';disable.textContent=t('Mitteilungen für diese Bestellung ausschalten');disable.hidden=true;
    const status=document.createElement('p');status.id='guestPushStatus';status.setAttribute('role','status');
    host.append(title,button,disable,status,text);
    const heading=document.getElementById('heading')?.closest('.panel');
    if(heading)heading.after(host);
    else (document.getElementById('status')?.parentElement||document.body).prepend(host);
    button.onclick=async()=>{
      if(apple()&&!standalone()){status.textContent=unavailable();return}
      if(!('Notification'in window)||!('PushManager'in window)||!('serviceWorker'in navigator)){status.textContent=unavailable();return}
      button.disabled=true;
      try{
        const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
        if(permission!=='granted')throw Error('Mitteilungen nicht erlaubt. Sie können sie in den Browser-Einstellungen freigeben oder diese Seite geöffnet lassen.');
        await navigator.serviceWorker.register('/tisch/sw.js',{scope:'/tisch/'});registration=await navigator.serviceWorker.ready;
        const encoded=config.publicKey.replace(/-/g,'+').replace(/_/g,'/'),raw=atob(encoded+'='.repeat((4-encoded.length%4)%4)),key=Uint8Array.from(raw,c=>c.charCodeAt(0));
        subscription=await registration.pushManager.getSubscription();
        if(subscription?.options?.applicationServerKey){const old=new Uint8Array(subscription.options.applicationServerKey);if(old.length!==key.length||old.some((v,i)=>v!==key[i])){await subscription.unsubscribe();subscription=null}}
        subscription ||= await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
        await api('subscribe',{subscription:subscription.toJSON(),consent:true,language:document.documentElement.lang});
        button.hidden=true;disable.hidden=false;status.textContent=enabled();
      }catch(error){status.textContent=window.Notification?.permission==="denied"?t("Mitteilungen nicht erlaubt. Bitte die Browsereinstellungen prüfen."):unavailable()}finally{button.disabled=false}
    };
    disable.onclick=async()=>{disable.disabled=true;try{await api('disable',{subscription:subscription.toJSON()});disable.hidden=true;button.hidden=false;status.textContent=t('Mitteilungen ausgeschaltet.')}catch(e){status.textContent=e.message}finally{disable.disabled=false}};
    return host;
  }
  async function prepare(order){
    if(!order?.orderId||!order?.requestId)return;
    if(current?.orderId===order.orderId&&current?.requestId===order.requestId&&config)return;
    const currentGeneration=++generation;current={orderId:order.orderId,requestId:order.requestId};
    const query=new URLSearchParams(current).toString();
    try{
      const response=await fetch('/api/v1/guest/collection-push?'+query,{cache:'no-store'});if(response.status===404)return;if(!response.ok)throw Error();
      const result=await response.json();if(currentGeneration!==generation)return;config=result;
      const host=controls(),button=host.querySelector('#guestPushEnable'),status=host.querySelector('#guestPushStatus');button.disabled=!config.publicKey;if(!config.publicKey)status.textContent=unavailable();
      if(apple()&&!standalone()){button.hidden=true;host.querySelector('#guestPushInfo').hidden=true;status.textContent=unavailable();return}
      if('serviceWorker'in navigator&&'Notification'in window&&Notification.permission==='granted'){
        registration=await navigator.serviceWorker.getRegistration('/tisch/');subscription=await registration?.pushManager.getSubscription();
        if(subscription){const state=await api('status',{subscription:subscription.toJSON()});if(state.subscribed){button.hidden=true;host.querySelector('#guestPushDisable').hidden=false;status.textContent=enabled()}}
      }
    }catch{
      if(currentGeneration!==generation)return;
      const host=controls();
      host.querySelector('#guestPushEnable').disabled=true;
      host.querySelector('#guestPushStatus').textContent=unavailable();
    }
  }
  window.addEventListener('bringness-guest-order',event=>prepare(event.detail));
  const params=new URLSearchParams(location.search);prepare({orderId:params.get('orderId'),requestId:params.get('requestId')});
})();
