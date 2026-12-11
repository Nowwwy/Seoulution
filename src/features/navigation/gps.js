import { validPoint } from '../../shared/contracts.js';
/** Distance from a point to a route polyline in metres, local equirectangular projection. */
export function distanceToRoute(point, geometry) {
  const cos = Math.cos(point[1] * Math.PI / 180);
  const xy = p => [(p[0] - point[0]) * 111320 * cos, (p[1] - point[1]) * 111320];
  let minimum = Infinity;
  for (let i = 1; i < geometry.length; i++) {
    const a = xy(geometry[i - 1]), b = xy(geometry[i]);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / (dx * dx + dy * dy || 1)));
    minimum = Math.min(minimum, Math.hypot(a[0] + dx * t, a[1] + dy * t));
  }
  return minimum;
}
export function assessPosition(position, geometry, now = Date.now()) {
  if (!position || !validPoint(position.coordinates) || !Array.isArray(geometry) || geometry.length < 2 || !geometry.every(validPoint) || !Number.isFinite(position.timestamp) || now - position.timestamp > 30000 || position.timestamp > now + 5000 || !Number.isFinite(position.accuracy) || position.accuracy > 80 || position.accuracy <= 0) return 'uncertain';
  return distanceToRoute(position.coordinates, geometry) > Math.max(150, position.accuracy * 2) ? 'off-route' : 'on-route';
}
export function createGPS(onPosition, onStatus) {
  let watch = null, timer = null, lastFix = 0;
  const stop = () => { if (watch !== null) navigator.geolocation?.clearWatch(watch); clearInterval(timer); watch = null; timer = null; };
  return {
    start() {
      stop();
      if (!globalThis.isSecureContext || !navigator.geolocation) return onStatus('unavailable');
      lastFix = Date.now(); onStatus('locating');
      watch = navigator.geolocation.watchPosition(p => {
        lastFix = Date.now();
        onPosition({ coordinates: [p.coords.longitude, p.coords.latitude], accuracy: p.coords.accuracy, timestamp: p.timestamp });
      }, error => onStatus(error.code === 1 ? 'denied' : 'unavailable'), { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
      timer = setInterval(() => { if (Date.now() - lastFix > 30000) onStatus('uncertain'); }, 5000);
    },
    stop() { stop(); onStatus('idle'); }
  };
}
