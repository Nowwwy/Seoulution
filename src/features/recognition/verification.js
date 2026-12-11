import { adjacencyFor, directionStep, currentStep, guidanceLocations } from '../../shared/guidance.js';
import { judgeDirection } from './direction.js';
const normalize=value=>value.normalize('NFKC').trim().toLowerCase().replace(/[\s·・()\-]/g,'');
export function chooseAdjacent(state,id) {
  const data=adjacencyFor(state), station=data?.neighbors.find(n=>n.id===id);
  if(!station) return {status:'uncertain',reason:'unavailable',observation:{text:'',nextStops:[],confidence:0,context:'unknown'},method:'adjacent'};
  const observation={text:station.name.ko,nextStops:[station.name.ko],confidence:1,context:state.boarded?'onboard':'platform'};
  return {...judgeDirection(observation,directionStep(state),state.boarded),observation,method:'adjacent',selectedStation:station,expectedStation:data.neighbors.find(n=>n.id===data.expectedId),sourceUrl:data.sourceUrl};
}
export function verifyPhoto(state,observation) {
  const step=currentStep(state);
  if(observation.line && normalize(observation.line)!==normalize(step?.line || '')) return {status:'uncertain',reason:'line-mismatch',method:'photo',observation};
  if(step?.transport==='bus') {
    const result=verifyBusStop(state,observation.stopId || '');
    return observation.confidence>=.8 && !state.boarded ? {...result,method:'photo',observation} : {status:'uncertain',reason:'insufficient',method:'photo',observation};
  }
  const data=adjacencyFor(state), find=(station,names)=>names.some(n=>Object.values(station.name).some(name=>normalize(name)===normalize(n)));
  return {...judgeDirection(observation,directionStep(state),state.boarded),method:'photo',observation,selectedStation:data?.neighbors.find(n=>find(n,observation.nextStops)),expectedStation:data?.neighbors.find(n=>n.id===data.expectedId)};
}
export function confirmedCurrentLocation(state,observation) {
  if(observation.confidence<.8 || !observation.currentStation || observation.context==='unknown') return null;
  const step=currentStep(state);
  if(!step) return null;
  const candidates=[step.from,step.to,...(step.stops || []),...(step.adjacencies || []).flatMap(a=>a.neighbors)];
  return candidates.find(p=>Object.values(p.name).some(n=>normalize(n)===normalize(observation.currentStation))) || null;
}
export function verifyBusStop(state,rawId) {
  const step=currentStep(state), id=String(rawId).replace(/[\s-]/g,''), data=step?.stopVerification;
  const observation={text:String(rawId),nextStops:[],confidence:1,context:'platform',stopId:id};
  if(state.boarded || step?.transport!=='bus' || !data || data.verified!==true || !data.sourceUrl?.startsWith('https://') || !/^\d{5}$/.test(id) || !/^\d{5}$/.test(data.boardingStopId || '') || guidanceLocations(state).current?.id!==step.from.id) return {status:'uncertain',reason:'unavailable',observation,method:'stop-number'};
  return {status:id===data.boardingStopId?'correct':(data.oppositeStopIds || []).includes(id)?'wrong':'uncertain',reason:'stop-number',observation,method:'stop-number',sourceUrl:data.sourceUrl};
}
