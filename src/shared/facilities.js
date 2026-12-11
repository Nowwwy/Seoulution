import { pathsForStep } from '../features/navigation/journey-path.js';
import { validPoint } from './contracts.js';
import { guidanceLocations } from './guidance.js';
export const facilityCategories = ['tourist','police','hospital'];
export function facilityContext(state) {
  const current=guidanceLocations(state).current;
  if(!state.route || !validPoint(current?.coordinates)) return null;
  const remaining=state.route.steps.slice(state.stepIndex);
  const first=pathsForStep(remaining[0]).flat();
  const distance=p=>Math.hypot(p[0]-current.coordinates[0],p[1]-current.coordinates[1]);
  let nearest=0;
  first.forEach((p,i)=>{if(distance(p)<distance(first[nearest])) nearest=i;});
  let geometry=[current.coordinates,...first.slice(nearest),...remaining.slice(1).flatMap(s=>pathsForStep(s).flat())];
  if(geometry.length===1) geometry.push(current.coordinates);
  if(geometry.length>500) geometry=geometry.filter((_,i)=>i===geometry.length-1 || i%Math.ceil(geometry.length/499)===0);
  return {anchor:current.coordinates,geometry,current,destination:state.route.steps.at(-1).to,key:JSON.stringify([state.route.id,state.stepIndex,state.stopIndex,current.id,current.coordinates])};
}
export function validateFacilityQuery(input) {
  if(!input || !facilityCategories.includes(input.category) || !['ko','en','ja','zh'].includes(input.language) || !validPoint(input.anchor) || !Array.isArray(input.geometry) || input.geometry.length<2 || input.geometry.length>500 || !input.geometry.every(validPoint)) throw new Error('INVALID_INPUT');
  return {category:input.category,language:input.language,anchor:input.anchor,geometry:input.geometry};
}
export function validateFacilities(data) {
  if(!data || !['demo','kakao'].includes(data.source) || !Array.isArray(data.facilities) || data.facilities.length>30 || data.facilities.some(p=>typeof p.id!=='string' || typeof p.name!=='string' || !p.name || p.name.length>200 || typeof p.address!=='string' || !p.address || p.address.length>500 || !validPoint(p.coordinates))) throw new Error('INVALID_UPSTREAM_DATA');
  return data;
}
export function walkingURL(anchor,facility) {
  if(!validPoint(anchor) || !validPoint(facility?.coordinates)) return null;
  const reverse=p=>`${p[1]},${p[0]}`;
  return 'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',origin:reverse(anchor),destination:reverse(facility.coordinates),travelmode:'walking'});
}
export function facilityRouteInput(state,facility) {
  if(!state.route || !validPoint(facility?.coordinates)) throw new Error('INVALID_INPUT');
  const end=state.route.steps.at(-1).to;
  return {origin:facility.name,originCoordinates:facility.coordinates,language:state.language,...(state.destinationRequest || {destination:end.name.ko,destinationCoordinates:end.coordinates})};
}
/** Request generations prevent a slower previous category from replacing the active results. */
export function createFacilitySearch(search,onChange=()=>{}) {
  let generation=0;
  const state={category:'tourist',status:'idle',items:[],context:null,source:null,error:null};
  return {state,async load(context,category=state.category,language='ko') {
    const id=++generation;
    Object.assign(state,{category,context,status:context?'loading':'no-context',items:[],error:null,source:null}); onChange();
    if(!context) return;
    try {
      const data=validateFacilities(await search({category,anchor:context.anchor,geometry:context.geometry,language}));
      if(id!==generation) return;
      Object.assign(state,{status:'done',items:data.facilities,source:data.source});
    } catch(error) {
      if(id!==generation) return;
      Object.assign(state,{status:'error',error:error.code || error.message});
    }
    onChange();
  }};
}
