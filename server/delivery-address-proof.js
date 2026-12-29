import {deliveryError} from './delivery-online-release.js';
const normalized=text=>String(text??'').normalize('NFKC').toLocaleLowerCase('de-DE').replace(/ß/g,'ss').replace(/[^\p{L}\p{N}]/gu,'');
// Recognize the common explicit German street suffix abbreviation, without
// relaxing the house number, city, postcode, country or coordinate checks.
const expandStreet=value=>String(value??'').replace(/str\.(?=\s*\d|\s*$)/gi,'straße');
const normalizedStreet=value=>normalized(expandStreet(value));
// Re-resolve the submitted postal address on the server. Browser coordinates
// are only a browsing hint and cannot authorize a production delivery radius.
export async function resolveDeliveryAddress(address,postcode,{fetcher=globalThis.fetch}={}){
 const query=new URLSearchParams({q:expandStreet(address.street)+', '+postcode+' '+address.city,limit:'5',lang:'de'});
 let data;
 try{
  const response=await fetcher('https://photon.komoot.io/api/?'+query,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(6000)});
  if(!response.ok)throw Error();data=await response.json();
 }catch{throw Object.assign(deliveryError(503,'Die Lieferadresse kann gerade nicht geprüft werden. Bitte später erneut versuchen. Es wurde keine Zahlung gestartet.'),{code:'DELIVERY_ADDRESS_UNAVAILABLE'});}
 const matches=(data?.features??[]).filter(f=>{
  const p=f.properties??{},coordinates=f.geometry?.coordinates;
  return p.postcode===postcode&&normalized(p.countrycode)==='de'&&p.street&&p.housenumber&&
   normalizedStreet(p.street+' '+p.housenumber)===normalizedStreet(address.street)&&normalized(p.city??p.town??p.village)===normalized(address.city)&&
   Array.isArray(coordinates)&&coordinates.length>=2&&Number.isFinite(coordinates[0])&&Math.abs(coordinates[0])<=180&&Number.isFinite(coordinates[1])&&Math.abs(coordinates[1])<=90;
 });
 if(new Set(matches.map(m=>m.geometry.coordinates.slice(0,2).join(','))).size!==1)throw Object.assign(deliveryError(409,'Lieferadresse nicht eindeutig gefunden. Bitte Straße, Hausnummer, PLZ und Ort prüfen.'),{code:'DELIVERY_ADDRESS_NOT_FOUND'});
 return {longitude:matches[0].geometry.coordinates[0],latitude:matches[0].geometry.coordinates[1]};
}
