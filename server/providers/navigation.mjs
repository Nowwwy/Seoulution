import {shortAddress} from './places.mjs';
import {stationQuery,readableAddress} from '../../src/shared/search-intent.js';
import {endpointNames} from './transit-places.mjs';
import { railStationNames, addRailStations } from './rail-stations.mjs';
// Translate the same ODsay plan used by the HY map into the mobile journey contract.
import { legStyle } from '../../frontend/src/transitColors.ts';
import { validPoint, validateRoute } from '../../src/shared/contracts.js';
import { TEXT, walkingGate } from './odsay.mjs';

const names = text => Object.fromEntries(['ko','en','ja','zh'].map(lang => [lang,text]));
const xy = coordinate => coordinate && [coordinate.lng,coordinate.lat];
const place = (id, name, coordinates, line) => ({id, name:line ? railStationNames(name,line) : names(name), coordinates});
const source = value => ({google:'GOOGLE', gps:'GPS', odsay:'ODSAY', osm:'OSM',seoul:'SEOUL',kakao:'KAKAO'}[value] ?? 'MANUAL');

async function navigationAPI(path, body) {
  const url = new URL(path, process.env.NAVIGATION_URL);
  let res;
  try {
    res = await fetch(url, {method:body?'POST':'GET', headers:body?{'Content-Type':'application/json'}:undefined,
      body:body?JSON.stringify(body):undefined, redirect:'error', signal:AbortSignal.timeout(65000)});
  } catch { throw new Error('UPSTREAM_UNAVAILABLE'); }
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.code || 'UPSTREAM_UNAVAILABLE');
  return data;
}

export async function stationPlaces(query, language) {
  const lookup = async (path, params) => {
    const {places} = await navigationAPI(path + '?' + new URLSearchParams(params));
    return places.map(p => ({...place(p.source.toLowerCase()+':'+p.placeId,p.name,xy(p.coordinate)),
      address:readableAddress(p.detail), kind:p.kind || (p.station?'rail':'place'), station:path.includes('routes/stations') || Boolean(p.station), source:p.source.toLowerCase()}));
  };
  if (query.trim().length < 2) return [];
  if(!stationQuery(query))return (await lookup('api/places/search',{q:query})).filter(item=>!item.station && !stationQuery(item.name.ko));
  const stations = await lookup('api/routes/stations',{q:query,lang:language==='zh'?'zh-CN':language});
  return stations.length ? Promise.all(stations.slice(0,5).map(async item=>({...item,address:await shortAddress(item.coordinates)}))) : lookup('api/places/search',{q:query});
}

