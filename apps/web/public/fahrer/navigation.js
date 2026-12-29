(()=>{
'use strict';
function degToRad(value){return value*Math.PI/180;}
function haversine(a,b){
 const radius=6371000,lat1=degToRad(a.latitude),lat2=degToRad(b.latitude),dLat=lat2-lat1,dLon=degToRad(b.longitude-a.longitude);
 const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
 return 2*radius*Math.asin(Math.sqrt(h));
}
function maneuverDirection(type,modifier){
 if(type==='arrive')return 'arrived';
 if(type==='depart')return 'straight';
 if(modifier==='left'||modifier==='slight left'||modifier==='sharp left')return 'left';
 if(modifier==='right'||modifier==='slight right'||modifier==='sharp right')return 'right';
 if(type==='turn'||type==='fork'||type==='merge'||type==='on ramp'||type==='off ramp')return modifier&&modifier.includes('left')?'left':modifier&&modifier.includes('right')?'right':'straight';
 return 'straight';
}
function maneuverArrow(direction){
 return direction==='left'?'↰':direction==='right'?'↱':direction==='arrived'?'●':'↑';
}
function roundedDistance(distance){
 const value=Math.max(0,Math.round(Number(distance)||0));
 if(value<100)return String(value)+' Meter';
 if(value<1000)return String(Math.round(value/50)*50)+' Meter';
 return (value/1000).toFixed(value<10000?1:0).replace('.',',')+' Kilometer';
}
function maneuverSentence(direction,distanceMeters,street='',includeWarning=true){
 if(direction==='arrived')return 'Sie haben Ihr Ziel erreicht';
 if(!includeWarning)return direction==='left'?'Jetzt links abbiegen':direction==='right'?'Jetzt rechts abbiegen':'Geradeaus weiter';
 const streetText=street? ' in '+street:'';
 const distance=roundedDistance(distanceMeters);
 if(direction==='left')return 'In '+distance+' links abbiegen'+streetText;
 if(direction==='right')return 'In '+distance+' rechts abbiegen'+streetText;
 return 'In '+distance+' geradeaus weiter'+streetText;
}
function maneuverAnnouncement({distanceMeters,direction,street='',announcedSteps=new Set(),stepKey='',arrived=false}={}){
 if(arrived){
  if(announcedSteps.has('arrived'))return null;
  announcedSteps.add('arrived');return 'Sie haben Ihr Ziel erreicht';
 }
 if(!stepKey||distanceMeters==null)return null;
 const warningKey=stepKey+':warning',nowKey=stepKey+':now';
 if(distanceMeters<=550&&distanceMeters>120&&direction!=='straight'&&!announcedSteps.has(warningKey)){
  announcedSteps.add(warningKey);return maneuverSentence(direction,distanceMeters,street,true);
 }
 if(distanceMeters<=120&&!announcedSteps.has(nowKey)){
  announcedSteps.add(nowKey);return maneuverSentence(direction,distanceMeters,street,false);
 }
 if(distanceMeters<=550&&distanceMeters>120&&direction==='straight'&&!announcedSteps.has(warningKey)){
  announcedSteps.add(warningKey);return maneuverSentence(direction,distanceMeters,street,true);
 }
 return null;
}
function routeDeviation(distanceFromRouteMeters){
 return Number(distanceFromRouteMeters)>=150;
}
function validPoint(p){return p&&typeof p.latitude==='number'&&typeof p.longitude==='number'&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;}
function sortTours(orders,origin,manual=[]){
 const own=orders.filter(o=>o.state!=='available'),offers=orders.filter(o=>o.state==='available');
 const distance=o=>validPoint(origin)&&validPoint(o.destinationPoint)?haversine(origin,o.destinationPoint):Infinity;
 own.sort((a,b)=>{if(manual.length){const rank=o=>{const i=manual.indexOf(o.id);return i<0?Infinity:i;};const ar=rank(a),br=rank(b);if(ar!==br)return ar-br;}const ad=distance(a),bd=distance(b);return ad===bd?0:ad-bd;});
 return [...own,...offers];
}
// Web Mercator tile coordinates, in pixels at the selected zoom.
function project(point,zoom){const scale=256*2**zoom,lat=Math.max(-85.05112878,Math.min(85.05112878,point.latitude))*Math.PI/180;return{x:(point.longitude+180)/360*scale,y:(1-Math.asinh(Math.tan(lat))/Math.PI)/2*scale};}
function fitRoute(points,width,height){
 for(let zoom=17;zoom>=0;zoom--){const pixels=points.map(p=>project(p,zoom)),xs=pixels.map(p=>p.x),ys=pixels.map(p=>p.y),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 if(zoom===0||(right-left<=width-72&&bottom-top<=height-72))return {zoom,x:(left+right-width)/2,y:(top+bottom-height)/2};}
}
window.BringnessDriverNavigation={validPoint,sortTours,project,fitRoute,haversine,maneuverDirection,maneuverArrow,roundedDistance,maneuverSentence,maneuverAnnouncement,routeDeviation};
})();
