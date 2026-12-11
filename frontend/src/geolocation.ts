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

type Geo = Pick<Geolocation, 'watchPosition' | 'clearWatch'>;

export function useGeolocation(geo: Geo | undefined = typeof navigator !== 'undefined' ? navigator.geolocation : undefined) {
  const [status, setStatus] = useState<GpsStatus>(geo ? 'IDLE' : 'UNSUPPORTED');
  const [fix, setFix] = useState<LocationFix | null>(null);
  const [tracking, setTracking] = useState(false);
  const watchId = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (watchId.current !== null) geo?.clearWatch(watchId.current);
    watchId.current = null;
    setTracking(false);
    setFix(null); // 안내 종료 시 위치를 지운다
    setStatus(geo ? 'IDLE' : 'UNSUPPORTED');
  }, [geo]);

  // 사용자가 버튼을 눌렀을 때만 권한을 요청한다. 이미 추적 중이면 watcher를 중복 등록하지 않는다.
  const start = useCallback(() => {
    if (!geo) { setStatus('UNSUPPORTED'); return; }
    if (watchId.current !== null) return;
    setStatus('REQUESTING');
    setTracking(true);
    watchId.current = geo.watchPosition(
      (position) => {
        const next = toLocationFix(position);
        if (!next) return;
        setFix(next);
        setStatus('ACTIVE');
      },
      (error) => {
        const next = statusFromError(error.code);
        setStatus(next);
        // 권한 거부는 다시 묻지 않도록 watcher를 정리한다. 일시적 오류는 계속 수신을 기다린다.
        if (next === 'DENIED' && watchId.current !== null) {
          geo.clearWatch(watchId.current);
          watchId.current = null;
          setTracking(false);
        }
      },
      GPS_OPTIONS,
    );
  }, [geo]);

  useEffect(() => () => {
    if (watchId.current !== null) geo?.clearWatch(watchId.current);
    watchId.current = null;
  }, [geo]);

  return { status, fix, start, stop, tracking };
}
