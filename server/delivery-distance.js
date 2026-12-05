const radians = degrees => degrees * Math.PI / 180;

export function distanceKm(first, second) {
  const [lon1, lat1] = first.map(radians);
  const [lon2, lat2] = second.map(radians);
  const arc = Math.sin((lat2-lat1)/2)**2 +
    Math.cos(lat1)*Math.cos(lat2)*Math.sin((lon2-lon1)/2)**2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1,arc)));
}

const normalize = value => String(value ?? '').toLocaleLowerCase('de-DE')
  .replace(/ß/g,'ss').replace(/[^\p{L}\p{N}]/gu,'');

export async function locateDeliveryPoint({street,postcode,city}, fetcher=fetch) {
  const parts = street?.match(/^(.+?)\s+(\d+[a-z]?)$/iu);
  if (street && !parts) return null;
  const url = new URL('https://photon.komoot.io/api/');
  url.search = new URLSearchParams({q:[street,postcode,city].filter(Boolean).join(', '),countrycode:'DE',lang:'de',limit:'8'});
  const response = await fetcher(url,{signal:AbortSignal.timeout(5000),redirect:'error'});
  if (!response.ok) throw Error('DELIVERY_ADDRESS_LOOKUP_FAILED');
  const {features} = await response.json();
  const matches = (features ?? []).filter(({properties:p,geometry:g})=>p?.countrycode==='DE' &&
    p.postcode===postcode && g?.type==='Point' && Array.isArray(g.coordinates) &&
    g.coordinates.length===2 && g.coordinates.every(Number.isFinite) &&
    Math.abs(g.coordinates[0])<=180 && Math.abs(g.coordinates[1])<=90 &&
    (parts ? normalize(p.street)===normalize(parts[1]) &&
      normalize(p.housenumber)===normalize(parts[2]) &&
      (!city || [p.city,p.district,p.county].some(name=>normalize(name)===normalize(city))) : p.type==='postcode' || p.osm_value==='postal_code'));
  if (!matches.length) return null;
  const point = matches[0].geometry.coordinates;
  return matches.every(({geometry})=>distanceKm(point,geometry.coordinates)<0.05) ? point : null;
}
