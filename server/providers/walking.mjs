import {setTimeout as sleep} from 'node:timers/promises';
import {hasGeometry, validPoint} from '../../src/shared/contracts.js';
import {metersBetween} from '../../src/shared/route-tracking.js';
import {TEXT} from './odsay.mjs';

const snapMeters = 60;
const cache = new Map();
const pending = new Map();
let startQueue = Promise.resolve();
let nextStart = 0;

function near(point, anchor) {
  const coordinate = ([lng, lat]) => ({lng, lat});
  return metersBetween(coordinate(point), coordinate(anchor)) <= snapMeters;
}

function walkingShape(data, from, to) {
  const route = data?.routes?.[0];
  if (data?.code !== 'Ok' || route?.geometry?.type !== 'LineString') return null;
  const points = route.geometry.coordinates;
  if (!Array.isArray(points) || points.length < 2 || points.length > 10000 || !points.every(validPoint)) return null;
  if (!near(points[0], from) || !near(points.at(-1), to) ||
      !points.some(([x,y]) => x !== points[0][0] || y !== points[0][1])) return null;
  if (!Number.isFinite(route.distance) || route.distance <= 0 ||
      !Number.isFinite(route.duration) || route.duration <= 0 || route.duration > 86400) return null;
  return {geometry:points, geometryParts:[points], geometryStatus:'VERIFIED', geometrySource:'OSM_FOOT',
    distanceMeters:Math.round(route.distance), durationMinutes:Math.ceil(route.duration / 60)};
}

async function requestFootData(url) {
  // The public routing services each accept one request per second. Share the budget.
  const slot = startQueue.then(async () => {
    const wait = nextStart - Date.now();
    if (wait > 6000) return false;
    if (wait > 0) await sleep(wait);
    if (Date.now() < nextStart) return false;
    nextStart = Date.now() + 1050;
    return true;
  });
  startQueue = slot.then(() => {});
  if (!await slot) return null;
  const response = await fetch(url, {headers:{'User-Agent':'Seoulution/0.1 (+https://github.com/Nowwwy/Seoulution)'},
    signal:AbortSignal.timeout(5000), redirect:'error'});
  if (response.status === 429) {
    nextStart = Math.max(nextStart, Date.now() + 60000);
    return null;
  }
  return response.ok ? response.json() : null;
}

export async function lookupWalkingShape(from, to, request = requestFootData) {
  const shortest = new URL('https://valhalla1.openstreetmap.de/route');
  shortest.searchParams.set('json', JSON.stringify({
    locations:[from,to].map(([lon,lat]) => ({lon,lat,radius:snapMeters})),
    costing:'pedestrian', costing_options:{pedestrian:{shortest:true}},
    format:'osrm', shape_format:'geojson', units:'kilometers'
  }));
  const original = new URL('https://routing.openstreetmap.de/routed-foot/route/v1/foot/' + [from,to].join(';'));
  original.search = new URLSearchParams({overview:'full', geometries:'geojson', radiuses:[snapMeters,snapMeters].join(';')});
  for (const url of [shortest,original]) {
    try {
      const shape = walkingShape(await request(url),from,to);
      if (shape) return shape;
    } catch { /* Try the other foot router when a connection or response fails. */ }
  }
  return null;
}

function cachedFootRoute(from, to) {
  const key = [from,to].join(';');
  const saved = cache.get(key);
  if (saved?.expires > Date.now()) return saved.shape;
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 6 || nextStart - Date.now() > 6000) return null;

  const promise = lookupWalkingShape(from,to).then(shape => {
      if (cache.size >= 160) cache.delete(cache.keys().next().value);
      cache.set(key, {shape, expires:Date.now() + (shape ? 600000 : 15000)});
      return shape;
    }).finally(() => pending.delete(key));
  pending.set(key,promise);
  return promise;
}

const isRail = step => step?.kind === 'ride' && step.transport !== 'bus' && step.mode !== 'BUS';

export async function enrichWalkingPaths(route, lookup) {
  const lookups = new Map();
  async function fill(step, index, steps, summary) {
    if (!['walk','transfer'].includes(step.kind) || hasGeometry(step) || step.distanceMeters === 0) return;
    if (isRail(steps[index-1]) && isRail(steps[index+1])) return;
    const from = step.from.coordinates, to = step.to.coordinates;
    if (!validPoint(from) || !validPoint(to) || from.every((value,i) => value === to[i])) return;
    const key = [from,to].join(';');
    if (!lookups.has(key)) {
      lookups.set(key, lookup ? Promise.resolve().then(() => lookup(from,to))
        .then(data => walkingShape(data,from,to)).catch(() => null) : cachedFootRoute(from,to));
    }
    const shape = await lookups.get(key);
    if (!shape) return;
    if (Number.isFinite(summary?.totalMinutes) && Number.isFinite(step.durationMinutes)) {
      summary.totalMinutes += shape.durationMinutes - step.durationMinutes;
    }
    Object.assign(step,shape);
    if (step.kind === 'walk') {
      step.title = TEXT.walkTitle(step.distanceMeters);
      step.instruction = TEXT.walkInstruction(step.to.name,step.durationMinutes);
    }
  }
  await Promise.all([route,...(route.alternatives || [])].flatMap(candidate =>
    candidate.steps.map((step,index) => fill(step,index,candidate.steps,candidate.summary))));
  return route;
}

export async function facilityWalkingRoute({origin, destination, originCoordinates, destinationCoordinates, originSource}, lookup=cachedFootRoute) {
  if (![origin, destination].every(name=>typeof name==='string' && name.trim() && name.length<=200) ||
      ![originCoordinates,destinationCoordinates].every(validPoint)) throw new Error('INVALID_INPUT');
  // Longer journeys belong in the regular multimodal planner.
  const point=([lng,lat])=>({lng,lat});
  if (metersBetween(point(originCoordinates),point(destinationCoordinates))>3000) return null;
  const shape=await lookup(originCoordinates,destinationCoordinates);
  if (!shape) return null;
  const names=name=>Object.fromEntries(['ko','en','ja','zh'].map(lang=>[lang,name]));
  const from={id:'origin',coordinates:originCoordinates,name:originSource==='gps'?TEXT.currentLocation:names(origin)};
  const to={id:'destination',coordinates:destinationCoordinates,name:names(destination)};
  const walk={id:'walk',kind:'walk',from,to,title:TEXT.walkTitle(shape.distanceMeters),
    instruction:TEXT.walkInstruction(destination,shape.durationMinutes),...shape};
  const arrive={id:'arrive',kind:'arrive',from:to,to,title:TEXT.arriveTitle(destination),instruction:TEXT.arriveInstruction,
    durationMinutes:0,geometry:null,geometryStatus:'UNAVAILABLE'};
  return {id:'foot-'+originCoordinates.join(',')+'-'+destinationCoordinates.join(','),source:'service',provider:'OpenStreetMap',
    origin:originCoordinates,summary:{totalMinutes:shape.durationMinutes,transfers:0,fare:0},steps:[walk,arrive]};
}
