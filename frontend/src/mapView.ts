import type { Coordinate } from './navigation.ts';

// 지도의 보이는 범위 계산(순수 함수). 서울시청을 기본 중심으로 쓴다.
export const SEOUL_CENTER: Coordinate = { lat: 37.5665, lng: 126.978 };

export type MapView = {
  center: Coordinate;
  zoom: number | null;
  bounds: { north: number; south: number; east: number; west: number } | null;
};

export function mapView(origin: Coordinate | null, destination: Coordinate | null): MapView {
  if (origin && destination) {
    if (origin.lat === destination.lat && origin.lng === destination.lng) return { center: origin, zoom: 15, bounds: null };
    return {
      center: { lat: (origin.lat + destination.lat) / 2, lng: (origin.lng + destination.lng) / 2 },
      zoom: null,
      bounds: {
        north: Math.max(origin.lat, destination.lat), south: Math.min(origin.lat, destination.lat),
        east: Math.max(origin.lng, destination.lng), west: Math.min(origin.lng, destination.lng),
      },
    };
  }
  const single = origin ?? destination;
  if (single) return { center: single, zoom: 15, bounds: null };
  return { center: SEOUL_CENTER, zoom: 12, bounds: null };
}
