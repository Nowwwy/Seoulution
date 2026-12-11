import { useEffect, useRef, useState } from 'react';
import { googleAuthFailed, googleStatus, GooglePlacesError, loadGoogleMaps } from './googlePlaces.ts';
import type { GoogleErrorCode, Language, Messages } from './i18n.ts';
import type { Place } from './places.ts';
import { mapView } from './mapView.ts';
import type { LocationFix } from './geolocation.ts';
import type { Geometry } from './navigation.ts';

// Google 지도 위에는 출발지·목적지 마커, 현재 위치(정확도 원), 직접 만든 가상 경로선만 표시한다.
// ODsay 경로 좌표의 Google 지도 중첩은 계약 확인(API_COMPLIANCE.md) 전이라 그리지 않는다.
// 지도 로고·저작권 표시는 기본 UI 그대로 두고 가리지 않는다.
const MAP_ID = (import.meta.env?.VITE_GOOGLE_MAP_ID ?? '').trim() || 'DEMO_MAP_ID';

type Libraries = { Map: typeof google.maps.Map; AdvancedMarkerElement: typeof google.maps.marker.AdvancedMarkerElement; Circle: typeof google.maps.Circle; Polyline: typeof google.maps.Polyline };

type Props = {
  origin: Place | null; destination: Place | null; language: Language; m: Messages; placeLabel: (place: Place) => string;
  position?: LocationFix | null; routeLine?: Geometry | null;
};

function pin(text: string, kind: 'origin' | 'destination' | 'position'): HTMLElement {
  const element = document.createElement('div');
  element.className = `map-pin map-pin-${kind}`;
  element.textContent = text; // 텍스트로만 넣는다(HTML 해석 없음)
  return element;
}

export function RouteMap({ origin, destination, language, m, placeLabel, position = null, routeLine = null }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const libraries = useRef<Libraries | null>(null);
  const markers = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const positionMarker = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const accuracyCircle = useRef<google.maps.Circle | null>(null);
  const lines = useRef<google.maps.Polyline[]>([]);
  const [error, setError] = useState<GoogleErrorCode | null>(googleStatus() === 'NO_KEY' ? 'NO_KEY' : null);
  const [ready, setReady] = useState(false);

  // 지도는 화면당 한 번만 만든다.
  useEffect(() => {
    if (googleStatus() === 'NO_KEY') return;
    let cancelled = false;
    loadGoogleMaps(language)
      .then(async () => {
        const [{ Map, Circle, Polyline }, { AdvancedMarkerElement }] = await Promise.all([
          google.maps.importLibrary('maps') as Promise<google.maps.MapsLibrary>,
          google.maps.importLibrary('marker') as Promise<google.maps.MarkerLibrary>,
        ]);
        if (cancelled || !container.current || map.current) return;
        libraries.current = { Map, AdvancedMarkerElement, Circle, Polyline };
        const view = mapView(null, null);
        map.current = new Map(container.current, {
          center: view.center, zoom: view.zoom ?? 12, mapId: MAP_ID,
          streetViewControl: false, mapTypeControl: false, fullscreenControl: false, clickableIcons: false,
        });
        setReady(true);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof GooglePlacesError ? reason.code : 'LOAD_FAILED');
      });
    return () => { cancelled = true; };
  }, [language]);

  // 출발지·목적지가 바뀌면 마커와 보이는 범위만 갱신한다(외부 API 추가 호출 없음).
  useEffect(() => {
    const current = map.current;
    const libs = libraries.current;
    if (!ready || !current || !libs) return;
    if (googleAuthFailed()) { setError('AUTH_FAILED'); return; }
    for (const marker of markers.current) marker.map = null;
    markers.current = [];
    const add = (place: Place, kind: 'origin' | 'destination', label: string) => {
      markers.current.push(new libs.AdvancedMarkerElement({
        map: current, position: place.coordinate, title: `${label}: ${placeLabel(place)}`, content: pin(label, kind),
      }));
    };
    if (origin) add(origin, 'origin', m.mapOrigin);
    if (destination) add(destination, 'destination', m.mapDestination);
    const view = mapView(origin?.coordinate ?? null, destination?.coordinate ?? null);
    if (view.bounds) current.fitBounds(view.bounds, 64);
    else { current.setCenter(view.center); if (view.zoom !== null) current.setZoom(view.zoom); }
  }, [ready, origin, destination, m, placeLabel]);

  // 현재 위치는 GPS 갱신마다 마커·원만 옮긴다(지도 범위는 바꾸지 않음, 외부 API 호출 없음).
  useEffect(() => {
    const current = map.current;
    const libs = libraries.current;
    if (!ready || !current || !libs) return;
    if (!position) {
      if (positionMarker.current) positionMarker.current.map = null;
      accuracyCircle.current?.setMap(null);
      positionMarker.current = null;
      accuracyCircle.current = null;
      return;
    }
    const label = position.source === 'GPS' ? m.mapPosition : m.sourceVirtual;
    if (!positionMarker.current) {
      positionMarker.current = new libs.AdvancedMarkerElement({ map: current, zIndex: 10 });
    }
    positionMarker.current.position = position.coordinate;
    positionMarker.current.title = label;
    positionMarker.current.content = pin(label, 'position');
    if (!accuracyCircle.current) {
      accuracyCircle.current = new libs.Circle({
        map: current, clickable: false, strokeColor: '#1a73e8', strokeOpacity: 0.6, strokeWeight: 1, fillColor: '#1a73e8', fillOpacity: 0.12,
      });
    }
    accuracyCircle.current.setCenter(position.coordinate);
    accuracyCircle.current.setRadius(position.accuracyMeters);
  }, [ready, position, m]);

  // 가상 경로선(직접 만든 시험용 좌표). 불연속 구간은 선을 나눠 그린다.
  useEffect(() => {
    const current = map.current;
    const libs = libraries.current;
    if (!ready || !current || !libs) return;
    for (const line of lines.current) line.setMap(null);
    lines.current = [];
    if (!routeLine) return;
    const parts = routeLine.type === 'LineString' ? [routeLine.coordinates] : routeLine.coordinates;
    for (const part of parts) {
      lines.current.push(new libs.Polyline({
        map: current, clickable: false, path: part.map(([lng, lat]) => ({ lat, lng })),
        strokeOpacity: 0, icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeColor: '#5b6b7a', scale: 3 }, offset: '0', repeat: '14px' }],
      }));
    }
  }, [ready, routeLine]);

  return (
    <section aria-label={m.mapLabel} className="route-map">
      {error ? (
        <p role="status" className="hint">{m.mapUnavailable(m.googleErrors[error])}</p>
      ) : (
        <div ref={container} className="map-canvas" role="region" aria-label={m.mapLabel} />
      )}
      <p className="hint">{m.mapNotice}</p>
      {routeLine && <p className="hint">{m.mapSimulationLine}</p>}
    </section>
  );
}
