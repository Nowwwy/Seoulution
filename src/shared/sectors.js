import {metersBetween} from './route-tracking.js';
import {validPoint} from './contracts.js';
import {currentStep} from './guidance.js';
import {distanceToRoute} from '../features/navigation/gps.js';
export function displayedSector(state) {
 const index=state.timelineFocusIndex;
 return Number.isInteger(index) && state.route?.steps[index] ? index : state.stepIndex;
}
export function browseSectorIndex(state,direction) {
 const index=displayedSector(state);
 const next=index+direction;
 return Math.abs(direction)===1 && state.route?.steps[next]?next:index;
}
export function sectorAction(state) {
 const step=currentStep(state);
 if(!step || state.busy) return {action:'none',enabled:false};
 if(state.journeyComplete) return {action:'restart',enabled:true};
 if(state.recoveryRequired) return {action:'recover',enabled:true};
 if(state.direction?.status==='wrong' || state.offRoute) return {action:state.boarded?'safe-alight':'review',enabled:true};
 if(step.kind==='ride' && !state.boarded) return {action:'board',enabled:true};
 return {action:step.kind==='arrive' && state.stepIndex===state.route.steps.length-1?'finish':'complete',enabled:true};
}
export function completeSector(state) {
 const action=sectorAction(state).action,step=currentStep(state);
 if(!['board','complete','finish'].includes(action)) return null;
 const before=Object.fromEntries(['stepIndex','stopIndex','boarded','location','locationEvidence','direction','recoveryRequired','offRoute','helpTarget','journeyComplete'].map(key=>[key,state[key]]));
 const undoSector={route:state.route,before};
 if(action==='board') return {kind:'board',patch:{boarded:true,direction:null,timelineFocusIndex:null,undoSector}};
 if(action==='finish' || action==='complete' && state.stepIndex===state.route.steps.length-1) return {kind:'arrival',patch:{journeyComplete:true,boarded:false,stopIndex:step.stops?.length?step.stops.length-1:state.stopIndex,location:step.to,locationEvidence:{source:'route',method:'manual'},timelineFocusIndex:null,undoSector}};
 const index=state.stepIndex+1,next=state.route.steps[index];
 if(!next) return null;
 return {kind:'sector',patch:{stepIndex:index,stopIndex:0,boarded:false,direction:null,location:next.from,locationEvidence:{source:'route',method:'manual'},helpTarget:'current',offRoute:false,recoveryRequired:false,timelineFocusIndex:null,undoSector}};
}
/** Only a stable, fresh surface walking fix may preview the next card. It never completes a step. */
export function createSurfaceFocus() {
 let route=null,index=-1,first=null,last=0,announced=false;
 const reset=()=>{first=null;last=0;};
 return {reset,observe(state,position,now=Date.now()) {
  if(route!==state.route || index!==state.stepIndex) {route=state.route;index=state.stepIndex;announced=false;reset();}
  const step=currentStep(state);
  if(announced || Number.isInteger(state.timelineFocusIndex) || state.busy || state.journeyComplete || state.recoveryRequired || state.offRoute || state.direction?.status==='wrong' || step?.kind!=='walk' || !state.route.steps[index+1]) {reset();return null;}
  if(!position || !Number.isFinite(position.accuracy) || position.accuracy<=0 || position.accuracy>25 || !Number.isFinite(position.timestamp) || now-position.timestamp>10000 || position.timestamp>now+2000 || !validPoint(position.coordinates)) {reset();return null;}
  const [lng,lat]=position.coordinates, [endLng,endLat]=step.to.coordinates, [startLng,startLat]=step.from.coordinates;
  const point={lng,lat};
  const distance=metersBetween(point,{lng:endLng,lat:endLat});
  const fromStart=metersBetween(point,{lng:startLng,lat:startLat});
  // On short walks, a stationary fix at the origin is already inside the arrival radius.
  // Preview only when its entire accuracy circle is measurably closer to the end.
  if (fromStart - distance <= 2 * position.accuracy) { reset(); return null; }
  const distances=(step.geometryParts?.length ? step.geometryParts : [step.geometry]).map(path=>distanceToRoute(position.coordinates,path)).filter(Number.isFinite);
  if(distance>30 || !distances.length || Math.min(...distances)>40) {reset();return null;}
  if(position.timestamp<=last) return null;
  if(first!==null && position.timestamp-last>10000) reset();
  first ??=position.timestamp;last=position.timestamp;
  if(last-first<1500) return null;
  announced=true;return index+1;
 }};
}
