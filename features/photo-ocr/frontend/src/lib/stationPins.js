import rail from '../../../backend/data/seoul_subway.json';

export function stationPins(lang) {
  const pins = new Map();
  for (const s of rail.stations) {
    if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
    const key = [s.name,s.lat,s.lon].join('|');
    const existing = pins.get(key);
    if (existing) {
      existing.lines.add(s.line);
      continue;
    }
    const ko = s.name.endsWith('역') ? s.name : s.name+'역';
    pins.set(key,{name:lang==='ko' || !s[lang] ? ko : s[lang]+' ('+ko+')',
      lat:s.lat,lon:s.lon,lines:new Set([s.line])});
  }
  return [...pins.values()].map(({lines,...place})=>({...place,address:[...lines].join(' · '),type:'station'}));
}
