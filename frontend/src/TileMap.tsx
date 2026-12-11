import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Place } from './places.ts';
import type { MapLine } from './routeView.ts';
import type { LocationFix } from './geolocation.ts';
import { SEOUL_CENTER } from './mapView.ts';

export function TileMap({origin, destination, lines, position, label}: {
  origin: Place | null; destination: Place | null; lines: MapLine[]; position: LocationFix | null; label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  useEffect(() => {
    const view = L.map(host.current!).setView(SEOUL_CENTER, 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(view);
    map.current = view;
    return () => { view.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const view = map.current!;
    const group = L.featureGroup().addTo(view);
    for (const line of lines) {
      const path = line.path.map(([lng, lat]): [number, number] => [lat, lng]);
      const walk = line.mode === 'WALK';
      const dashArray = line.approximate ? '6 8' : undefined;
      if (walk) L.polyline(path, {color: '#ffffff', opacity: 1, weight: 10, dashArray, interactive: false}).addTo(group);
      L.polyline(path, {color: line.color, opacity: 1, weight: walk ? 7 : 5, dashArray, interactive: false}).addTo(group);
    }
    for (const [place, color] of [[origin, '#1a73e8'], [destination, '#d93025']] as const) {
      if (!place || place.source === 'GOOGLE') continue;
      const caption = document.createElement('span');
      caption.textContent = place.name;
      L.circleMarker(place.coordinate, {color:'#fff',fillColor:color,fillOpacity:1,radius:8})
        .bindTooltip(caption).addTo(group);
    }
    const bounds = group.getBounds();
    if (bounds.isValid()) view.fitBounds(bounds, {padding:[24,24],maxZoom:16});
    return () => { group.remove(); };
  }, [origin, destination, lines]);
  useEffect(() => {
    const view = map.current!;
    if (!position) return;
    const group = L.layerGroup().addTo(view);
    L.circle(position.coordinate, {radius:position.accuracyMeters, weight:1}).addTo(group);
    L.circleMarker(position.coordinate, {radius:5,fillOpacity:1}).addTo(group);
    if (!origin && !destination) view.panTo(position.coordinate);
    return () => { group.remove(); };
  }, [position,origin,destination]);
  return <div ref={host} className="map-canvas" role="region" aria-label={label}/>;
}
