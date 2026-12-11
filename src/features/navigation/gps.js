import { validPoint, hasGeometry } from '../../shared/contracts.js';

/** 이탈 판정 기준(AGENTS.md 5.3). 행사 규정이 아닌 프로젝트 설계값이다. */
export const DEVIATION = {
  thresholdMeters: 70,     // 70m 이상(포함)이면 이탈 후보
  recoverMeters: 45,       // 확정 후 45m 이하 2회면 경로 복귀
  maxAccuracyMeters: 30,   // 정확도 30m 초과 측정은 판정하지 않음
  confirmCount: 3,         // 유효 측정 3회 연속이면 이탈 확정
  recoverCount: 2,
  minIntervalMs: 2000,     // 2초 미만 간격 측정은 횟수에 넣지 않음
  maxAgeMs: 10000,         // 10초 넘은 위치는 무효
  maxGapMs: 10000,         // 연속 측정 공백이 10초를 넘으면 다시 셈
};

/** 점과 경로 선분들 사이의 최단거리(m). 국소 등장방형 근사. 형상이 없거나 잘못되면 null. */
export function distanceToRoute(point, geometry) {
  if (!validPoint(point) || !Array.isArray(geometry) || geometry.length < 2) return null;
  const cos = Math.cos(point[1] * Math.PI / 180);
  const xy = p => [(p[0] - point[0]) * 111320 * cos, (p[1] - point[1]) * 111320];
  let minimum = Infinity;
  for (let i = 1; i < geometry.length; i++) {
    if (!validPoint(geometry[i - 1]) || !validPoint(geometry[i])) continue;
    const a = xy(geometry[i - 1]), b = xy(geometry[i]);
    const dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy;
    if (length === 0) continue; // 같은 좌표가 반복된 선분은 건너뜀
    const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / length));
    minimum = Math.min(minimum, Math.hypot(a[0] + dx * t, a[1] + dy * t));
  }
  return Number.isFinite(minimum) ? minimum : null;
}

/** 위치 1건이 판정에 쓸 수 있는지. */
export function validFix(position, now = Date.now(), lastTimestamp = -Infinity) {
  return Boolean(position) && validPoint(position.coordinates) && Number.isFinite(position.timestamp)
    && position.timestamp <= now + 1000 && now - position.timestamp <= DEVIATION.maxAgeMs && position.timestamp > lastTimestamp
    && Number.isFinite(position.accuracy) && position.accuracy > 0 && position.accuracy <= DEVIATION.maxAccuracyMeters;
}

/** 단일 측정 평가(하위 호환). 형상 없는 구간은 판정하지 않는다. */
export function assessPosition(position, geometry, now = Date.now()) {
  if (!validFix(position, now)) return 'uncertain';
  const distance = distanceToRoute(position.coordinates, geometry);
  if (distance === null) return 'uncertain';
  return distance >= DEVIATION.thresholdMeters ? 'off-route' : 'on-route';
}

export const initialDeviation = Object.freeze({ phase: 'ON_ROUTE', count: 0, seenAt: null, acceptedAt: null, uncertain: true, distance: null });

/**
 * 이탈 상태 머신. ON_ROUTE → (70m 이상 첫 유효 측정) SUSPECT → (2초 이상 간격 3회) OFF_ROUTE → (45m 이하 2회) ON_ROUTE.
 * 무효 측정은 미확정 카운터를 초기화하지만, 확정된 이탈 상태를 자동으로 해제하지 않는다.
 */
export function measureDeviation(state, position, step, now = Date.now()) {
  const distance = hasGeometry(step) && position ? distanceToRoute(position.coordinates, step.geometry) : null;
  const fresh = Boolean(position) && Number.isFinite(position.timestamp) && position.timestamp > (state.seenAt ?? -Infinity) && position.timestamp <= now + 1000;
  const next = { ...state, seenAt: fresh ? position.timestamp : state.seenAt, distance };
  if (!fresh || distance === null || !validFix(position, now)) {
    return { ...next, phase: state.phase === 'OFF_ROUTE' ? 'OFF_ROUTE' : 'ON_ROUTE', count: 0, uncertain: true };
  }
  next.uncertain = false;
  const offRoute = state.phase === 'OFF_ROUTE';
  const qualifies = offRoute ? distance <= DEVIATION.recoverMeters : distance >= DEVIATION.thresholdMeters;
  const phase = offRoute ? 'OFF_ROUTE' : qualifies ? 'SUSPECT' : 'ON_ROUTE';
  if (!qualifies) return { ...next, phase, count: 0 };
  const gap = position.timestamp - (state.acceptedAt ?? -Infinity);
  if (gap < DEVIATION.minIntervalMs) return { ...next, phase };
  const count = gap > DEVIATION.maxGapMs ? 1 : state.count + 1;
  const confirmed = count >= (offRoute ? DEVIATION.recoverCount : DEVIATION.confirmCount);
  return { ...next, phase: confirmed ? (offRoute ? 'ON_ROUTE' : 'OFF_ROUTE') : phase, acceptedAt: position.timestamp, count: confirmed ? 0 : count };
}


