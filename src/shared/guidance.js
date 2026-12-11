import { localized } from './contracts.js';

export function currentStep(state) { return state.route?.steps[state.stepIndex] || null; }
export function transferRide(state) {
  const step = currentStep(state), steps = state.route?.steps, index = state.stepIndex;
  if (step?.kind !== 'transfer' && !(step?.kind === 'walk' && steps[index - 1]?.kind === 'ride')) return null;
  return steps[index + 1]?.kind === 'ride' ? steps[index + 1] : null;
}
export function plannedNextStation(ride, index = 0) {
  const expected = index === 0 ? ride.expectedNext || [] : [];
  const ordered = ride.stops?.[index + 1]?.name;
  const next = ordered || (expected.length === 1 ? expected[0] : null);
  const current = ride.stops?.[index]?.name || ride.from.name;
  if (!next?.ko || next.ko === current.ko || (expected.length && !expected.some(n => n.ko === next.ko))) return null;
  return next;
}
export function rideStops(step) { return step?.stops?.length >= 2 ? step.stops : step ? [step.from,step.to] : []; }
export function guidanceLocations(state) {
  const step=currentStep(state);
  if(!step) return { current:null,next:null,currentSource:'route' };
  if(state.journeyComplete) return {current:step.to,next:step.to,atRideEnd:step.kind==='ride',currentSource:state.locationEvidence?.source || 'route',nextSource:'route'};
  const stops=rideStops(step), index=Math.min(state.stopIndex || 0,stops.length-1);
  const current=state.recoveryRequired ? state.location : state.locationEvidence?.source==='sign' ? state.locationEvidence.location : step.kind==='ride' ? stops[index] : step.from;
  const atRideEnd=step.kind==='ride' && index>=stops.length-1;
  const observedNext=state.boarded && state.direction?.status==='wrong' ? state.direction.selectedStation : null;
  const next=observedNext || (state.recoveryRequired?null:atRideEnd ? state.route.steps[state.stepIndex+1]?.to || step.to : step.kind==='ride' ? stops[index+1] : step.to);
  return {current,next,atRideEnd,currentSource:state.locationEvidence?.source || 'route',nextSource:observedNext?'sign':'route'};
}
export function adjacencyFor(state) {
  const step=currentStep(state), {current}=guidanceLocations(state);
  if(!step || step.kind!=='ride' || step.transport==='bus' || !current || state.recoveryRequired) return null;
  const entry=step.adjacencies?.find(a=>a.stationId===current.id && a.line===step.line && a.verified===true && typeof a.sourceUrl==='string' && a.sourceUrl.startsWith('https://'));
  if(!entry || entry.neighbors.length!==2 || entry.neighbors[0].id===entry.neighbors[1].id) return null;
  const expected=guidanceLocations(state).next;
  if(!expected || expected.id===current.id || !entry.neighbors.some(n=>n.id===expected.id)) return null;
  return {...entry,expectedId:expected.id};
}
export function directionStep(state) {
  const step=currentStep(state), adjacent=adjacencyFor(state);
  if(!step || !adjacent) return null;
  return {...step,expectedNext:adjacent.neighbors.filter(n=>n.id===adjacent.expectedId).map(n=>n.name),oppositeNext:adjacent.neighbors.filter(n=>n.id!==adjacent.expectedId).map(n=>n.name)};
}
export function remainingMinutes(state) {
  if(!state.route || state.recoveryRequired || state.offRoute || state.direction?.status==='wrong') return null;
  if(currentStep(state).kind==='arrive') return 0;
  const remaining=state.route.steps.slice(state.stepIndex);
  if(remaining.some(s=>!Number.isFinite(s.durationMinutes))) return null;
  let minutes=remaining.reduce((sum,s)=>sum+s.durationMinutes,0);
  const step=currentStep(state), count=rideStops(step).length-1;
  if(step.kind==='ride' && count>0) minutes-=step.durationMinutes*Math.min(state.stopIndex || 0,count)/count;
  return Math.max(0,Math.ceil(minutes));
}
export function bilingualName(names,language) {
  if(!names) return '';
  const primary=localized(names,language), korean=localized(names,'ko');
  return language!=='ko' && primary!==korean ? `${primary} · ${korean}` : primary;
}
export function questionFor(state,target='current') {
  const step=currentStep(state), places=guidanceLocations(state), place=places[target];
  if(!step) return { kind:'unknown',place:null };
  if(state.recoveryRequired) return {kind:'recovery',place};
  if(state.offRoute) return {kind:'alert',place};
  if(places.atRideEnd) {
    const transfer=state.route.steps[state.stepIndex+1]?.kind==='transfer';
    return {kind:target==='next'?(transfer?'transferPlatform':'exit'):state.boarded?'alight':transfer?'transfer':'exit',place};
  }
  if(step.kind==='arrive') return {kind:'exit',place};
  if(step.kind==='transfer') return {kind:target==='next'?'transferPlatform':'transfer',place};
  if(step.kind==='walk') return {kind:target==='next'?'walkNext':'walk',place};
  if(target==='next') {
    if(state.direction?.status==='wrong' && state.boarded) return {kind:'alight',place};
    const nextStep=state.route.steps[state.stepIndex+1];
    if(place?.id===step.to.id && nextStep?.kind==='transfer') return {kind:'transfer',place};
    return {kind:place?.id===step.to.id?'alight':state.boarded?'rideNext':'boardNext',place};
  }
  if(state.direction?.status==='wrong') return {kind:state.boarded?'recovery':'platform',place};
  return {kind:state.boarded?'ride':'board',place};
}
