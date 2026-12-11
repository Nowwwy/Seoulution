import { useCallback, useEffect, useRef, useState } from 'react';
import type { Coordinate } from './navigation.ts';

// 브라우저 GPS(watchPosition). 위치는 이 기기 메모리에만 두고 저장하지 않는다.
// GPS 갱신마다 외부 API를 호출하지 않는다(거리 계산만 로컬에서 수행).
export const GPS_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 };

export type LocationFix = {
  coordinate: Coordinate;
  accuracyMeters: number;
  timestampMs: number;
  source: 'GPS' | 'SIMULATION';
};

export type GpsStatus = 'IDLE' | 'REQUESTING' | 'ACTIVE' | 'DENIED' | 'UNAVAILABLE' | 'TIMEOUT' | 'UNSUPPORTED';

export function toLocationFix(position: { coords: { latitude: number; longitude: number; accuracy: number }; timestamp: number }): LocationFix | null {
  const { latitude: lat, longitude: lng, accuracy } = position.coords;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (!Number.isFinite(accuracy) || accuracy < 0 || !Number.isFinite(position.timestamp)) return null;
  return { coordinate: { lat, lng }, accuracyMeters: accuracy, timestampMs: position.timestamp, source: 'GPS' };
}

// GeolocationPositionError.code: 1 권한 거부, 2 위치 수신 불가, 3 시간 초과
export function statusFromError(code: number): GpsStatus {
  if (code === 1) return 'DENIED';
  if (code === 3) return 'TIMEOUT';
  return 'UNAVAILABLE';
}

type Geo = Pick<Geolocation, 'watchPosition' | 'clearWatch' | 'getCurrentPosition'>;
const REFRESH_MS = 4500;
// A fix can be up to 10 s old on receipt. Keep the confirmed fix through the 5 s cancel window.
export const REROUTE_FIX_MAX_AGE_MS = 20000;

export function useGeolocation(geo: Geo | undefined = typeof navigator !== 'undefined' ? navigator.geolocation : undefined) {
  const [status, setStatus] = useState<GpsStatus>(geo ? 'IDLE' : 'UNSUPPORTED');
  const [fix, setFix] = useState<LocationFix | null>(null);
  const [tracking, setTracking] = useState(false);
  const cleanup = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    cleanup.current?.();
    setTracking(false);
    setFix(null);
    setStatus(geo ? 'IDLE' : 'UNSUPPORTED');
  }, [geo]);

  const start = useCallback(() => {
    if (!geo) { setStatus('UNSUPPORTED'); return; }
    if (cleanup.current || !window.isSecureContext) return;
    let active = true;
    let polling = false;
    let latest = -Infinity;
    let watchId: number | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    cleanup.current = () => {
      active = false;
      if (watchId !== undefined) geo.clearWatch(watchId);
      clearInterval(timer);
      cleanup.current = null;
    };
    function receive(position: GeolocationPosition) {
      if (!active) return;
      const next = toLocationFix(position);
      if (!next || next.timestampMs <= latest || Date.now() - next.timestampMs > 10000 || next.timestampMs > Date.now()) return;
      latest = next.timestampMs;
      setFix(next);
      setStatus('ACTIVE');
    }
    function fail(error: GeolocationPositionError) {
      if (!active) return;
      const next = statusFromError(error.code);
      if (next !== 'DENIED' && Date.now() - latest <= REROUTE_FIX_MAX_AGE_MS) return;
      if (next === 'DENIED') {
        cleanup.current?.();
        setTracking(false);
      }
      setFix(null);
      setStatus(next);
    }
    setStatus('REQUESTING');
    setTracking(true);
    try {
      watchId = geo.watchPosition(receive, fail, GPS_OPTIONS);
      // Some providers only notify a watcher on movement. Request a new sample when quiet.
      timer = setInterval(() => {
        if (!active || document.hidden || polling || Date.now() - latest < REFRESH_MS) return;
        if (Number.isFinite(latest) && Date.now() - latest > REROUTE_FIX_MAX_AGE_MS) { setFix(null); setStatus('TIMEOUT'); }
        if (typeof geo.getCurrentPosition !== 'function') return;
        polling = true;
        geo.getCurrentPosition(p => { polling = false; receive(p); }, e => { polling = false; fail(e); }, GPS_OPTIONS);
      }, REFRESH_MS);
    } catch {
      cleanup.current?.();
      setFix(null); setTracking(false); setStatus('UNAVAILABLE');
    }
  }, [geo]);

  useEffect(() => () => cleanup.current?.(), [geo]);
  return { status, fix, start, stop, tracking };
}
