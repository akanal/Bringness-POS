// Test processes only. PostgreSQL/WASM and browser/Node must share the same
// advancing clock when exercising the historical, date-limited PDF workflow.
// Never import this utility from production or a real PostgreSQL integration.
let installed=false;
export function useShopTestClock(iso){
 if(installed)throw new Error('Shop test clock already installed');
 const nativeDate=globalThis.Date,anchor=nativeDate.parse(iso);
 if(!Number.isFinite(anchor))throw new Error('Invalid shop test clock');
 const offset=anchor-nativeDate.now(),now=()=>nativeDate.now()+offset;
 globalThis.Date=new Proxy(nativeDate,{
  construct(target,args,newTarget){return Reflect.construct(target,args.length?args:[now()],newTarget);},
  apply(){return new nativeDate(now()).toString();},
  get(target,key,receiver){return key==='now'?now:Reflect.get(target,key,receiver);}
 });
 installed=true;
}
