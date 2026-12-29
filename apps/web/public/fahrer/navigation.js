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
window.BringnessDriverNavigation={haversine,maneuverDirection,maneuverArrow,roundedDistance,maneuverSentence,maneuverAnnouncement,routeDeviation};
})();
