import {driverSession} from './driver-access.js';
import {myDriverOrders} from './driver-dispatch.js';
import {parseDriverLocation,saveDriverLocation} from './driver-views.js';
import {resolveDeliveryAddress} from './delivery-address-proof.js';

const fail=(message,status)=>{throw Object.assign(Error(message),{status});};
const distance=(a,b)=>{const rad=x=>x*Math.PI/180;return 2*Math.asin(Math.min(1,Math.sqrt(Math.sin(rad(b.latitude-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2)));};
export function orderTour(stops,origin,manual=[]){
 const remaining=[...stops],result=[];let point=origin;
 for(const id of manual){const i=remaining.findIndex(s=>s.id===id);if(i>=0){const [stop]=remaining.splice(i,1);result.push(stop);point=stop.target;}}
 while(remaining.length){remaining.sort((a,b)=>distance(point,a.target)-distance(point,b.target)||String(a.id).localeCompare(String(b.id)));const stop=remaining.shift();result.push(stop);point=stop.target;}
 return result;
}
export async function driverTour(db,token,body={},fetcher=globalThis.fetch){
 const driver=await driverSession(db,token);if(!driver)fail('Bitte anmelden.',401);
 const origin=parseDriverLocation(body.origin);if(!origin)fail('Ungültiger Standort.',400);
 if(body.share===true&&(origin.accuracy==null||origin.accuracy>200))fail('GPS ist zu ungenau. Bitte Standort erneut ermitteln.',400);
 if(body.orderIds!==undefined&&(!Array.isArray(body.orderIds)||body.orderIds.length>100||body.orderIds.some(x=>typeof x!=='string')))fail('Ungültige Reihenfolge.',400);
 const {orders}=await myDriverOrders(db,token);
 const eligible=orders.filter(o=>o.destination&&(o.state==='dispatched'||o.state==='accepted'&&o.ready));
 const all=[];let missing=0;
 // Legacy deliveries without verified coordinates use the existing strict geocoder.
 for(const order of eligible.slice(0,20)){
  let target=parseDriverLocation(order.destinationPoint);
  if(!target){const [,street,postcode,city]=order.destination;try{if(street&&postcode&&city)target=parseDriverLocation(await resolveDeliveryAddress({street,city},postcode,{fetcher}));}catch{}}
  if(target)all.push({id:order.id,number:order.number,state:order.state,destination:order.destination,target,revision:order.revision});
  else missing++;
 }
 const stops=orderTour(all,origin,body.orderIds||[]);
 const hasCatalog=(await db.query("SELECT to_regclass('pos_delivery_catalog') AS name")).rows[0]?.name;
 const home=hasCatalog?parseDriverLocation((await db.query("SELECT settings->'deliveryArea' AS home FROM pos_delivery_catalog WHERE restaurant_id=$1",[driver.restaurant_id])).rows[0]?.home):null;
 const targets=[...stops.map(s=>s.target),...(home?[home]:[])];
 let route=null;
 if(targets.length){
  const coords=[origin,...targets].map(p=>p.longitude+','+p.latitude).join(';');
  try{
   const response=await fetcher('https://router.project-osrm.org/route/v1/driving/'+coords+'?steps=true&geometries=geojson&overview=full',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
   const r=response.ok&&(await response.json()).routes?.[0];
   const valid=c=>Array.isArray(c)&&c.length>=2&&Number.isFinite(c[0])&&Math.abs(c[0])<=180&&Number.isFinite(c[1])&&Math.abs(c[1])<=90;
   if(r&&Array.isArray(r.geometry?.coordinates)&&r.geometry.coordinates.length>=2&&r.geometry.coordinates.length<=20000&&r.geometry.coordinates.every(valid)&&Number.isFinite(r.duration)&&r.duration>=0&&Number.isFinite(r.distance)&&r.distance>=0&&r.legs?.length===targets.length&&r.legs.every(l=>Number.isFinite(l.duration)&&l.duration>=0&&Number.isFinite(l.distance)&&l.distance>=0)){
    route={geometry:{coordinates:r.geometry.coordinates},duration:r.duration,distance:r.distance,legs:r.legs.map(l=>({duration:l.duration,distance:l.distance,steps:(l.steps||[]).filter(s=>valid(s.maneuver?.location)).map(s=>({name:String(s.name||'').slice(0,200),maneuver:{type:s.maneuver.type,modifier:s.maneuver.modifier,location:s.maneuver.location}}))}))};
   }
  }catch{}
 }
 let cumulative=0;for(let i=0;i<stops.length;i++){if(route)cumulative+=route.legs[i].duration;stops[i].etaSeconds=route?Math.round(cumulative):null;}
 if(body.share===true){
  // Recheck identity after routing. A location sharing call only publishes its own current dispatches.
  const current=await driverSession(db,token);if(!current||current.id!==driver.id||current.restaurant_id!==driver.restaurant_id)fail('Bitte anmelden.',401);
  await saveDriverLocation(db,token,origin);
  const tracking=route?stops.map(s=>({orderId:s.id,etaSeconds:s.etaSeconds})): [];
  await db.query(`INSERT INTO driver_tour_tracking(driver_id,restaurant_id,stops,updated_at) VALUES($1,$2,$3::jsonb,now())
   ON CONFLICT(driver_id) DO UPDATE SET restaurant_id=excluded.restaurant_id,stops=excluded.stops,updated_at=now()`,[driver.id,driver.restaurant_id,JSON.stringify(tracking)]);
 }
 return {origin,home,stops,route,missing,remaining:Math.max(0,eligible.length-20),shared:body.share===true};
}
// Caller must already have authenticated the customer for this exact paid order.
// The active assignment, restaurant and freshness checks are independent of stored tour data.
export async function customerDriverTracking(db,restaurantId,orderId){
 if(!(await db.query("SELECT to_regclass('driver_tour_tracking') AS name")).rows[0]?.name)return null;
 const row=(await db.query(`SELECT t.stops,t.updated_at,l.latitude,l.longitude,l.accuracy,l.updated_at AS location_at
 FROM driver_assignments a JOIN orders o ON o.id=a.order_id
 JOIN driver_accounts d ON d.id=a.driver_id AND d.active=true AND d.restaurant_id=o.restaurant_id
 JOIN driver_tour_tracking t ON t.driver_id=d.id AND t.restaurant_id=o.restaurant_id
 JOIN driver_locations l ON l.driver_id=d.id AND l.restaurant_id=o.restaurant_id
 WHERE o.id=$1 AND o.restaurant_id=$2 AND a.state='dispatched' AND o.pickup_collected_at IS NULL
 AND t.updated_at>now()-interval '5 minutes' AND l.updated_at>now()-interval '5 minutes'`,[orderId,restaurantId])).rows[0];
 if(!row)return null;
 const index=row.stops.findIndex(s=>s.orderId===orderId);if(index<0)return null;
 const seconds=row.stops[index].etaSeconds;if(!Number.isFinite(seconds))return null;
 const etaAt=new Date(new Date(row.updated_at).getTime()+seconds*1000).toISOString();
 return {etaAt,updatedAt:row.updated_at,position:index===0&&row.accuracy!=null&&row.accuracy<=200?{latitude:Math.round(row.latitude*1000)/1000,longitude:Math.round(row.longitude*1000)/1000}:null};
}
