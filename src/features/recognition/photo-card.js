import {verifyBusStop} from './verification.js';
import {currentStep,guidanceLocations,rideStops,adjacencyFor} from '../../shared/guidance.js';
const normalize=value=>String(value || '').normalize('NFKC').replace(/[\s·・()\-]/g,'').toLowerCase();
export function photoContext(state) {
 const step=currentStep(state),current=guidanceLocations(state).current;
 if(step?.kind!=='ride' || !current || state.recoveryRequired) return null;
 const bus=step.transport==='bus';
 const stops=step.stops?.length>=2?rideStops(step).slice(state.stopIndex || 0):[];
 const ordered=step.orderedStopNames || [];
 const currentIndex=ordered.indexOf(current.name.ko);
 const remaining=step.stops?stops.map(p=>p.name.ko):currentIndex>=0?ordered.slice(currentIndex):[];
 const line=String(step.line || '');
 if(!line) return null;
 const data=step.stopVerification;
 return {leg:{mode:bus?'bus':'subway',line:!bus && /^\d+$/.test(line)?`${line}호선`:line,board:current.name.ko,alight:step.to.name.ko,stops:remaining,stopCode:bus && !state.boarded && data?.verified && data.sourceUrl?.startsWith('https://') && current.id===step.from.id && /^\d{5}$/.test(data.boardingStopId || '')?data.boardingStopId:''},state:state.boarded?'aboard':'platform',lang:state.language};
}
const routeVersions=new WeakMap();let routeVersion=0;
export const photoJourneyKey=state=>{if(state.route && !routeVersions.has(state.route))routeVersions.set(state.route,++routeVersion);return JSON.stringify([state.route?routeVersions.get(state.route):null,state.stepIndex,state.stopIndex,state.boarded,state.recoveryRequired]);};
export function validatePhotoResult(data) {
 const statuses=['match','reverse','unknown','placeMatch','placeMismatch','directionMismatch','stopMatch','stopMismatch'];
 if(!data || !statuses.includes(data.status) || typeof data.message!=='string' || data.message.length>6000 || typeof data.messageKo!=='string' || !data.evidence || typeof data.evidence!=='object' || !data.card || typeof data.card.ko!=='string' || typeof data.card.visible!=='boolean') throw new Error('INVALID_UPSTREAM_DATA');
 return data;
}
export function photoDirection(state,result) {
 validatePhotoResult(result);
 const step=currentStep(state),bus=step?.transport==='bus',data=adjacencyFor(state);
 const find=name=>[...(step?.stops || []),...(data?.neighbors || [])].find(p=>Object.values(p.name).some(n=>normalize(n)===normalize(name)));
 const station=find(result.evidence.next || result.evidence.toward);
 // A wrong bus stop is a place mismatch, never proof of travel in the opposite direction.
 let status=result.status==='match'?'correct':result.status==='reverse'?'wrong':result.status==='stopMatch' && bus && verifyBusStop(state,result.evidence.stop || '').status==='correct'?'correct':'uncertain';
 // Wall arrows seen from inside a train do not identify that train's movement.
 if(state.boarded && result.action==='findPlatform') status='uncertain';
 const current=['match','reverse','placeMatch'].includes(result.status) && result.reason!=='conflict'?find(result.evidence.current):null;
 return {direction:{status,reason:result.reason || result.status,method:'photo-card',selectedStation:station,expectedStation:data?.neighbors.find(n=>n.id===data.expectedId),observation:{text:Object.values(result.evidence).filter(v=>typeof v==='string' && v).join(' · '),nextStops:result.evidence.next?[result.evidence.next]:[],context:state.boarded?'onboard':'platform',confidence:status==='uncertain'?0:1}},current};
}
