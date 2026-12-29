(()=>{
'use strict';
const memory=new Map();
const tones={
  bell:[{frequency:880,duration:.28,delay:0},{frequency:1175,duration:.42,delay:.22}],
  ring:[{frequency:740,duration:.18,delay:0},{frequency:740,duration:.18,delay:.25},{frequency:740,duration:.28,delay:.5}],
  gong:[{frequency:392,duration:.8,delay:0}],
  beep:[{frequency:988,duration:.12,delay:0},{frequency:1318,duration:.12,delay:.18}]
};
const defaults={tone:'bell',tourTone:'ring',soundEnabled:true,speechEnabled:false,navigationSpeechEnabled:true,volume:80};
const driverPart=id=>encodeURIComponent(String(id||'device'));
function key(kind,id){return 'bringness-driver-'+kind+'-v1:'+driverPart(id);}
function read(key,fallback){
  try{
    const value=window.localStorage.getItem(key);
    if(value===null)return memory.has(key)?memory.get(key):fallback;
    const parsed=JSON.parse(value);
    memory.set(key,parsed);
    return parsed;
  }catch{return memory.has(key)?memory.get(key):fallback;}
}
function write(key,value){
  memory.set(key,value);
  try{window.localStorage.setItem(key,JSON.stringify(value));}catch{}
}
function readSettings(driverId){
  const saved=read(key('settings',driverId),{});
  const volume=Number(saved?.volume);
  return{
    tone:Object.hasOwn(tones,saved?.tone)?saved.tone:defaults.tone,
    tourTone:Object.hasOwn(tones,saved?.tourTone)?saved.tourTone:defaults.tourTone,
    soundEnabled:typeof saved?.soundEnabled==='boolean'?saved.soundEnabled:defaults.soundEnabled,
    speechEnabled:typeof saved?.speechEnabled==='boolean'?saved.speechEnabled:defaults.speechEnabled,
    navigationSpeechEnabled:typeof saved?.navigationSpeechEnabled==='boolean'?saved.navigationSpeechEnabled:defaults.navigationSpeechEnabled,
    volume:Number.isFinite(volume)?Math.max(0,Math.min(100,volume)):defaults.volume
  };
}
function saveSettings(driverId,settings){
  const next={
    tone:Object.hasOwn(tones,settings?.tone)?settings.tone:defaults.tone,
    tourTone:Object.hasOwn(tones,settings?.tourTone)?settings.tourTone:defaults.tourTone,
    soundEnabled:settings?.soundEnabled===true,
    speechEnabled:settings?.speechEnabled===true,
    navigationSpeechEnabled:typeof settings?.navigationSpeechEnabled==='boolean'?settings.navigationSpeechEnabled:defaults.navigationSpeechEnabled,
    volume:Number.isFinite(Number(settings?.volume))?Math.max(0,Math.min(100,Number(settings?.volume))):defaults.volume
  };
  write(key('settings',driverId),next);
  return next;
}
function idsFrom(orders){
  return (Array.isArray(orders)?orders:[]).map(order=>typeof order==='string'?order:String(order?.id||'')).filter(Boolean);
}
function readSeen(driverId){
  const value=read(key('notified-orders',driverId),[]);
  return new Set(Array.isArray(value)?value.filter(id=>typeof id==='string'):[]);
}
function saveSeen(driverId,seen){
  write(key('notified-orders',driverId),Array.from(seen).slice(-500));
}
function primeOrders(driverId,orders){
  const seen=readSeen(driverId);
  for(const id of idsFrom(orders))seen.add(id);
  saveSeen(driverId,seen);
}
function claimNewOrders(driverId,orders){
  const seen=readSeen(driverId),fresh=[];
  for(const order of Array.isArray(orders)?orders:[]){
    const id=typeof order?.id==='string'?order.id:'';
    if(!id||seen.has(id))continue;
    seen.add(id);
    fresh.push(order);
  }
  saveSeen(driverId,seen);
  return fresh;
}
function readRating(driverId,orderId){
  const ratings=read(key('ratings',driverId),{});
  const value=ratings&&typeof ratings==='object'?ratings[String(orderId)]:null;
  return value==='good'||value==='bad'?value:null;
}
function saveRating(driverId,orderId,rating){
  const ratings=read(key('ratings',driverId),{});
  const next=ratings&&typeof ratings==='object'&&!Array.isArray(ratings)?{...ratings}:{};
  if(rating==='good'||rating==='bad')next[String(orderId)]=rating;
  else delete next[String(orderId)];
  write(key('ratings',driverId),next);
  return rating==='good'||rating==='bad'?rating:null;
}
function readRatingSummary(driverId){
  const ratings=read(key('ratings',driverId),{});
  let good=0,bad=0,total=0;
  if(ratings&&typeof ratings==='object'&&!Array.isArray(ratings)){
    for(const value of Object.values(ratings)){
      if(value==='good'){good++;total++;}
      if(value==='bad'){bad++;total++;}
    }
  }
  return{good,bad,total};
}
async function claimNewOrdersShared(driverId,orders){
  const claim=()=>claimNewOrders(driverId,orders);
  const locks=window.navigator&&window.navigator.locks;
  if(!locks||typeof locks.request!=='function')return claim();
  return await locks.request('bringness-driver-orders:'+driverPart(driverId),claim);
}
window.BringnessDriverPreferences={tones,readSettings,saveSettings,primeOrders,claimNewOrders,claimNewOrdersShared,readRating,saveRating,readRatingSummary};
})();