export function freshFix(gps, maxAge=10000) {
  const age = Date.now() - gps.position?.timestamp;
  return gps.status === 'tracking' && age >= 0 && age <= maxAge;
}

const degrees = angle => (angle % 360 + 360) % 360;
const radians = Math.PI / 180;
const screenAngle = () => window.screen?.orientation?.angle ?? window.orientation ?? 0;

function projectedHeading(east, north, backEast, backNorth) {
  // With the screen upright its top edge points at the sky. Use the rear camera's horizontal axis.
  if (Math.hypot(east, north) < 0.55) { east = backEast; north = backNorth; }
  return Math.hypot(east, north) > 0.01 ? degrees(Math.atan2(east, north) / radians) : null;
}

export function compassHeading(event, screenRotation = 0) {
  const native = event.webkitCompassHeading, accuracy = event.webkitCompassAccuracy;
  if (Number.isFinite(native) && native >= 0 && native <= 360
    && (!Number.isFinite(accuracy) || (accuracy >= 0 && accuracy <= 50))) return degrees(native + screenRotation);
  if ((!event.absolute && event.type !== 'deviceorientationabsolute') || !Number.isFinite(event.alpha)) return null;
  const x = Math.sin(screenRotation * radians), y = Math.cos(screenRotation * radians);
  const beta = (event.beta ?? 0) * radians, gamma = (event.gamma ?? 0) * radians;
  const heading = projectedHeading(x * Math.cos(gamma), x * Math.sin(beta) * Math.sin(gamma) + y * Math.cos(beta),
    -Math.sin(gamma), Math.sin(beta) * Math.cos(gamma));
  return heading === null ? null : degrees(heading - event.alpha);
}

export function quaternionHeading(quaternion, screenRotation = 0) {
  if (quaternion?.length !== 4 || !quaternion.every(Number.isFinite)) return null;
  const norm = Math.hypot(...quaternion);
  if (Math.abs(norm - 1) > .02) return null;
  const [x,y,z,w] = quaternion.map(v => v / norm);
  const sx = Math.sin(screenRotation * radians), sy = Math.cos(screenRotation * radians);
  return projectedHeading(
    sx * (1 - 2*(y*y + z*z)) + sy * 2*(x*y - z*w),
    sx * 2*(x*y + z*w) + sy * (1 - 2*(x*x + z*z)),
    -2*(x*z + y*w), -2*(y*z - x*w)
  );
}

// The position's GPS course describes motion over the ground, independently of the phone's facing direction.
export function movingCourse(coords) {
  return Number.isFinite(coords.heading) && coords.heading >= 0 && coords.heading < 360
    && Number.isFinite(coords.speed) && coords.speed >= 1 && Number.isFinite(coords.accuracy) && coords.accuracy >= 0 && coords.accuracy <= 30
    ? coords.heading : null;
}

