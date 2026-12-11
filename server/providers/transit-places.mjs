// Published stop names, IDs and coordinates already bundled with the city's transit graph.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {railLineLabel} from '../../src/shared/rail-lines.js';
import { stationQuery } from '../../src/shared/search-intent.js';
import { placeTerm, withoutStationSuffix } from '../../src/shared/place-query.js';

const file = new URL('../../features/photo-ocr/backend/data/city-transit.json.gz', import.meta.url);
const stops = Object.entries(JSON.parse(gunzipSync(readFileSync(file))).stops);
const aliasByStation = {
  '홍대입구':['홍대','Hongdae','Hongik University','ホンデ','弘大','弘大入口'],
  '건대입구':['건대','Kondae'], '디지털미디어시티':['DMC'], '동대문역사문화공원':['DDP'],
  '성수':['聖水'], '서울역':['首爾','首爾站']
};
const languages = ['ko','en','ja','zh'];
const suffix = {ko:'역', en:' Station', ja:'駅', zh:'站'};
const busLabel = {ko:'버스 정류장',en:'Bus stop',ja:'バス停',zh:'公交站'};
const railLabel = {ko:'지하철역',en:'Rail station',ja:'鉄道駅',zh:'地铁站'};
const exit = {ko:n=>n+'번출구',en:n=>' Exit '+n,ja:n=>' '+n+'番出口',zh:n=>' '+n+'号出口'};
const stations = [];
const byName = new Map();
const termsOf = values => [...new Set(values.filter(Boolean).map(placeTerm).filter(Boolean))];

for (const [key,[ko,lat,lng,,aliases]] of stops) {
  if (key.startsWith('b')) continue;
  const line = key.split('/')[0], coordinates = [lng,lat];
  const terms = termsOf([ko,...aliases,...(aliasByStation[ko] || [])]);
  const group = byName.get(ko) || [];
  // Separate distant namesakes, while exposing connecting lines at the same station together.
  const existing = group.find(p => Math.hypot((lng-p.coordinates[0])*88000,(lat-p.coordinates[1])*111000)<500);
  if (existing) {
    existing.terms = [...new Set([...existing.terms,...terms])];
    existing.lines.push(line);
    continue;
  }
  const name = Object.fromEntries(languages.map((l,i) => {
    const base = i ? aliases[i-1] || ko : ko;
    return [l,withoutStationSuffix(base)+suffix[l]];
  }));
  const station = {id:'seoul:'+key,name,coordinates,source:'seoul',kind:'rail',terms,lines:[line]};
  stations.push(station);
  group.push(station); byName.set(ko,group);
}

const buses = [];
for (const [key,[ko,lat,lng,ars]] of stops) {
  if (!key.startsWith('b') || !ars || ko.includes('(가상)')) continue;
  // Only translate the exact station or numbered exit pattern. Keep other stop names as published.
  const match = /^(.+?역)(?:(\d+)번\s*출구)?$/u.exec(ko);
  const rail = byName.get(match?.[1])?.[0] || byName.get(match ? withoutStationSuffix(match[1]) : ko)?.[0];
  const name = Object.fromEntries(languages.map(l =>
    [l,l==='ko' || !rail ? ko : rail.name[l] + (match?.[2] ? exit[l](match[2]) : '')]));
  buses.push({id:'seoul:'+key,name,coordinates:[lng,lat],source:'seoul',kind:'bus',ars,
    terms:termsOf([...Object.values(name),ars,...(rail?.terms || [])])});
}

const transitPlaces = [...stations,...buses];
const poiFile = new URL('./seoul-places.json.gz', import.meta.url);
const poiRows = JSON.parse(gunzipSync(readFileSync(poiFile)));
const places = poiRows.map(([id, lng, lat, names, aliases, address]) => ({
  id: 'osm:' + id, coordinates: [lng, lat], source: 'osm', kind: 'place', address,
  name: Object.fromEntries(languages.map((language, i) => [language, names[i] || names[0]])),
  terms: termsOf([...names, ...aliases])
}));
const allPlaces = [...transitPlaces, ...places];

// A name alone can refer to several stops or to a neighbourhood.
const endpointIndex = new Map();
for (const place of allPlaces) {
  const key = place.name.ko;
  if (!endpointIndex.has(key)) endpointIndex.set(key, []);
  endpointIndex.get(key).push(place);
}
export function endpointNames(name, coordinates) {
  const candidates=Array.isArray(coordinates) ? endpointIndex.get(name) || [] : [];
  let nearest, distance=Infinity;
  for (const place of candidates) {
    const metres=Math.hypot((place.coordinates[0]-coordinates[0])*88000,(place.coordinates[1]-coordinates[1])*111000);
    if (metres<distance && metres<=(place.kind==='rail'?150:5)) { nearest=place; distance=metres; }
  }
  return nearest?.name || Object.fromEntries(languages.map(lang=>[lang,name]));
}


function rank(place, query) {
  let best = Infinity;
  for (const term of place.terms) {
    if (term === query) return 0;
    const index = term.indexOf(query);
    if (index >= 0) best = Math.min(best,(index===0 ? 1 : 2) + (term.length-query.length)/1000);
  }
  return best;
}

export function searchTransitPlaces(query, language) {
  return searchIndex(query, language, transitPlaces);
}

export function searchLocalPlaces(query, language) {
  return searchIndex(query, language, stationQuery(query) ? transitPlaces : allPlaces);
}

function searchIndex(query, language, candidates) {
  const term = placeTerm(query);
  if (!term) return [];
  const scored = [];
  for (const place of candidates) {
    const score = rank(place,term);
    if (Number.isFinite(score)) scored.push({place,score});
  }
  scored.sort((a,b)=>a.score-b.score || Number(b.place.kind==='rail')-Number(a.place.kind==='rail') ||
    a.place.name[language].localeCompare(b.place.name[language],language) || a.place.id.localeCompare(b.place.id));
  return scored.slice(0,20).map(({place:{terms,lines,ars,...place}}) => {
    if (place.kind === 'place') return place;
    const addressNames = Object.fromEntries(languages.map(lang=>[lang,lines
      ? [railLabel[lang],...lines.map(line=>railLineLabel(line,lang))].join(' · ')
      : busLabel[lang]+' · '+ars]));
    return {...place,address:addressNames[language],addressNames};
  });
}
