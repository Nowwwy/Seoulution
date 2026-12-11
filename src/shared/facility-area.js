import {validPoint} from './contracts.js';
import {freshFix} from '../features/navigation/gps.js';

export const facilityRadiusMeters = 1000;
export const facilityFixAge = 60000;

// Navigation can lose its ten-second fix underground before the facility search's minute expires.
export function facilityGPSReading(gps, previous) {
  return gps?.status==='uncertain' && previous?.status==='tracking' ? previous : gps;
}

export function facilityDistance(a,b) {
  const radians=Math.PI/180;
  const dLat=(b[1]-a[1])*radians, dLng=(b[0]-a[0])*radians;
  const h=Math.sin(dLat/2)**2 + Math.cos(a[1]*radians)*Math.cos(b[1]*radians)*Math.sin(dLng/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}

export function validBounds(b) {
  return Boolean(b) && validPoint([b.west,b.south]) && validPoint([b.east,b.north]) &&
    b.south<b.north && b.west!==b.east;
}

export function facilitySearchContext(gps, viewport) {
  if (gps?.position?.source==='GPS' && freshFix(gps,facilityFixAge) && validPoint(gps.position.coordinates)) {
    const anchor=gps.position.coordinates;
    return {scope:'gps',anchor,key:JSON.stringify(['gps',anchor])};
  }
  if (!validBounds(viewport?.bounds) || !validPoint(viewport.center)) return null;
  return {scope:'viewport',anchor:viewport.center,bounds:viewport.bounds,
    ...(viewport.corners?{corners:viewport.corners}:{}),key:JSON.stringify(viewport)};
}

// Near the date line, compare polygon longitudes in the same world as its centre.
function inVisibleRegion(point, corners, center) {
  const local=lng=>((lng-center+540)%360+360)%360-180;
  const x=local(point[0]), y=point[1];
  let positive=false,negative=false;
  for(let i=0;i<4;i++) {
    const a=corners[i], b=corners[(i+1)%4];
    const cross=(local(b[0])-local(a[0]))*(y-a[1])-(b[1]-a[1])*(x-local(a[0]));
    if(cross>1e-9) positive=true;
    if(cross< -1e-9) negative=true;
  }
  return !(positive && negative);
}

export function nearbyFacilities(items,query) {
  const matches=[];
  for(const item of items) {
    const [lng,lat]=item.coordinates, b=query.bounds;
    if(query.scope==='viewport') {
      const inLongitude=b.west<=b.east ? lng>=b.west && lng<=b.east : lng>=b.west || lng<=b.east;
      if(!inLongitude || lat<b.south || lat>b.north) continue;
      if(query.corners && !inVisibleRegion(item.coordinates,query.corners,query.anchor[0])) continue;
    }
    const distance=facilityDistance(query.anchor,item.coordinates);
    if(query.scope==='gps' && distance>facilityRadiusMeters) continue;
    matches.push({...item,distanceMeters:distance});
  }
  matches.sort((a,b)=>a.distanceMeters-b.distanceMeters || a.id.localeCompare(b.id));
  const unique=[];
  for (const match of matches) {
    if (unique.some(p=>p.name===match.name && facilityDistance(p.coordinates,match.coordinates)<50)) continue;
    unique.push({...match,distanceMeters:Math.round(match.distanceMeters)});
    if(unique.length===30) break;
  }
  return unique;
}
