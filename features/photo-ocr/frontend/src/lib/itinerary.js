import { storage } from '../api.js';
import { both, translator } from '../i18n.js';
import { activePhase, sectorQuestion, stageDetail, stopsFor } from './journey.js';
import { transferAt, transferTasks, transferWords } from './transfer.js';

export const progressLeg = trip => JSON.stringify([trip.id,storage.get('route-revision:'+trip.id),trip.origin.lat,trip.origin.lon,trip.route.mapObject,trip.index]);

export function walkTarget(trip, lang) {
  const step = trip.route.steps[trip.index];
  if (step?.type !== 'walk' || transferAt(trip.route.steps,trip.index)) return null;
  const next = trip.route.steps[trip.index + 1];
  if (next?.stop) return { ...next.stop, name: both(next.from, next.fromKo, lang) };
  if (trip.index === trip.route.steps.length - 1) return { ...trip.destination };
  return null;
}

export function journeyFraction(trip, cursor = 0, remembered = 0) {
  const steps = trip?.route?.steps || [], index = trip?.index ?? 0, step = steps[index];
  const info = step && transferAt(steps, index), count = stopsFor(step).length;
  // Count confirmed actions: each transit leg has boarding, its stops, and alighting.
  const rideUnits=s=>2+Math.max(0,stopsFor(s).length-1);
  const units=(s,i)=>(s.type==='walk'?0:rideUnits(s))+
    (transferAt(steps,i)?transferTasks.length:s.type==='walk'?1:0);
  const total=steps.reduce((sum,s,i)=>sum+units(s,i),0);
  const done=steps.slice(0,index).reduce((sum,s,i)=>sum+units(s,i),0);
  const indoor=info ? (trip?.aboard?transferTasks.length:cursor) : 0;
  const riding=trip?.aboard ? 1+Math.min(remembered,Math.max(0,count-1)) : 0;
  const fraction=step ? Math.min(.99,(done+indoor+riding)/Math.max(1,total)) : trip?1:0;
  return fraction;
}

// Rendering data for the current leg. The caller owns its map and its controls.
export function journeyView(trip, { gps = {}, transferIndex = 0, stopIndex = 0 } = {}) {
  const steps = trip.route.steps, step = steps[trip.index];
  const leg = progressLeg(trip);
  const fix = gps.leg === leg ? gps : {};
  const cursor = Math.max(0, Math.min(transferTasks.length, Math.trunc(transferIndex) || 0));
  const offRoute = ['gpsOff', 'stopReverse'].includes(fix.state);
  const observed = trip.aboard && !offRoute && Number.isInteger(fix.stopIndex) ? fix.stopIndex : 0;
  const confirmed = trip.aboard ? Math.max(0, stopIndex, observed) : 0;
  const fraction = journeyFraction(trip, cursor, confirmed);
  const phase = activePhase(trip, trip.aboard && !offRoute ? fix.remaining : null);
  const info = step && transferAt(steps, trip.index);
  const t = translator(() => trip.lang);
  const task = info && !trip.aboard && cursor < transferTasks.length ? transferWords(info, cursor, t, trip.lang) : null;
  const helpText = offRoute ? (trip.aboard ? '다음 정차 지점에서 내리려고 해요. 어디에서 내려야 하나요?' : '예정 경로에서 벗어난 것 같아요. 어디로 가야 하나요?')
    : (trip.result?.source === 'photo' && trip.result.card?.ko) || task?.phrase || sectorQuestion(trip, phase);
  return {leg, step, phase, fraction, confirmedStopIndex: confirmed, transfer: task,
    title: task?.title || t(phase), detail: task?.detail || stageDetail(trip, phase, trip.lang),
    helpCard: helpText ? {ko: helpText, prompt: t('help')} : null,
    canCheck: Boolean(step && (step.type !== 'walk' || steps[trip.index + 1]?.type === 'subway'))};
}
