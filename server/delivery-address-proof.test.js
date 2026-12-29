import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveDeliveryAddress} from './delivery-address-proof.js';
const address={street:'Stromstraße 56',city:'Berlin',recipient:'Private name'};
const feature={properties:{street:'Stromstraße',housenumber:'56',postcode:'10551',city:'Berlin',countrycode:'DE'},geometry:{coordinates:[13.34,52.53]}};
test('server geocoding requires an unambiguous German street, house, postcode and city and sends no recipient',async()=>{
 const result=await resolveDeliveryAddress(address,'10551',{fetcher:async(url)=>{
  assert.equal(new URL(url).origin,'https://photon.komoot.io');assert(!url.includes('Private'));return Response.json({features:[feature]});
 }});
 assert.deepEqual(result,{longitude:13.34,latitude:52.53});
 assert.deepEqual(await resolveDeliveryAddress({...address,street:'Stromstr. 56'},'10551',{fetcher:async(url)=>{
  assert.match(new URL(url).searchParams.get('q'),/Stromstraße 56/);return Response.json({features:[feature]});
 }}),result);
 await assert.rejects(resolveDeliveryAddress({...address,street:'Stromstr. 57'},'10551',{fetcher:async()=>Response.json({features:[feature]})}),error=>error.status===409);
 for(const change of [{postcode:'99999'},{housenumber:'55'},{countrycode:'FR'},{city:'Hamburg'}]){
  await assert.rejects(resolveDeliveryAddress(address,'10551',{fetcher:async()=>Response.json({features:[{...feature,properties:{...feature.properties,...change}}]})}),error=>error.status===409&&error.code==='DELIVERY_ADDRESS_NOT_FOUND');
 }
 assert.deepEqual(await resolveDeliveryAddress(address,'10551',{fetcher:async()=>Response.json({features:[feature,feature]})}),{longitude:feature.geometry.coordinates[0],latitude:feature.geometry.coordinates[1]});
 await assert.rejects(resolveDeliveryAddress(address,'10551',{fetcher:async()=>Response.json({features:[feature,{...feature,geometry:{coordinates:[13.35,52.53]}}]})}),error=>error.status===409&&error.code==='DELIVERY_ADDRESS_NOT_FOUND');
 await assert.rejects(resolveDeliveryAddress(address,'10551',{fetcher:async()=>{throw Error('offline');}}),error=>error.status===503&&error.code==='DELIVERY_ADDRESS_UNAVAILABLE');
});