export function createCompass(onChange) {
  let enabled = false, attempt = 0, sensor = null, fallbackTimer, noReadingTimer;
  let bearing = null, course = null, courseAt = 0, state = 'idle', lastOutput = [];
  function publish() {
    const validCourse = Date.now()-courseAt <= DEVIATION.maxAgeMs ? course : null;
    const source = bearing !== null ? 'compass' : validCourse !== null ? 'course' : null;
    const next = [bearing ?? validCourse, source, bearing !== null ? 'active' : state];
    if (next.some((value,i) => value !== lastOutput[i])) { lastOutput = next; onChange(...next); }
  }
  function stopSensor() {
    if (sensor) { sensor.onreading = sensor.onerror = null; sensor.stop(); sensor = null; }
  }
  function readEvent(event) {
    if (!enabled || (!Number.isFinite(event.webkitCompassHeading) && !event.absolute && event.type !== 'deviceorientationabsolute')) return;
    const reading = compassHeading(event, screenAngle());
    if (reading === null) return;
    clearTimeout(fallbackTimer); clearTimeout(noReadingTimer); stopSensor();
    bearing = reading; state = 'active'; publish();
  }
  function fallbackSensor(id) {
    if (!enabled || id !== attempt || bearing !== null || sensor || typeof globalThis.AbsoluteOrientationSensor !== 'function') return;
    try {
      sensor = new AbsoluteOrientationSensor({frequency:10, referenceFrame:'device'});
      sensor.onreading = () => {
        const reading = quaternionHeading(sensor.quaternion, screenAngle());
        if (reading !== null) { bearing = reading; state = 'active'; clearTimeout(noReadingTimer); publish(); }
      };
      sensor.onerror = event => {
        stopSensor(); bearing = null;
        state = ['NotAllowedError','SecurityError'].includes(event.error?.name) ? 'denied' : 'unavailable';
        publish();
      };
      sensor.start();
    } catch (error) {
      stopSensor();
      state = error.name === 'SecurityError' || error.name === 'NotAllowedError' ? 'denied' : 'unavailable';
      publish();
    }
  }
  function listen() {
    window.addEventListener('deviceorientationabsolute',readEvent);
    window.addEventListener('deviceorientation',readEvent);
  }
  function start(retry = false) {
    if (enabled && (!retry || bearing !== null || state === 'waiting')) return;
    enabled = true;
    const id = ++attempt;
    clearTimeout(fallbackTimer); clearTimeout(noReadingTimer); stopSensor();
    listen(); // Let the browser deliver already-permitted vendor events even when the permission API is unavailable.
    state = 'waiting'; publish();
    // Also expose retry if a permission sheet is dismissed without settling its promise.
    noReadingTimer = setTimeout(() => {
      if (id === attempt && bearing === null && state === 'waiting') { state = 'unavailable'; publish(); }
    }, 4000);
    const watchForReading = () => {
      if (!enabled || attempt !== id || bearing !== null) return;
      fallbackTimer = setTimeout(() => fallbackSensor(id), 1200);
    };
    const sensorEvent = globalThis.DeviceOrientationEvent;
    if (!sensorEvent && !('ondeviceorientation' in window) && typeof globalThis.AbsoluteOrientationSensor !== 'function') {
      state = 'unsupported'; publish(); return;
    }
    if (typeof sensorEvent?.requestPermission !== 'function') { watchForReading(); return; }
    // Keep the first call on the tap stack. Older WebKit implementations accept only the no-argument form.
    request(true);
    function request(absolute) {
      const handleError = error => {
        if (attempt !== id || bearing !== null) return;
        if (absolute && error?.name === 'TypeError') { request(false); return; }
        if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') { state = 'denied'; publish(); }
        else watchForReading();
      };
      try {
        const result = absolute ? sensorEvent.requestPermission(true) : sensorEvent.requestPermission();
        Promise.resolve(result).then(permission => {
          if (attempt !== id || bearing !== null) return;
          if (permission === 'granted') watchForReading();
          else { state = 'denied'; publish(); }
        },handleError);
      } catch (error) { handleError(error); }
    }
  }
  return {
    start,
    fix(coords, timestamp) { course = movingCourse(coords); courseAt = timestamp; publish(); },
    refresh:publish,
    stop() {
      enabled = false; attempt++; clearTimeout(fallbackTimer); clearTimeout(noReadingTimer);
      window.removeEventListener('deviceorientationabsolute',readEvent);
      window.removeEventListener('deviceorientation',readEvent);
      stopSensor(); bearing = null; course = null; state = 'idle'; publish();
    }
  };
}

export function createGPS(onPosition, onStatus, onHeading = () => {}) {
  let watch = null, timer = null, generation = 0, polling = false, previousStatus = null;
  const compass = globalThis.window ? createCompass(onHeading) : null;
  let requestFix = null;
  function status(value) {
    if (value !== previousStatus) onStatus(value);
    previousStatus = value;
  }
  function stop() {
    generation++;
    if (watch !== null) navigator.geolocation?.clearWatch(watch);
    clearInterval(timer);
    timer = null; watch = null; polling = false; requestFix = null;
    compass?.stop();
  }
  return {
    get active() { return watch !== null; },
    start() {
      if (!globalThis.isSecureContext || !navigator.geolocation) return status('unavailable');
      if (watch !== null) { compass?.start(true); requestFix?.(); return; }
      const id = ++generation;
      compass?.start();
      const options = {enableHighAccuracy:true, maximumAge:0, timeout:10000};
      let last = -Infinity;
      const fix = p => {
        if (id !== generation || !p.coords || !Number.isFinite(p.timestamp) || p.timestamp <= last) return;
        const now = Date.now(), coordinates = [p.coords.longitude, p.coords.latitude];
        if (p.timestamp > now || now - p.timestamp > DEVIATION.maxAgeMs || !validPoint(coordinates)
          || !Number.isFinite(p.coords.accuracy) || p.coords.accuracy < 0) {
          if (now - last > DEVIATION.maxAgeMs) status('uncertain');
          return;
        }
        last = p.timestamp;
        previousStatus = null;
        compass?.fix(p.coords, last);
        onPosition({coordinates, accuracy:p.coords.accuracy, timestamp:last, source:'GPS'});
      };
      const error = e => {
        if (id !== generation) return;
        if (e.code === 1) { stop(); status('denied'); }
        else if (Date.now() - last > DEVIATION.maxAgeMs) status(e.code === 3 ? 'uncertain' : 'unavailable');
      };
      requestFix = () => navigator.geolocation.getCurrentPosition?.(fix, error, options);
      status('locating');
      try {
        watch = navigator.geolocation.watchPosition(fix, error, options);
        timer = setInterval(() => {
          if (id !== generation) return;
          compass?.refresh();
          if (polling || Date.now() - last < 4500) return;
          if (Number.isFinite(last) && Date.now() - last > DEVIATION.maxAgeMs) status('uncertain');
          polling = true;
          navigator.geolocation.getCurrentPosition(p => { if (id === generation) polling=false; fix(p); },
            e => { if (id === generation) polling=false; error(e); }, options);
        }, 3000);
      } catch { stop(); status('unavailable'); }
    },
    retryCompass() { if (watch !== null) compass?.start(true); },
    stop() { stop(); status('idle'); }
  };
}
