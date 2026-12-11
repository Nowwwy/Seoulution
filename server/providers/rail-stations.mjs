// Join the OCR station graph to the selected ODsay stop order. Never infer branch direction by station number.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const asset = new URL('../../카메라기능+한국어카드/seoulution_photo/assets/rail-stations.json.gz', import.meta.url);
const sourceUrl = 'https://github.com/Nowwwy/Seoulution/tree/fe63bfb/카메라기능+한국어카드';
const { stops, neighbours } = JSON.parse(gunzipSync(readFileSync(asset)));
const byName = new Map();
for (const [id, [name]] of Object.entries(stops)) {
  const key = id.split('/')[0] + '/' + name;
  byName.set(key, byName.has(key) ? null : id);
}

function stationId(line, name) {
  const key=String(line || '').replace(/^수도권\s*/, '').replace(/^(\d+)$/, '$1호선');
  return byName.get(key+'/'+name);
}

export function railStationNames(name, line) {
  const id=stationId(line,name);
  const [en,ja,zh]=stops[id]?.[4] || [];
  return {ko:name,en:en || name,ja:ja || name,zh:zh || name};
}

export function addRailStations(step) {
  const idFor = station => stationId(step.line,station.name.ko);
  const routePlaces = new Map();
  for (const station of step.stops) {
    const key = idFor(station);
    if (!key) continue;
    const [en, ja, zh] = stops[key][4] || [];
    const ko = station.name.ko;
    station.name = {ko, en:en || ko, ja:ja || ko, zh:zh || ko};
    routePlaces.set(key, station);
  }
  const placeFor = id => {
    if (routePlaces.has(id)) return routePlaces.get(id);
    const [ko,lat,lng,,aliases] = stops[id];
    const [en,ja,zh] = aliases || [];
    return {id, coordinates:[lng,lat], name:{ko,en:en || ko,ja:ja || ko,zh:zh || ko}};
  };
  step.adjacencies = [];
  for (let i=0; i<step.stops.length-1; i++) {
    const station=step.stops[i];
    const adjacent=neighbours[idFor(station)];
    if (adjacent?.length!==2 || !adjacent.includes(idFor(step.stops[i+1]))) continue;
    step.adjacencies.push({stationId:station.id,line:step.line,verified:true,sourceUrl,neighbors:adjacent.map(placeFor)});
  }
}
