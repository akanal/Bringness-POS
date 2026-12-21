(()=>{
  const t=window.guestText||(key=>key);
  const unavailable=()=>t('Keine Hintergrundmeldung möglich. Bitte diese Seite geöffnet lassen.');
  const enabled=()=>t('Mitteilungen aktiviert. Ton und Sperrbildschirm hängen von den Geräteeinstellungen ab.');
  let current=null,config=null,subscription=null;
  const apple=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const standalone=()=>navigator.standalone===true||window.matchMedia?.('(display-mode: standalone)').matches;
  const blocked=()=>t('Mitteilungen nicht erlaubt. Bitte die Browsereinstellungen prüfen.');
  const permissionHelp=()=>t('Öffnen Sie die Browsereinstellungen für bringness.de und erlauben Sie Benachrichtigungen. Prüfen Sie unter Android auch die Benachrichtigungen für Ihren Browser. Kehren Sie anschließend hierher zurück und tippen Sie erneut. Bis dahin diese Seite für die Abholanzeige geöffnet lassen.');
  function showBlocked(button,status){
    button.textContent=t('Freigabe erneut prüfen');
    status.textContent=blocked()+' '+permissionHelp();
  }
  const unsupported=()=>t('Bitte diese Seite direkt in Chrome oder Firefox öffnen. Hier sind keine Hintergrundmeldungen möglich.');
  const retry=()=>t('Verbindung fehlgeschlagen. Bitte erneut versuchen.');
  const waiting=()=>t('Mitteilungen werden eingerichtet …');
  function bounded(task){
    let timer;
    return Promise.race([task,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('timeout')),15000);
    })]).finally(()=>clearTimeout(timer));
  }
  async function request(order,action,data={}){
    const base='/api/v1/guest/collection-push';
    const response=await fetch(action?base:base+'?'+new URLSearchParams(order),action?{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({...order,action,...data})
    }:{cache:'no-store'});
    if(!response.ok)throw Object.assign(Error('push'),{status:response.status});
    return response.json();
  }
  const api=(...args)=>bounded(request(...args));
  function explain(error){
    if(window.Notification?.permission==='denied')return blocked();
    if(error?.name==='NotSupportedError')return unsupported();
    if(error?.status===404||error?.status===503)return unavailable();
    return retry();
  }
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
      if(button.disabled||!current)return;
      if(apple()&&!standalone()){status.textContent=unavailable();return}
      if(!window.Notification||!window.PushManager||!navigator.serviceWorker){
        status.textContent=unsupported();return;
      }
      if(Notification.permission==='denied'){showBlocked(button,status);return}
      const order=current;
      button.disabled=true;
      status.textContent=waiting();
      try{
        // Browser permission must be requested inside the user's tap.
        const permission=Notification.permission==='default'?await bounded(Notification.requestPermission()):Notification.permission;
        if(current!==order)return;
        if(permission!=='granted'){
          if(permission==='denied')showBlocked(button,status);
          else status.textContent=t('Freigabe nicht bestätigt. Bitte erneut tippen.');
          return;
        }
        if(!config?.publicKey){
          const fresh=await api(order);
          if(current!==order)return;
          config=fresh;
        }
        if(!config.publicKey){status.textContent=unavailable();return}
        await bounded(navigator.serviceWorker.register('/tisch/sw.js',{scope:'/tisch/'}));
        const reg=await bounded(navigator.serviceWorker.ready);
        if(current!==order)return;
        const encoded=config.publicKey.replace(/-/g,'+').replace(/_/g,'/');
        const raw=atob(encoded+'='.repeat((4-encoded.length%4)%4));
        const key=Uint8Array.from(raw,c=>c.charCodeAt(0));
        let sub=await bounded(reg.pushManager.getSubscription());
        if(sub?.options?.applicationServerKey){
          const old=new Uint8Array(sub.options.applicationServerKey);
          if(old.length!==key.length||old.some((v,i)=>v!==key[i])){
            await bounded(sub.unsubscribe());sub=null;
          }
        }
        sub ||= await bounded(reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key}));
        if(current!==order)return;
        const saved=await api(order,'subscribe',{subscription:sub.toJSON(),consent:true,language:document.documentElement.lang});
        if(current!==order)return;
        if(!saved.subscribed)throw Error('subscription');
        subscription=sub;
        button.hidden=true;disable.hidden=false;status.textContent=enabled();
      }catch(error){
        if(current===order){config=null;if(window.Notification?.permission==='denied')showBlocked(button,status);else status.textContent=explain(error)}
      }finally{if(current===order)button.disabled=false}
    };
    disable.onclick=async()=>{
      const order=current;
      disable.disabled=true;
      try{
        await api(order,'disable',{subscription:subscription.toJSON()});
        if(current!==order)return;
        disable.hidden=true;button.hidden=false;status.textContent=t('Mitteilungen ausgeschaltet.');
      }catch{if(current===order)status.textContent=retry()}
      finally{if(current===order)disable.disabled=false}
    };
    return host;
  }
  async function prepare(order){
    if(!order?.orderId||!order?.requestId)return;
    if(current?.orderId===order.orderId&&current?.requestId===order.requestId)return;
    const target=current={orderId:order.orderId,requestId:order.requestId};
    config=null;subscription=null;
    document.getElementById('guestPushControls')?.remove();
    let result;
    try{result=await api(target)}
    catch(error){
      if(current!==target||error.status===404)return;
      controls().querySelector('#guestPushStatus').textContent=explain(error);
      return;
    }
    if(current!==target)return;
    config=result;
    const host=controls(),button=host.querySelector('#guestPushEnable'),status=host.querySelector('#guestPushStatus');
    if(apple()&&!standalone()){
      button.hidden=true;host.querySelector('#guestPushInfo').hidden=true;
      status.textContent=unavailable();return;
    }
    if(!config.publicKey){status.textContent=unavailable();return}
    if(window.Notification?.permission==='denied'){showBlocked(button,status);return}
    if(!navigator.serviceWorker||window.Notification?.permission!=='granted')return;
    try{
      const reg=await bounded(navigator.serviceWorker.getRegistration('/tisch/'));
      const sub=await bounded(reg?.pushManager.getSubscription());
      if(!sub||current!==target||button.disabled||button.hidden)return;
      const state=await api(target,'status',{subscription:sub.toJSON()});
      if(current!==target||button.disabled||button.hidden)return;
      if(state.subscribed){
        subscription=sub;button.hidden=true;
        host.querySelector('#guestPushDisable').hidden=false;status.textContent=enabled();
      }
    }catch(error){
      if(current===target&&!button.disabled&&!button.hidden)status.textContent=explain(error);
    }
  }
  window.addEventListener('bringness-guest-order',event=>prepare(event.detail));
  const params=new URLSearchParams(location.search);prepare({orderId:params.get('orderId'),requestId:params.get('requestId')});
})();
