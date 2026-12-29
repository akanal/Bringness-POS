import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';

const source=await readFile(fileURLToPath(new URL('../apps/web/public/fahrer/preferences.js',import.meta.url)),'utf8');

class MemoryStorage{
  values=new Map();
  getItem(key){return this.values.has(key)?this.values.get(key):null;}
  setItem(key,value){this.values.set(key,String(value));}
}

function createPreferences(storage){
  const window={localStorage:storage};
  runInNewContext(source,{window});
  return window.BringnessDriverPreferences;
}

test('Fahrer-Einstellungen bleiben je Fahrer nach Neuladen getrennt',()=>{
  const storage=new MemoryStorage(),first=createPreferences(storage);
  first.saveSettings('driver-a',{tone:'gong',soundEnabled:false,speechEnabled:true});
  first.saveSettings('driver-b',{tone:'beep',soundEnabled:true,speechEnabled:false});
  const reloaded=createPreferences(storage);
  assert.deepEqual({...reloaded.readSettings('driver-a')},{tone:'gong',tourTone:'ring',soundEnabled:false,speechEnabled:true,navigationSpeechEnabled:true,volume:80});
  assert.deepEqual({...reloaded.readSettings('driver-b')},{tone:'beep',tourTone:'ring',soundEnabled:true,speechEnabled:false,navigationSpeechEnabled:true,volume:80});
  assert.equal(reloaded.readSettings('driver-c').tone,'bell');
});

test('bestehende Aufträge werden beim Start vorgemerkt und neue nur einmal beansprucht',()=>{
  const storage=new MemoryStorage(),first=createPreferences(storage);
  first.primeOrders('driver-a',[{id:'order-old'}]);
  assert.deepEqual(Array.from(first.claimNewOrders('driver-a',[{id:'order-old'},{id:'order-new'}]),order=>order.id),['order-new']);
  assert.equal(first.claimNewOrders('driver-a',[{id:'order-new'}]).length,0);
  assert.equal(createPreferences(storage).claimNewOrders('driver-a',[{id:'order-new'}]).length,0);
  assert.deepEqual(Array.from(first.claimNewOrders('driver-b',[{id:'order-new'}]),order=>order.id),['order-new']);
});

test('Lieferungsbewertungen bleiben pro Fahrer und Lieferungs-ID erhalten und änderbar',()=>{
  const storage=new MemoryStorage(),preferences=createPreferences(storage);
  assert.equal(preferences.readRating('driver-a','order-1'),null);
  assert.equal(preferences.saveRating('driver-a','order-1','good'),'good');
  assert.equal(createPreferences(storage).readRating('driver-a','order-1'),'good');
  assert.equal(preferences.saveRating('driver-a','order-1','bad'),'bad');
  assert.equal(preferences.readRating('driver-a','order-1'),'bad');
  assert.equal(preferences.readRating('driver-b','order-1'),null);
  preferences.saveRating('driver-a','order-1',null);
  assert.equal(preferences.readRating('driver-a','order-1'),null);
});

test('vier auswählbare Auftragstöne besitzen unterscheidbare Muster',()=>{
  const {tones}=createPreferences(new MemoryStorage());
  assert.deepEqual(Object.keys(tones).sort(),['beep','bell','gong','ring']);
  assert.equal(new Set(Object.values(tones).map(pattern=>JSON.stringify(pattern))).size,4);
});

test('Tour-Ton und Lautstärke bleiben je Fahrer erhalten und werden begrenzt',()=>{
  const storage=new MemoryStorage(),preferences=createPreferences(storage);
  preferences.saveSettings('driver-a',{tone:'bell',tourTone:'gong',soundEnabled:true,speechEnabled:true,volume:135});
  assert.equal(createPreferences(storage).readSettings('driver-a').tourTone,'gong');
  assert.equal(createPreferences(storage).readSettings('driver-a').volume,100);
  preferences.saveSettings('driver-a',{tone:'ring',tourTone:'beep',soundEnabled:true,speechEnabled:false,volume:-5});
  assert.equal(createPreferences(storage).readSettings('driver-a').tourTone,'beep');
  assert.equal(createPreferences(storage).readSettings('driver-a').volume,0);
});

test('gemeinsamer Auftrags-Claim verwendet Web Locks oder den lokalen Fallback',async()=>{
  const storage=new MemoryStorage();
  let locked=false;
  const navigator={locks:{request:async(name,fn)=>{locked=Boolean(name);return await fn();}}};
  const window={localStorage:storage,navigator};
  runInNewContext(source,{window});
  const preferences=window.BringnessDriverPreferences;
  preferences.primeOrders('driver-a',[{id:'old'}]);
  const fresh=await preferences.claimNewOrdersShared('driver-a',[{id:'old'},{id:'new'}]);
  assert.equal(locked,true);
  assert.deepEqual(Array.from(fresh,order=>order.id),['new']);
});
