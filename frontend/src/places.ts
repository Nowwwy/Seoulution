import type { Coordinate } from './navigation.ts';

export type PlaceSource = 'OSM' | 'ODSAY' | 'GOOGLE' | 'SIMULATION' | 'GPS';
// placeId는 Google 결과에만 있으며 세션 안에서만 사용한다(저장·재배포 금지).
export type Place = { name: string; coordinate: Coordinate; placeId?: string; detail?: string; source: PlaceSource };
type SyntheticPlace = { name: string; coordinate: Coordinate; aliases: string[] };

// 합성(가상) 장소 목록. 좌표는 시연용 근사값이며 실제 공급자 데이터가 아니다.
// Google Maps 키가 없거나 Google 검색이 실패할 때만 대체 데이터로 쓴다.
export const syntheticPlaces: SyntheticPlace[] = [
  { name: '명동역 (가상)', coordinate: { lat: 37.5609, lng: 126.9862 }, aliases: ['명동', 'myeongdong', 'myeong-dong'] },
  { name: '성수역 (가상)', coordinate: { lat: 37.5446, lng: 127.0559 }, aliases: ['성수', 'seongsu'] },
  { name: '동대문디자인플라자 (가상)', coordinate: { lat: 37.5665, lng: 127.0092 }, aliases: ['ddp', '동대문', 'dongdaemun', 'dongdaemun design plaza'] },
  { name: '충무로역 (가상)', coordinate: { lat: 37.5612, lng: 126.9942 }, aliases: ['충무로', 'chungmuro'] },
  { name: '회현역 (가상)', coordinate: { lat: 37.5585, lng: 126.9781 }, aliases: ['회현', 'hoehyeon', '남대문시장', 'namdaemun'] },
  { name: '서울역 (가상)', coordinate: { lat: 37.5547, lng: 126.9707 }, aliases: ['서울역', 'seoul station'] },
  { name: '홍대입구역 (가상)', coordinate: { lat: 37.5572, lng: 126.9245 }, aliases: ['홍대', 'hongdae', 'hongik'] },
  { name: '경복궁 (가상)', coordinate: { lat: 37.5796, lng: 126.9770 }, aliases: ['경복궁', 'gyeongbokgung', 'gyeongbok palace'] },
  { name: '강남역 (가상)', coordinate: { lat: 37.4979, lng: 127.0276 }, aliases: ['강남', 'gangnam'] },
];

export function normalizeQuery(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\(가상\)/g, '')
    .replace(/[\s\-_.,·()]/g, '');
}

export function searchSyntheticPlaces(query: string, candidates: readonly SyntheticPlace[] = syntheticPlaces): Place[] {
  const needle = normalizeQuery(query);
  if (!needle) return [];
  return candidates
    .filter((place) => [place.name, ...place.aliases].some((text) => normalizeQuery(text).includes(needle)))
    .map(({ name, coordinate }) => ({ name, coordinate, source: 'SIMULATION' as const }));
}

export function samePlace(a: Place | null, b: Place | null): boolean {
  if (a === null || b === null) return false;
  if (a.placeId && b.placeId) return a.source === b.source && a.placeId === b.placeId;
  return a.name === b.name && a.coordinate.lat === b.coordinate.lat && a.coordinate.lng === b.coordinate.lng;
}