export function mobileRoute(plan, input) {
  const start = {id:'origin',coordinates:xy(plan.origin),name:input.originSource==='gps' ? TEXT.currentLocation : endpointNames(input.origin,input.originCoordinates || xy(plan.origin))};
  const destination = {id:'destination',coordinates:xy(plan.destination.coordinate),name:endpointNames(input.destination,input.destinationCoordinates || xy(plan.destination.coordinate))};
  const legStyles=plan.legs.map(legStyle);
  const boardings=plan.legs.map((leg,i)=>leg.mode==='WALK'?null:
    place(leg.legId+':from',leg.startName || leg.stations?.[0]?.name,xy(leg.start ?? leg.stations?.[0]?.coordinate),leg.mode==='SUBWAY'?legStyles[i].label:null));
  const steps = [];
  for (const [i,leg] of plan.legs.entries()) {
    const ride = leg.mode !== 'WALK';
    const {color,label}=legStyles[i];
    const transfer = !ride && i > 0 && i < plan.legs.length-1;
    if (!ride && !leg.distanceMeters && !leg.sectionMinutes && !transfer) continue;
    const from = ride ? boardings[i] : walkingGate(steps.at(-1)?.to || start, leg.startGateNo, xy(leg.start));
    const to = ride ? place(leg.legId+':to',leg.endName || leg.stations?.at(-1)?.name,xy(leg.end ?? leg.stations?.at(-1)?.coordinate),leg.mode==='SUBWAY'?label:null) :
      walkingGate(boardings[i+1] || destination, leg.endGateNo, xy(leg.end));
    const parts = leg.geometry?.type==='LineString' ? [leg.geometry.coordinates] : leg.geometry?.coordinates || [];
    const step = {id:leg.legId, kind:ride?'ride':transfer?'transfer':'walk', from,to,color,
      durationMinutes:leg.sectionMinutes ?? undefined, distanceMeters:leg.distanceMeters,
      geometry:parts[0] ?? null, geometryParts:parts, geometryStatus:leg.geometryStatus};
    if (ride) {
      const rail = leg.mode==='SUBWAY';
      const list = leg.stations ?? [];
      const stops = list.map((s,j)=>place(leg.legId+':'+j,s.name,xy(s.coordinate),rail?label:null));
      // Endpoint coordinates also cover stop lists where the provider omits the terminal points.
      if (stops[0]?.name.ko===from.name.ko) stops[0]=from; else stops.unshift(from);
      if (stops.at(-1)?.name.ko===to.name.ko) stops[stops.length-1]=to; else stops.push(to);
      // Keep the ordered names for OCR even if an intermediate stop lacks map coordinates.
      step.orderedStopNames=list.length>=2 ? stops.map(s=>s.name.ko) : [];
      if (list.length>=2 && stops.every(s=>validPoint(s.coordinates))) step.stops=stops;
      const nextName=list[0]?.name===from.name.ko?list[1]?.name:list[0]?.name;
      const next=rail ? railStationNames(nextName,label) : names(nextName);
      Object.assign(step,{transport:rail?'subway':'bus',line:rail && /^(?:수도권\s*)?[1-9]호선$/.test(label || '') ? label.match(/[1-9]/)[0] : label || leg.lineName,expectedNext:nextName?[next]:[],oppositeNext:[],
        title:rail?TEXT.subwayTitle(label || '지하철',leg.directionLabel):TEXT.busTitle(label || '버스'),
        instruction:nextName?TEXT.rideInstruction(rail,next,to.name,leg.stationCount):TEXT.arriveTitle(to.name)});
      if (rail && step.stops) addRailStations(step);
      if (!rail && /^\d{5}$/.test(leg.boardingStopCode || '')) step.stopVerification={verified:true,sourceUrl:'https://lab.odsay.com/',boardingStopId:leg.boardingStopCode,oppositeStopIds:[]};
    } else {
      step.title=transfer?TEXT.transferTitle:TEXT.walkTitle(Math.round(leg.distanceMeters || 0));
      step.instruction=transfer?TEXT.transferInstruction(to.name):TEXT.walkInstruction(to.name,leg.sectionMinutes);
    }
    steps.push(step);
  }
  steps.push({id:'arrive',kind:'arrive',from:destination,to:destination,title:TEXT.arriveTitle(destination.name),
    instruction:TEXT.arriveInstruction, durationMinutes:0,geometry:null,geometryStatus:'UNAVAILABLE'});
  return validateRoute({id:plan.routeId,source:'service',provider:'ODsay',origin:start.coordinates,summary:{totalMinutes:plan.totalMinutes,
    transfers:plan.transfers,fare:plan.totalFare},steps});
}

export async function findNavigation(input) {
  if (!validPoint(input.originCoordinates) || !validPoint(input.destinationCoordinates)) throw new Error('PLACE_NOT_SELECTED');
  const endpoint = (point, kind) => ({coordinate:{lng:point[0],lat:point[1]},source:source(kind)});
  const body = {origin:endpoint(input.originCoordinates,input.originSource),destination:{
    ...endpoint(input.destinationCoordinates,input.destinationSource),name:input.destination}};
  if (input.previousRouteId) Object.assign(body,{previousRouteId:input.previousRouteId,eventId:input.eventId});
  const data = await navigationAPI('api/routes/'+(body.previousRouteId?'reroute':'search'),body);
  const routes=[];
  for(const plan of data.routes || []){
    try { routes.push(mobileRoute(plan,input)); }
    catch(error){ if(error.message!=='INVALID_ROUTE')throw error; }
  }
  if (!routes.length) throw new Error('NO_ROUTE');
  return {...routes[0], alternatives:routes.slice(1)};
}
