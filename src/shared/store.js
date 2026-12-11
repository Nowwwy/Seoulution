import { completeSector } from './sectors.js';
import { languages } from './contracts.js';
import { rideStops } from './guidance.js';
export function createStore(language = 'ko') {
  let state = { language: languages.includes(language) ? language : 'ko', tab: 'journey', route: null, journeyComplete:false,timelineFocusIndex:null,undoSector:null, stepIndex: 0, stopIndex:0, boarded: false, direction: null, location: null, locationEvidence:null, helpTarget:'current', recoveryRequired: false, gps: { status: 'idle', position: null }, offRoute: false, busy: false, error: null };
  const listeners = new Set();
  return {
    get: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    update(patch) { state = { ...state, ...patch }; listeners.forEach(fn => fn(state)); },
    planRoute() {
      this.update({tab:'journey',route:null,stepIndex:0,stopIndex:0,boarded:false,journeyComplete:false,
        direction:null,location:null,locationEvidence:null,recoveryRequired:false,undoSector:null,
        timelineFocusIndex:null,offRoute:false,deviation:null,deviationDialog:false,error:null});
    },
    resumeRoute(saved) {
      const tracking = state.gps.status === 'tracking' || state.gps.status === 'uncertain';
      this.update({...saved, tab:'journey', busy:false, error:null, language:state.language, gps:state.gps,
        deviationDialog:false, deviation:tracking ? saved.deviation : null, offRoute:tracking && saved.offRoute});
    },
    setRoute(route, destinationRequest = null) { this.update({ route, deviation:null,deviationDialog:false, journeyComplete:false,timelineFocusIndex:null,undoSector:null, destinationRequest: destinationRequest || {destination:route.steps.at(-1).to.name.ko,destinationCoordinates:route.steps.at(-1).to.coordinates}, stepIndex: 0, stopIndex:0, boarded: false, direction: null, offRoute: false, recoveryRequired: false, location: route.steps[0].from, locationEvidence:{source:'route'}, helpTarget:'current', error: null }); },
    completeSector() { const result=completeSector(state); if(result) this.update(result.patch); return result?.kind || null; },
    undoSector() { const undo=state.undoSector; if(!undo || undo.route!==state.route || state.busy) return false; this.update({...undo.before,undoSector:null,timelineFocusIndex:null}); return true; },
    recordDirection(direction,location=null) {
      const stops=rideStops(state.route?.steps[state.stepIndex]), index=location?stops.findIndex(p=>p.id===location.id):-1;
      this.update({direction,...(location?{location,locationEvidence:{source:'sign',location,observedAt:Date.now()},...(index>=0?{stopIndex:index}:{recoveryRequired:true})}:{})});
    },
    progressRide() {
      const step=state.route?.steps[state.stepIndex], stops=rideStops(step);
      if(!state.boarded || state.recoveryRequired || state.direction?.status==='wrong' || state.stopIndex>=stops.length-1) return;
      const stopIndex=state.stopIndex+1;
      this.update({stopIndex,location:stops[stopIndex],locationEvidence:{source:'route'},direction:null});
    },
    alight() {
      if (!state.boarded) return;
      if (state.direction?.status === 'wrong' || state.offRoute) {
        this.update({ boarded: false, recoveryRequired: true, direction: null, location: null, locationEvidence:{source:'route'} });
      } else if(state.stopIndex>=rideStops(state.route?.steps[state.stepIndex]).length-1) this.advance();
    },
    advance() {
      if (!state.route || state.recoveryRequired || state.stepIndex >= state.route.steps.length - 1) return;
      const stepIndex = state.stepIndex + 1;
      this.update({ stepIndex, timelineFocusIndex:null, stopIndex:0, boarded: false, direction: null, location: state.route.steps[stepIndex].from, locationEvidence:{source:'route'}, helpTarget:'current', offRoute: false });
    }
  };
}
