(()=>{
const $=id=>document.getElementById(id),rid=new URLSearchParams(location.search).get('restaurantId'),token=localStorage.getItem('bringness-pos-token');
if(new URLSearchParams(location.search).get('from')==='admin'){$('returnLink').href='/admin/restaurant-gifts.html';$('returnLink').textContent='Zur Betreiberübersicht';}
let busy=false,pending=null,data=null,artwork=null,attachment=null,imageBusy=0;
const valid=()=>token&&token===localStorage.getItem('bringness-pos-token');
const message=t=>$('status').textContent=t;
const euro=n=>(n/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const form=$('draft');
function controls(){for(const el of [...form.elements,...$('helpForm').elements])el.disabled=busy||Boolean(pending)||imageBusy>0||!valid();$('helpOpen').disabled=busy||Boolean(pending)||!data?.mayApprove;$('retry').hidden=!pending;$('retry').disabled=busy||!valid();$('reload').disabled=busy||Boolean(pending)||!valid();for(const el of $('offers').querySelectorAll('button'))el.disabled=busy||Boolean(pending)||!valid();}
function preview(){let n=Math.round(Number(form.elements.amount.value)*100);$('cardTitle').textContent=form.elements.title.value||'Geschenkgutschein';$('cardMessage').textContent=form.elements.message.value;$('cardValue').textContent=Number.isFinite(n)?euro(n):'–';$('fee').textContent=Number.isFinite(n)?euro(Math.floor((n*5+50)/100)):'–'}
async function imageFile(file){
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024||!file.size)throw Error('Bitte PNG, JPG oder WebP bis 8 MB auswählen.');
 const bmp=await createImageBitmap(file);try{if(!bmp.width||!bmp.height||bmp.width*bmp.height>40000000)throw Error('Bild zu groß.');
 const canvas=document.createElement('canvas');for(let edge=1200;edge>=100;edge=Math.floor(edge*.75)){const scale=Math.min(1,edge/Math.max(bmp.width,bmp.height));canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale));canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);const png=canvas.toDataURL('image/png');if(png.length<=150000)return png}throw Error('Bild konnte nicht ausreichend verkleinert werden.')}finally{bmp.close()}
}
function imageView(el,src){if(typeof src==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)){el.src=src;el.hidden=false}else{el.removeAttribute('src');el.hidden=true}}
for(const [id,status,set] of [['artwork','artworkStatus',v=>{artwork=v;imageView($('cardArtwork'),v)}],['helpImage','helpImageStatus',v=>attachment=v]]){
 $(id).addEventListener('change',async()=>{imageBusy++;controls();try{const file=$(id).files[0];set(file?await imageFile(file):null);$(status).textContent=file?'Bild bereit.':''}catch(e){set(null);$(id).value='';$(status).textContent=e.message}finally{imageBusy--;controls()}})
}
$('standard').onclick=()=>{artwork=null;$('artwork').value='';imageView($('cardArtwork'),null);$('artworkStatus').textContent='Standardmotiv aktiv.'};
$('helpOpen').onclick=()=>$('helpDialog').showModal();
$('helpClose').onclick=()=>$('helpDialog').close();
$('helpForm').addEventListener('submit',e=>{e.preventDefault();if(busy||pending||imageBusy||!valid()||!$('helpForm').reportValidity())return;pending={action:'support',requestId:crypto.randomUUID(),message:$('helpForm').elements.message.value,attachment};$('helpDialog').close();void run(pending)});
function render(){if(!data)return;const stats=$('giftStats');stats.replaceChildren();if(data.stats){const v=data.stats;for(const [label,value] of [['Erstellte Stückzahl',v.planned],['Intern freigegeben',v.approved],['Verkauft (Test)',v.sold],['Reserviert (Test)',v.reserved],['Nicht verkauft (inkl. Entwürfe)',Math.max(0,v.planned-v.sold)],['Vollständig eingelöst',v.redeemed],['Teilweise eingelöst',v.partial],['Gesperrt',v.blocked],['Verkaufswert',euro(v.sales_value)],['5 % Provision',euro(v.commission)],['Offenes Restguthaben',euro(v.balance)]]){const dt=document.createElement('dt');dt.textContent=label;const dd=document.createElement('dd');dd.textContent=String(value);stats.append(dt,dd)}}else{const dt=document.createElement('dt');dt.textContent='Verkaufsdaten noch nicht verfügbar.';stats.append(dt)}$('workspace').hidden=false;$('redeemPanel').hidden=!data.mayApprove;$('helpOpen').hidden=!data.mayApprove;$('restaurantName').textContent=data.restaurant.name;$('cardRestaurant').textContent=data.restaurant.name;imageView($('cardLogo'),data.restaurant.logo);$('supportList').replaceChildren();for(const item of data.support||[]){const li=document.createElement('li');li.textContent='Supportvorgang '+item.conversation_id+' · '+item.status;if(item.message){const text=document.createElement('p');text.textContent=item.message;li.append(text)}if(item.image){const img=document.createElement('img');img.alt='Private Bildvorlage';imageView(img,item.image);li.append(img)}$('supportList').append(li)}$('offers').replaceChildren();for(const offer of data.offers){const li=document.createElement('li');const title=document.createElement('strong');title.textContent=offer.title+' · '+euro(offer.face_value_cents)+' · '+offer.quantity+' Stück';const state=document.createElement('p');state.textContent={draft:'Entwurf',approved:'Intern freigegeben',withdrawn:'Zurückgezogen'}[offer.state];li.append(title,state);if(offer.artwork_id){const b=document.createElement('button');b.type='button';b.textContent='Motiv anzeigen';b.onclick=async()=>{try{const r=await fetch('/api/v1/restaurant-gifts?restaurantId='+encodeURIComponent(rid)+'&artworkId='+encodeURIComponent(offer.artwork_id),{headers:{authorization:'Bearer '+token},cache:'no-store'});const d=await r.json();if(!valid()||!r.ok||!li.isConnected)return;let img=li.querySelector('img');if(!img){img=document.createElement('img');img.alt='Geschenkkartenmotiv';li.append(img)}imageView(img,d.image)}catch{message('Motiv nicht verfügbar.')}};li.append(b)}if(data.mayApprove&&offer.state!=='withdrawn'){for(const action of offer.state==='draft'?['approve','withdraw']:['withdraw']){const b=document.createElement('button');b.type='button';b.textContent=action==='approve'?'Intern freigeben':'Zurückziehen';b.onclick=()=>{if(confirm('Geschenkkarte '+b.textContent.toLowerCase()+'?'))void run({action,id:offer.id,revision:offer.revision})};li.append(b)}}$('offers').append(li)}preview();controls();if(data.mayApprove&&!ordersLoaded&&!ordersBusy)void loadOrders()}
async function run(body){if(busy||!valid()||(!body&&pending))return;busy=true;controls();try{const response=await fetch('/api/v1/restaurant-gifts?restaurantId='+encodeURIComponent(rid),{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},cache:'no-store',signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});const result=await response.json();if(!valid())throw Error('Anmeldung geändert.');if(!response.ok){if(response.status<500)pending=null;if([401,403,404].includes(response.status)){$('workspace').hidden=true;data=null;$('offers').replaceChildren()}throw Error(result.error||'Anfrage fehlgeschlagen.')}if(result.restaurant?.id!==rid||!Array.isArray(result.offers))throw Error('Unvollständige Antwort.');pending=null;data=result;if(body?.action==='support'){$('helpForm').reset();attachment=null;$('helpImageStatus').textContent='';}render();message(body?.action==='support'?'Anfrage gespeichert. Benachrichtigung in der Warteschlange.':body?'Gespeichert.':'Stand geladen.')}catch(e){message(pending?'Speicherstatus unklar. Bitte dieselbe Speicherung erneut prüfen.':e.message)}finally{busy=false;controls()}}
form.addEventListener('input',preview);form.addEventListener('submit',e=>{e.preventDefault();if(busy||pending||imageBusy||!valid()||!form.reportValidity())return;pending={action:'create',requestId:crypto.randomUUID(),draft:{title:form.elements.title.value,message:form.elements.message.value,faceValueCents:Math.round(Number(form.elements.amount.value)*100),quantity:Number(form.elements.quantity.value),design:'standard'},image:artwork};void run(pending)});
$('retry').onclick=()=>{if(pending)void run(pending)};$('reload').onclick=()=>void run();window.addEventListener('storage',()=>{if(!valid()){$('workspace').hidden=true;data=null;$('offers').replaceChildren();message('Anmeldung geändert. Seite neu öffnen.');controls()}});
let redeemPending=null,redeemBusy=false,ordersBusy=false,ordersLoaded=false,orders=[];const redeemForm=$('giftRedeem'),mode=$('redeemMode'),orderSelect=$('redeemOrder');
function redeemControls(){
 const linked=mode.value==='order',locked=redeemBusy||Boolean(redeemPending)||!valid()||!data?.mayApprove;
 $('orderPick').hidden=!linked;orderSelect.required=linked;
 for(const el of redeemForm.elements)el.disabled=locked;
 orderSelect.disabled=locked||!linked||ordersBusy||!ordersLoaded;
 $('orderRefresh').disabled=locked||ordersBusy;
 $('redeemSubmit').disabled=redeemBusy||!valid()||!data?.mayApprove||(!redeemPending&&linked&&(ordersBusy||!ordersLoaded||!orders.some(o=>o.id===orderSelect.value)));
 $('redeemSubmit').textContent=redeemPending?'Dieselbe Test-Einlösung erneut prüfen':linked?'Testgutschein zuordnen':'Testgutschein einlösen';
 const row=linked?orders.find(o=>o.id===orderSelect.value):null;
 $('orderBalance').hidden=!row;
 if(row){$('orderTotal').textContent=euro(row.total_cents);$('orderAllocated').textContent=euro(row.allocated_cents);$('orderAvailable').textContent=euro(row.available_cents);redeemForm.elements.amount.max=String(Math.min(1000,row.available_cents/100));}else redeemForm.elements.amount.max='1000';
}
async function loadOrders(){
 if(ordersBusy||redeemPending||!valid()||!data?.mayApprove)return;
 ordersBusy=true;ordersLoaded=false;redeemControls();$('orderStatus').textContent='Bestellungen werden geladen …';
 try{
 const res=await fetch('/api/v1/restaurant-gifts-preview/redeem?restaurantId='+encodeURIComponent(rid),{headers:{authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(20000)});
 const result=await res.json();if(!valid()||!res.ok||result.paymentMode!=='test'||!Array.isArray(result.orders))throw Error('Testbestellungen nicht verfügbar.');
 if(!result.orders.every(o=>typeof o.id==='string'&&[o.total_cents,o.allocated_cents,o.available_cents].every(Number.isSafeInteger)&&o.available_cents>0))throw Error('Unvollständige Bestelldaten.');
 const selected=orderSelect.value;orders=result.orders;orderSelect.replaceChildren(new Option('Bestellung auswählen …',''));
 for(const o of orders)orderSelect.add(new Option('Bestellung '+o.id.slice(0,8)+' · '+euro(o.available_cents)+' zuordenbar',o.id));
 if(orders.some(o=>o.id===selected))orderSelect.value=selected;
 ordersLoaded=true;$('orderStatus').textContent=orders.length?'Offene Bestellungen ohne vorhandene Zahlung oder Kassenbon.':'Keine geeignete offene Testbestellung vorhanden.';
 }catch(e){orders=[];orderSelect.replaceChildren(new Option('Bestellung auswählen …',''));$('orderStatus').textContent=e.message}finally{ordersBusy=false;redeemControls()}
}
mode.addEventListener('change',redeemControls);orderSelect.addEventListener('change',redeemControls);$('orderRefresh').onclick=()=>void loadOrders();
redeemForm.addEventListener('submit',async e=>{
 e.preventDefault();if(redeemBusy||!valid()||!data?.mayApprove)return;
 if(!redeemPending){
 const linked=mode.value==='order',row=orders.find(o=>o.id===orderSelect.value);
 if(!redeemForm.reportValidity()||linked&&(!ordersLoaded||ordersBusy||!row))return;
 const cents=Math.round(Number(redeemForm.elements.amount.value)*100);
 if(!Number.isSafeInteger(cents)||cents<=0||linked&&cents>row.available_cents)return;
 redeemPending={restaurantId:rid,code:redeemForm.elements.code.value,amountCents:cents,requestId:crypto.randomUUID(),...(linked?{orderId:row.id}:{})};
 }
 redeemBusy=true;redeemControls();
 try{
 const r=await fetch('/api/v1/restaurant-gifts-preview/redeem',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(redeemPending),cache:'no-store',signal:AbortSignal.timeout(20000)});
 const d=await r.json();if(!valid())throw Error('Anmeldung geändert.');
 if(!r.ok){if(r.status<500)redeemPending=null;throw Error(d.error||'Test-Einlösung fehlgeschlagen.')}
 if(d.paymentMode!=='test'||!Number.isSafeInteger(d.remainingCents)||redeemPending.orderId&&(d.orderId!==redeemPending.orderId||d.accountingMode!=='test-allocation'))throw Error('Unvollständige Testantwort.');
 const linked=Boolean(redeemPending.orderId);redeemPending=null;redeemForm.reset();$('redeemStatus').textContent=(linked?'Testgutschein der Bestellung zugeordnet':'Testgutschein eingelöst')+' · Restguthaben '+euro(d.remainingCents)+' · Keine echte Kassenbuchung.';
 await run();await loadOrders();
 }catch(e){$('redeemStatus').textContent=redeemPending?'Antwort unklar. Dieselbe Test-Einlösung erneut prüfen.':e.message;if(!redeemPending)await loadOrders()}finally{redeemBusy=false;redeemControls()}
});
redeemControls();
if(!valid())message('Bitte zunächst in Bringness POS anmelden.');else if(!rid)message('Bitte einen Betrieb auswählen.');else void run();
})();