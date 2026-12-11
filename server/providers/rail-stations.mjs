// Join the OCR station graph to the selected ODsay stop order. Never infer branch direction by station number.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { railLineKey } from '../../src/shared/rail-lines.js';

const asset = new URL('../../카메라기능+한국어카드/seoulution_photo/assets/rail-stations.json.gz', import.meta.url);
const sourceUrl = 'https://github.com/Nowwwy/Seoulution/tree/fe63bfb/카메라기능+한국어카드';
const { stops, neighbours } = JSON.parse(gunzipSync(readFileSync(asset)));
const stationKey = (line,name) => railLineKey(line)+'/'+name;
// The full station directory includes translated names even for stops without graph coordinates.
const directory = new URL('../../features/photo-ocr/backend/data/seoul_subway.json', import.meta.url);
const {stations} = JSON.parse(readFileSync(directory,'utf8'));
const labels = new Map(stations.map(row => [stationKey(row.line,row.name),row]));
const byName = new Map();
for (const [id, [name]] of Object.entries(stops)) {
  const key = stationKey(id.split('/')[0],name);
  byName.set(key, byName.has(key) ? null : id);
}

function stationId(line, name) {
  return byName.get(stationKey(line,name));
}

export function railStationNames(name, line) {
  const row=labels.get(stationKey(line,name));
  return {ko:name,en:row?.en || name,ja:row?.ja || name,zh:row?.zh || name};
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
