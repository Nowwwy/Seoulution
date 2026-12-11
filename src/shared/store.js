import { languages } from './contracts.js';
export function createStore(language = 'ko') {
  let state = { language: languages.includes(language) ? language : 'ko', tab: 'journey', route: null, stepIndex: 0, boarded: false, direction: null, location: null, recoveryRequired: false, gps: { status: 'idle', position: null }, offRoute: false, deviation: null, deviationDialog: false, busy: false, error: null };
  const listeners = new Set();
  return {
    get: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    update(patch) { state = { ...state, ...patch }; listeners.forEach(fn => fn(state)); },
    setRoute(route) { this.update({ route, stepIndex: 0, boarded: false, direction: null, offRoute: false, deviation: null, deviationDialog: false, recoveryRequired: false, location: route.steps[0].from, error: null }); },
    alight() {
      if (!state.boarded) return;
      if (state.direction?.status === 'wrong' || state.offRoute) {
        this.update({ boarded: false, recoveryRequired: true, direction: null, location: null });
      } else this.advance();
    },
    advance() {
      if (!state.route || state.recoveryRequired || state.stepIndex >= state.route.steps.length - 1) return;
      const stepIndex = state.stepIndex + 1;
      this.update({ stepIndex, boarded: false, direction: null, location: state.route.steps[stepIndex].from, offRoute: false, deviation: null, deviationDialog: false });
    }
  };
}
