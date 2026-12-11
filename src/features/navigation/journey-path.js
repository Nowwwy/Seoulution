import { hasGeometry } from '../../shared/contracts.js';
import { guidanceLocations, rideStops } from '../../shared/guidance.js';
import { validFix } from './gps.js';
import { assessPosition, measure, initialDeviation } from '../../shared/route-tracking.js';

export function pathsForStep(step) {
  if (step.kind === 'arrive') return [];
  if (hasGeometry(step)) return step.geometryParts?.length ? step.geometryParts : [step.geometry];
  if (step.kind !== 'ride' || step.distanceMeters === 0) return [];
  const points = step.stops?.map(stop=>stop.coordinates) || [step.from.coordinates,step.to.coordinates];
  return [points];
}
const coordinate = ([lng,lat]) => ({lng,lat});

export function guidanceMapPlace(state) {
  if(!state.route || state.routePreview || state.recoveryRequired || state.offRoute || state.direction?.status==='wrong') return null;
  return guidanceLocations(state).current;
}

// Project onto one existing segment. Never draw a line between separate geometry parts.
function nearestSegment(paths,[lng,lat]) {
  const scale=Math.cos(lat*Math.PI/180);
  let nearest=null;
  paths.forEach((path,part)=>{
    for(let i=1;i<path.length;i++) {
      const [a,b]=[path[i-1],path[i]];
      const x=(a[0]-lng)*scale,y=a[1]-lat,dx=(b[0]-a[0])*scale,dy=b[1]-a[1];
      const length=dx*dx+dy*dy;
      if(!length) continue;
      const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/length));
      const meters=111195*Math.hypot(x+t*dx,y+t*dy);
      if(!nearest || meters<nearest.meters) nearest={part,i,t,meters,point:[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]};
    }
  });
  return nearest;
}

export function stepProgressPaths(state,index) {
  const step=state.route.steps[index], paths=pathsForStep(step);
  const passed=!state.routePreview && (state.journeyComplete || index<state.stepIndex);
  const whole=()=>paths.map(path=>({path,passed}));
  if(passed || index!==state.stepIndex || !guidanceMapPlace(state)) return whole();
  let point,tolerance;
  if(step.kind==='ride' && state.stopIndex>0) {
    if(state.stopIndex>=rideStops(step).length-1) return paths.map(path=>({path,passed:true}));
    point=guidanceLocations(state).current.coordinates;
    tolerance=150;
  } else if(['walk','transfer'].includes(step.kind) && hasGeometry(step) && state.gps?.status==='tracking' && validFix(state.gps.position) && state.gps.position.accuracy<=25) {
    point=state.gps.position.coordinates;
    tolerance=30;
  } else return whole();
  const cut=nearestSegment(paths,point);
  if(!cut || cut.meters>tolerance) return whole();
  return paths.flatMap((path,part)=>{
    if(part!==cut.part) return [{path,passed:part<cut.part}];
    const before=path.slice(0,cut.i),after=path.slice(cut.i);
    if(cut.t>0) before.push(cut.point);
    if(cut.t<1) after.unshift(cut.point);
    return [{path:before,passed:true},{path:after,passed:false}].filter(piece=>piece.path.length>=2);
  });
}

export function progressStroke(step,passed) {
  if(passed) return '#9BA2AB';
  return /^#[0-9a-f]{6}$/i.test(step.color) ? step.color : step.kind==='ride'?'#474253':'#576879';
}
function trackingLeg(step) {
  const start = coordinate(step.from.coordinates), end = coordinate(step.to.coordinates);
  const parts = hasGeometry(step) ? pathsForStep(step) : null;
  // A transfer represented entirely by one station pin has no missing stretch elsewhere on the map.
  const stationaryTransfer = step.kind === 'transfer' && start.lng === end.lng && start.lat === end.lat
    && parts?.every(line => line.every(([lng,lat]) => lng === start.lng && lat === start.lat));
  return {
    start, end, mode:step.kind === 'ride' ? step.transport === 'bus' ? 'BUS' : 'SUBWAY' : 'WALK',
    distanceMeters:step.distanceMeters ?? (stationaryTransfer ? 0 : null),
    geometryStatus:parts ? 'VERIFIED' : 'UNAVAILABLE',
    geometry:parts ? {type:'MultiLineString',coordinates:parts} : null
  };
}
const routePlans = new WeakMap();
export function trackJourney(previous, position, route, now = Date.now()) {
  if (previous && (position.timestamp <= previous.seenAt || position.timestamp > now)) return previous;
  let plan = routePlans.get(route);
  if (!plan) {
    plan = {origin:coordinate(route.origin ?? route.steps[0].from.coordinates),
      legs:route.steps.filter(step => step.kind !== 'arrive').map(trackingLeg)};
    routePlans.set(route, plan);
  }
  const {distance,detail}=assessPosition(coordinate(position.coordinates),plan,position.accuracy);
  return {...measure(previous || initialDeviation,distance,position.accuracy,position.timestamp,now),distance,detail};
}
