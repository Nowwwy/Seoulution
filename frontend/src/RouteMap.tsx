import { useEffect, useRef, useState } from 'react';
import { googleAuthFailed, googleStatus, GooglePlacesError, loadGoogleMaps } from './googlePlaces.ts';
import type { GoogleErrorCode, Language, Messages } from './i18n.ts';
import type { Place } from './places.ts';
import { metersBetween } from './navigation.ts';
import { mapView } from './mapView.ts';
import type { LocationFix } from './geolocation.ts';
import { mapLegend, type MapLine } from './routeView.ts';
import { TileMap } from './TileMap.tsx';

const MAP_ID = (import.meta.env?.VITE_GOOGLE_MAP_ID ?? '').trim() || 'DEMO_MAP_ID';

type Libraries = { Map: typeof google.maps.Map; AdvancedMarkerElement: typeof google.maps.marker.AdvancedMarkerElement; Circle: typeof google.maps.Circle; Polyline: typeof google.maps.Polyline };

type Props = {
  origin: Place | null; destination: Place | null; language: Language; m: Messages; placeLabel: (place: Place) => string;
  position?: LocationFix | null; lines: MapLine[];
};

function pin(text: string, kind: 'origin' | 'destination' | 'position'): HTMLElement {
  const element = document.createElement('div');
  element.className = `map-pin map-pin-${kind}`;
  element.textContent = text; // 텍스트로만 넣는다(HTML 해석 없음)
  return element;
}

export function RouteMap({ origin, destination, language, m, placeLabel, position = null, lines: routeLines }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const libraries = useRef<Libraries | null>(null);
  const markers = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const originMarker = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const positionMarker = useRef<google.maps.marker.AdvancedMarkerElement | null>(null);
  const accuracyCircle = useRef<google.maps.Circle | null>(null);
  const lines = useRef<google.maps.Polyline[]>([]);
  const [error, setError] = useState<GoogleErrorCode | null>(googleStatus() === 'NO_KEY' ? 'NO_KEY' : null);
  const [ready, setReady] = useState(false);

  // 지도는 화면당 한 번만 만든다.
  useEffect(() => {
    if (googleStatus() === 'NO_KEY') return;
    const authError = () => setError('AUTH_FAILED');
    window.addEventListener('seoulution-map-auth-failed', authError);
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
    return () => { cancelled = true; window.removeEventListener('seoulution-map-auth-failed', authError); };
  }, [language]);

  // 출발지·목적지가 바뀌면 마커와 보이는 범위만 갱신한다(외부 API 추가 호출 없음).
  useEffect(() => {
    const current = map.current;
    const libs = libraries.current;
    if (!ready || !current || !libs) return;
    if (googleAuthFailed()) { setError('AUTH_FAILED'); return; }
    for (const marker of markers.current) marker.map = null;
    markers.current = [];
    originMarker.current = null;
    const add = (place: Place, kind: 'origin' | 'destination', label: string) => {
      const marker = new libs.AdvancedMarkerElement({
        map: current, position: place.coordinate, title: `${label}: ${placeLabel(place)}`, content: pin(label, kind),
      });
      markers.current.push(marker);
      if (kind === 'origin') originMarker.current = marker;
    };
    if (origin) add(origin, 'origin', m.mapOrigin);
    if (destination) add(destination, 'destination', m.mapDestination);
    const view = mapView(origin?.coordinate ?? null, destination?.coordinate ?? null);
    if (routeLines.length) {
      const bounds = new google.maps.LatLngBounds();
      for (const line of routeLines) for (const [lng,lat] of line.path) bounds.extend({lat,lng});
      if (origin) bounds.extend(origin.coordinate);
      if (destination) bounds.extend(destination.coordinate);
      current.fitBounds(bounds, 32);
    } else if (view.bounds) current.fitBounds(view.bounds, 64);
    else { current.setCenter(view.center); if (view.zoom !== null) current.setZoom(view.zoom); }
  }, [ready, origin, destination, m, placeLabel, routeLines]);

  // 현재 위치는 GPS 갱신마다 마커·원만 옮긴다(지도 범위는 바꾸지 않음, 외부 API 호출 없음).
  useEffect(() => {
    const current = map.current;
    const libs = libraries.current;
    if (!ready || !current || !libs) return;
    const atStart = !!(position && origin && metersBetween(position.coordinate, origin.coordinate) < 12);
    if (originMarker.current) originMarker.current.map = atStart ? null : current;
    if (!position) {
      if (positionMarker.current) positionMarker.current.map = null;
      accuracyCircle.current?.setMap(null);
      positionMarker.current = null;
      accuracyCircle.current = null;
      return;
    }
    if (!origin && !destination) current.panTo(position.coordinate);
    const label = atStart ? `${m.mapOrigin} · ${m.mapPosition}` : position.source === 'GPS' ? m.mapPosition : m.sourceVirtual;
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
  }, [ready, position, m, origin, destination, routeLines, placeLabel]);

  // Provider sections remain separate at discontinuities.
  useEffect(() => {
    const current = map.current;
    const libs = libraries.current;
    if (!ready || !current || !libs) return;
    for (const line of lines.current) line.setMap(null);
    lines.current = [];
    for (const line of routeLines) {
      const color = line.color;
      const path = line.path.map(([lng, lat]) => ({ lat, lng }));
      const walk = line.mode === 'WALK';
      const weight = walk ? 7 : 5;
      const { Polyline } = libs;
      function draw(color: string, width: number, zIndex: number) {
        const dashed = line.approximate;
        lines.current.push(new Polyline({
          map: current, clickable: false, path, zIndex, strokeColor: color, strokeWeight: width, strokeOpacity: dashed ? 0 : 1,
          icons: dashed ? [{icon: {path: 'M 0,-3 0,3', strokeOpacity: 1, strokeColor: color, strokeWeight: width, scale: 1},
            offset: '0', repeat: '13px'}] : undefined,
        }));
      }
      if (walk) draw('#ffffff', weight + 3, 3);
      draw(color, weight, walk ? 4 : 2);
    }
  }, [ready, routeLines]);

  return (
    <section aria-label={m.mapLabel} className="route-map">
      {error ? (
        <TileMap origin={origin} destination={destination} lines={routeLines} position={position} label={m.mapLabel}/>
      ) : (
        <div ref={container} className="map-canvas" role="region" aria-label={m.mapLabel} />
      )}
      {routeLines.length > 0 && (
        <ul className="route-legend">
          {Array.from(mapLegend(routeLines), ([key, line]) => (
            <li key={key}>
              <span aria-hidden="true" style={{ backgroundColor: line.color }} />
              {line.mode === 'WALK' ? m.walk(null) : line.mode === 'BUS' ? m.busLine(line.label) : line.label ?? m.railLabel}
            </li>
          ))}
        </ul>
      )}
      {routeLines.some(line => line.approximate) && <p className="hint">{m.mapNotice}</p>}
      {routeLines.length > 0 && <p className="attribution">{m.routeAttribution}</p>}
    </section>
  );
}
