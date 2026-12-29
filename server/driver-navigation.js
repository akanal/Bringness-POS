import {myDriverOrders} from './driver-dispatch.js';
import {resolveDeliveryAddress} from './delivery-address-proof.js';
import {parseDriverLocation} from './driver-views.js';
const fail=(message,status)=>{throw Object.assign(Error(message),{status});};
// Only an authenticated driver with an assigned order may request its target.
// Postal fields and coordinates are used for routing; the recipient is never sent.
export async function driverRoute(db,token,{orderId,origin}={},fetcher=globalThis.fetch){
 const {orders}=await myDriverOrders(db,token);
 const order=orders.find(o=>o.id===orderId&&o.state!=='available');
 if(!order||!order.destination)fail('Keine Lieferadresse für diesen Auftrag verfügbar.',404);
 let target=parseDriverLocation(order.destinationPoint);
 if(!target){
  const [,street,postcode,city]=order.destination;
  if(!street||!postcode||!city)fail('Die Lieferadresse ist unvollständig.',409);
  try{target=await resolveDeliveryAddress({street,city},postcode,{fetcher});}catch{fail('Lieferadresse konnte nicht eindeutig auf der Karte gefunden werden.',409);}
 }
 if(origin===undefined)return {target};
 const start=parseDriverLocation(origin);
 if(!start)fail('Ungültiger Standort.',400);
 const url='https://router.project-osrm.org/route/v1/driving/'+start.longitude+','+start.latitude+';'+target.longitude+','+target.latitude+'?steps=true&geometries=geojson&overview=full';
 let route;
 try{const response=await fetcher(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error();route=(await response.json()).routes?.[0];}catch{fail('Routenservice derzeit nicht erreichbar. Bitte Karten-App verwenden.',503);}
 const valid=c=>Array.isArray(c)&&c.length>=2&&Number.isFinite(c[0])&&Math.abs(c[0])<=180&&Number.isFinite(c[1])&&Math.abs(c[1])<=90;
 if(!route||!Array.isArray(route.geometry?.coordinates)||route.geometry.coordinates.length<2||route.geometry.coordinates.length>20000||!route.geometry.coordinates.every(valid)||!Number.isFinite(route.duration)||route.duration<0)fail('Keine befahrbare Route gefunden. Bitte Karten-App verwenden.',503);
 return {target,route:{geometry:{coordinates:route.geometry.coordinates},duration:route.duration,distance:route.distance,legs:(route.legs||[]).map(leg=>({steps:(leg.steps||[]).filter(step=>valid(step.maneuver?.location)).map(step=>({name:String(step.name||'').slice(0,200),maneuver:{type:step.maneuver.type,modifier:step.maneuver.modifier,location:step.maneuver.location}}))}))}};
}
