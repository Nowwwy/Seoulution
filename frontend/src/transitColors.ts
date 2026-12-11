import type { RouteLeg } from './routeView.ts';

// Keys are ODsay subwayCode values, including separate identifiers for Incheon lines.
const railColors: Record<number, string> = {
  1: '#0052A4', 2: '#00A84D', 3: '#EF7C1C', 4: '#00A5DE', 5: '#996CAC',
  6: '#CD7C2F', 7: '#747F00', 8: '#E6186C', 9: '#BDB092',
  21: '#7CA8D5', 22: '#ED8B00', 91: '#9A6292', 101: '#0090D2', 102: '#FFCD12',
  104: '#77C4A3', 107: '#6FB245', 108: '#0C8E72', 109: '#D4003B', 110: '#FDA600',
  112: '#003DA5', 113: '#B7C452', 114: '#8FC31F', 115: '#AD8605', 116: '#F5A200', 117: '#6789CA',
};
const namedRail: Record<string, number> = {
  'GTX-A': 91, 공항철도: 101, 자기부상철도: 102, 경의중앙선: 104, 에버라인: 107,
  용인경전철: 107, 경춘선: 108, 신분당선: 109, 의정부경전철: 110, 경강선: 112,
  우이신설선: 113, 서해선: 114, 김포골드라인: 115, 수인분당선: 116, 신림선: 117,
};

function railTypeFromName(name: string): number | null {
  const short = name.replace(/\s+/g, '').replace(/^수도권/, '');
  const seoul = short.match(/^(?:서울)?([1-9])호선(?:급행|지선|\(.*\))?$/);
  if (seoul) return Number(seoul[1]);
  const incheon = short.match(/^인천([12])호선$/);
  if (incheon) return 20 + Number(incheon[1]);
  return namedRail[short] ?? null;
}

const busColors: Record<number, string> = {
  3: '#369937',  // 마을
  4: '#D63D3C',  // 직행좌석
  11: '#2864C8', // 간선
  12: '#369937', // 지선
  13: '#E5B520', // 순환
  14: '#D63D3C', // 광역
};
const unknown = '#474253';

export function legStyle(leg: RouteLeg): {color: string; label: string | null} {
  if (leg.mode === 'WALK') return {color: '#576879', label: null};
  const options = leg.lineOptions ?? [];
  const option = options.find(item => leg.geometryLineType != null && item.type === leg.geometryLineType) ?? options[0];
  const label = option?.name ?? leg.lineName ?? null;
  const code = option?.type ?? leg.geometryLineType;
  if (leg.mode === 'SUBWAY') {
    const type = code ?? railTypeFromName(label ?? '');
    return {color: type == null ? unknown : railColors[type] ?? unknown, label};
  }
  const color = option?.color ?? (code == null ? unknown : busColors[code] ?? unknown);
  return {color, label};
}
