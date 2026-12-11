import { translator } from '../i18n.js';
import { meters } from './geo.js';
import { stopsFor } from './journey.js';
import { locationCheck, routeDistance, stopProgress } from './location.js';
import { progressLeg, walkTarget } from './itinerary.js';

export const inArea = p => Number.isFinite(p?.lat) && Number.isFinite(p?.lon)
  && p.lat >= 37.40 && p.lat <= 37.72 && p.lon >= 126.70 && p.lon <= 127.23;
const GPS_STATE = { onRoute: 'gpsOn', deviation: 'gpsOff', watching: 'gpsWatch', weak: 'gpsWeak' };


// Bind one selected journey leg. Call stop() on exit or before binding the next leg.
export function monitorLeg(activeTrip, onFix, {tracking, walking, testPoint = null} = {}) {
  const step = activeTrip.route?.steps[activeTrip.index];
  if (!step || activeTrip.options) throw new Error('state');
  const lang = activeTrip.lang;
  const t = translator(() => lang);
  const geo = globalThis.navigator?.geolocation;
  if (!testPoint && (!globalThis.isSecureContext || !geo)) throw new Error('geo');
  if (testPoint && !inArea(testPoint)) throw new Error('outsideCity');
  let closed = false, watchId, timer, last;
  const token = {sections: [], movingAt: 0, simulated: Boolean(testPoint)};
  function emit(next) {
    if (closed) return;
    last = {...next, leg: progressLeg(activeTrip), simulated: token.simulated};
    onFix(last);
  }
  function stop() {
    closed = true;
    clearInterval(timer);
    if (watchId !== undefined) geo.clearWatch(watchId);
  }
  emit({active: true, state: 'gpsLoading', point: null});
  async function loadGeometry() {
    if (step.type !== 'walk' && tracking) {
      const data = await tracking(activeTrip);
      if (!closed) { token.sections = data.sections || []; token.opposite = data.opposite; }
    } else if (step.type === 'walk' && walking) {
      const start = activeTrip.index === 0 ? activeTrip.origin : activeTrip.route.steps[activeTrip.index-1]?.end;
      const goal = walkTarget(activeTrip, lang);
      if (!start || !goal || meters(start, goal) <= 70) return;
      const route = await walking(start, goal);
      if (!closed && route?.points?.length > 1) token.sections = [route.points];
    }
  }
  // Without a shape we can still use confirmed stops, but cannot infer a corridor deviation.
  void loadGeometry().catch(() => {});
    const stops = stopsFor(step);
    const points = stops.map(s => s.location ? [s.location.lat,s.location.lon] : null);
    const record = ({coords, timestamp}) => {
      if (closed) return;
      token.lastFixAt=Date.now();
      const accurate = Number.isFinite(coords.accuracy) && coords.accuracy >= 0 && coords.accuracy <= 45;
      const point = {lat:coords.latitude, lon:coords.longitude, name:t('currentName')};
      if (!accurate || !inArea(point)) {
        token.corridor = null; token.motion = null; token.walkHits = 0; token.progress = null; token.reverseHits=0;
        emit({active:true, state:token.alert || 'gpsWeak', moving:false, point:null}); return;
      }
      if (token.motion) {
        const elapsed = timestamp - token.motion.time;
        const displacement = meters(token.motion.point, point);
        if (elapsed > 0 && elapsed <= 45000 && displacement > Math.max(8,(coords.accuracy+token.motion.acc)/2)) token.movingAt=Date.now();
      }
      token.motion={time:timestamp,point,acc:coords.accuracy};
      token.progress = stopProgress(token.progress, points, coords, timestamp);
      const index = token.progress.index;
      const remaining = Number.isInteger(index) ? stops.length-index-1 : null;
      let state = token.progress.status;
      if (token.sections.length) {
        const distance = Math.min(...token.sections.map(line => routeDistance(point.lat,point.lon,line)));
        token.corridor = locationCheck(token.corridor,{distance,accuracy:coords.accuracy,time:timestamp});
        state = GPS_STATE[token.corridor.status];
      }
      if (activeTrip.aboard && step.stop) {
        if (meters(point,step.stop)+coords.accuracy<=100) token.sawBoard=true;
        const atOpposite = token.sawBoard && token.opposite && index===0
          && meters(point,step.stop)-coords.accuracy>70 && meters(point,token.opposite)+coords.accuracy<=100;
        if (!atOpposite) token.reverseHits=0;
        else if (!token.reverseHits || timestamp-token.reverseTime>=4000) {
          token.reverseHits = timestamp-token.reverseTime<=30000 ? (token.reverseHits||0)+1 : 1;
          token.reverseTime=timestamp;
        }
      }
      if (token.progress.status === 'stopReverse' || token.reverseHits>=2) state='stopReverse';
      if (activeTrip.aboard && (state==='stopReverse' || state==='gpsOff')) token.alert=state;
      const goal = step.type === 'walk' ? walkTarget(activeTrip,lang) : null;
      if (goal) {
        const atGoal=meters(point,goal)+coords.accuracy<=55;
        if (!atGoal) token.walkHits=0;
        else if (!token.walkHits || timestamp-token.walkTime>=4000) {token.walkHits=(token.walkHits||0)+1; token.walkTime=timestamp;}
      }
      emit({active:true,leg:progressLeg(activeTrip),state:token.alert || (step.type==='walk' && !token.sections.length?'walkingGps':state), accuracy:Math.round(coords.accuracy), timestamp, point,
        remaining, stopIndex:index, moving:Date.now()-token.movingAt<9000, walkArrived:token.walkHits>=2});
    };

  timer = setInterval(() => {
    if (token.lastFixAt && Date.now() - token.lastFixAt > 35000) {
      token.progress = token.corridor = token.motion = null;
      token.reverseHits = token.walkHits = token.lastFixAt = 0;
      emit({active:true, state:token.alert || 'gpsWeak', point:null, moving:false});
    } else if (last?.moving && Date.now() - token.movingAt >= 9000) {
      emit({...last, moving:false});
    }
  }, 1500);
  let sample;
  if (testPoint) {
    let time = Date.now();
    sample = point => record({coords:{latitude:point.lat, longitude:point.lon, accuracy:10}, timestamp:time+=12000});
    sample(testPoint);
  } else {
    try {
      watchId = geo.watchPosition(record, error => {
        if (closed) return;
        token.progress = token.corridor = null;
        token.reverseHits = token.walkHits = 0;
        emit({active:error.code!==1, state:token.alert || (error.code===1 ? 'geo' : 'gpsWeak'), point:null, moving:false});
        if (error.code===1) stop();
      }, {enableHighAccuracy:true, timeout:15000, maximumAge:0});
    } catch (error) { stop(); throw error; }
  }
  return {stop, sample, simulated:token.simulated};
}
