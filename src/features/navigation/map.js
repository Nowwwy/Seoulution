import { headingCone, rotateCone } from './map-heading.js';
import { pathsForStep, stepProgressPaths, progressStroke, guidanceMapPlace } from './journey-path.js';
import { mountGoogleJourney } from './google-journey.js';
import { hasGeometry, validPoint, localized } from '../../shared/contracts.js';
import { escapeHTML as e, icon } from '../mobile/html.js';
import { t } from '../mobile/i18n.js';

export function project(point, zoom) {
  const scale = 256 * 2 ** zoom, sin = Math.sin(Math.max(-85.05,Math.min(85.05,point[1])) * Math.PI / 180);
  return [(point[0]+180)/360*scale, (.5-Math.log((1+sin)/(1-sin))/(4*Math.PI))*scale];
}
export function unproject(point, zoom) {
  const scale = 256 * 2 ** zoom;
  return [point[0]/scale*360-180, Math.atan(Math.sinh(Math.PI*(1-2*point[1]/scale)))*180/Math.PI];
}
/** OSM Carto tiles are shown unfiltered. View survives screen/state renders. */
export function mountMap(el,state,config,view={},selectedPlace=null) {
  const mode=typeof config==='string'?config:config?.mode;
  const tiles=()=>mountTiles(el,state,mode,view,selectedPlace);
  return el && config?.maps && mode==='service' ? mountGoogleJourney(el,state,config,view,selectedPlace,tiles) : tiles();
}
function mountTiles(el, state, mode, view, selectedPlace) {
  if (!el) return () => {};
  const language = state.language, points = state.route?.steps.flatMap(s=>[s.from.coordinates,...pathsForStep(s).flat(),s.to.coordinates]) || [];
  const activeStep = state.route?.steps[state.stepIndex], progressPlace=guidanceMapPlace(state);
  const onFoot = activeStep && ['walk','transfer'].includes(activeStep.kind);
  const paths = state.route?.steps.map((_,i)=>stepProgressPaths(state,i)) || [];
  let width = el.clientWidth || 390, height = el.clientHeight || 480, frame;
  let zoom = view.zoom || 14, center = project(view.center || [126.995,37.563],zoom);
  const pointers = new Map(); let gesture = null;
  el.innerHTML = `<svg class="tile-map" role="img" aria-label="${e(t(language,'map'))}"><g class="map-tiles"></g><g class="map-overlays"></g></svg><button class="map-location map-touch" data-action="${['tracking','locating','uncertain'].includes(state.gps.status)?'gps-stop':'gps-start'}" aria-label="${e(t(language,['tracking','locating','uncertain'].includes(state.gps.status)?'gpsStop':'gpsStart'))}">${icon('locate',23)}</button><div class="map-zoom"><button class="map-touch" data-map="in" aria-label="${e(t(language,'zoomIn'))}">${icon('plus',23)}</button><button class="map-touch" data-map="out" aria-label="${e(t(language,'zoomOut'))}">${icon('minus',23)}</button>${points.length ? `<button class="map-touch map-fit" data-map="fit" aria-label="${e(t(language,'recenter'))}">${icon('route',21)}</button>` : ''}</div><a class="map-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a><span class="tile-error" role="status" hidden>${e(t(language,'mapUnavailable'))}</span>`;
  const svg = el.querySelector('svg'), tiles = el.querySelector('.map-tiles'), overlays = el.querySelector('.map-overlays');
  const tileNodes = new Map();
  const save = () => { view.center = unproject(center,zoom); view.zoom = zoom; };
  const fit = () => {
    if (!points.length) return;
    for (zoom = 16; zoom > 10; zoom--) {
      const all = points.map(p=>project(p,zoom));
      if (Math.max(...all.map(p=>p[0]))-Math.min(...all.map(p=>p[0])) < width-90 && Math.max(...all.map(p=>p[1]))-Math.min(...all.map(p=>p[1])) < height-150) break;
    }
    const all = points.map(p=>project(p,zoom));
    center = [(Math.min(...all.map(p=>p[0]))+Math.max(...all.map(p=>p[0])))/2,(Math.min(...all.map(p=>p[1]))+Math.max(...all.map(p=>p[1])))/2];
  };
  const draw = () => {
    const left = center[0]-width/2, top = center[1]-height/2, visible = new Set();
    const [west,north]=unproject([left,top],zoom), [east,south]=unproject([left+width,top+height],zoom);
    const wrap=lng=>((lng+180)%360+360)%360-180;
    const [centerLng,centerLat]=unproject(center,zoom);
    view.facilityViewport={center:[wrap(centerLng),centerLat],bounds:{west:east-west>=360?-180:wrap(west),
      east:east-west>=360?180:wrap(east),south,north}};
    svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
    for (let x=Math.floor(left/256); x<=Math.floor((left+width)/256); x++) for (let y=Math.floor(top/256); y<=Math.floor((top+height)/256); y++) {
      if (y<0 || y>=2**zoom) continue;
      const key = `${zoom}/${x}/${y}`; visible.add(key);
      let tile = tileNodes.get(key);
      if (!tile) {
        tile = document.createElementNS('http://www.w3.org/2000/svg','image');
        tile.setAttribute('href',`https://tile.openstreetmap.org/${zoom}/${((x%2**zoom)+2**zoom)%2**zoom}/${y}.png`);
        tile.setAttribute('width','256'); tile.setAttribute('height','256');
        tile.addEventListener('error',()=> { el.querySelector('.tile-error').hidden=false; });
        tile.addEventListener('load',()=> { el.querySelector('.tile-error').hidden=true; });
        tiles.append(tile); tileNodes.set(key,tile);
      }
      tile.setAttribute('x',x*256-left); tile.setAttribute('y',y*256-top);
    }
    for (const [key,node] of tileNodes) if (!visible.has(key)) { node.remove(); tileNodes.delete(key); }
    const screen = p => { const v=project(p,zoom); return [v[0]-left,v[1]-top]; };
    const marker = (p, cls) => { const [x,y]=screen(p); return `<circle class="${cls}" cx="${x}" cy="${y}" r="8"/>`; };
    const labeledPin=(place,label,cls,above)=>{
      const [x,y]=screen(place.coordinates), caption=t(language,label);
      return `<g class="${cls}" role="img" aria-label="${e(caption+' · '+localized(place.name,language))}" transform="translate(${x} ${y})"><circle r="7"/><text text-anchor="middle" y="${above?-13:22}">${e(caption)}</text></g>`;
    };
    overlays.innerHTML = (state.route?.steps || []).flatMap((s,i)=>paths[i].map(({path,passed})=>{
      const walk=s.kind!=='ride', dash=(mode==='demo' || !hasGeometry(s))?'stroke-dasharray="7 6"':'';
      const coords=path.map(p=>screen(p).join(',')).join(' ');
      const line=(color,width)=>`<polyline points="${coords}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round" ${dash}/>`;
      return (walk && !passed?line('#fff',9):'')+line(progressStroke(s,passed),passed?4:walk?6:5);
    })).join('') +
      (points.length ? marker(points[0],'route-start-marker')+marker(points.at(-1),'route-end-marker') : '') +
      (!state.route && validPoint(selectedPlace?.coordinates) ? marker(selectedPlace.coordinates,'destination-marker') : '') +
      (onFoot && !state.routePreview && !state.journeyComplete ? labeledPin(activeStep.to,'walkEnd','walk-map-target',false) : '') +
      (progressPlace ? labeledPin(progressPlace,onFoot && !state.journeyComplete?'walkFrom':'progressPin','journey-map-position',true) : '') +
      (state.gps.status==='tracking' && validPoint(state.gps.position?.coordinates) ? `<g transform="translate(${screen(state.gps.position.coordinates).join(' ')})">${headingCone}<circle class="gps-marker" r="8"/></g>` : '');
    rotateCone(overlays.querySelector('[data-bearing]'),view.heading);
    save();
  };
  const changeZoom = delta => {
    const next=Math.max(10,Math.min(18,zoom+delta)); center=center.map(v=>v*2**(next-zoom)); zoom=next; view.followLocation=false; draw();
  };
  const click = event => {
    const action=event.target.closest('[data-map]')?.dataset.map;
    if (action==='in') changeZoom(1);
    if (action==='out') changeZoom(-1);
    if (action==='fit') { fit(); draw(); }
  };
  const down = event => {
    if (event.target.closest('button,a')) return;
    pointers.set(event.pointerId,[event.clientX,event.clientY]); el.setPointerCapture(event.pointerId); view.followLocation=false;
    const values=[...pointers.values()];
    gesture=values.length===2 ? { distance:Math.hypot(values[0][0]-values[1][0],values[0][1]-values[1][1]), zoom } : { x:event.clientX,y:event.clientY,center:[...center] };
  };
  const move = event => {
    if (!pointers.has(event.pointerId) || !gesture) return;
    pointers.set(event.pointerId,[event.clientX,event.clientY]);
    if (pointers.size===2 && gesture.distance) {
      const [a,b]=[...pointers.values()], ratio=Math.hypot(a[0]-b[0],a[1]-b[1])/gesture.distance;
      const next=Math.max(10,Math.min(18,gesture.zoom+Math.round(Math.log2(ratio))));
      if (next!==zoom) changeZoom(next-zoom);
    } else if (pointers.size===1 && gesture.center) {
      center=[gesture.center[0]-event.clientX+gesture.x,gesture.center[1]-event.clientY+gesture.y]; draw();
    }
  };
  const up = event => { pointers.delete(event.pointerId); gesture=null; if (pointers.size===1) { const [x,y]=[...pointers.values()][0]; gesture={x,y,center:[...center]}; } };
  const wheel = event => { event.preventDefault(); if (Math.abs(event.deltaY)>10) changeZoom(event.deltaY<0?1:-1); };
  const resize = new ResizeObserver(()=> { cancelAnimationFrame(frame); frame=requestAnimationFrame(()=> { width=el.clientWidth; height=el.clientHeight; if (width && height) draw(); }); });
  if (state.route?.id && view.routeId!==state.route.id) { fit(); view.routeId=state.route.id; }
  if (!state.route && selectedPlace && view.placeId!==selectedPlace.id) { zoom=16; center=project(selectedPlace.coordinates,zoom); view.placeId=selectedPlace.id; }
  if (view.followLocation && state.gps.status==='tracking' && validPoint(state.gps.position?.coordinates)) center=project(state.gps.position.coordinates,zoom);
  draw(); resize.observe(el);
  el.addEventListener('click',click); el.addEventListener('pointerdown',down); el.addEventListener('pointermove',move); el.addEventListener('pointerup',up); el.addEventListener('pointercancel',up); el.addEventListener('wheel',wheel,{passive:false});
  const cleanup=()=> { save(); resize.disconnect(); cancelAnimationFrame(frame); el.removeEventListener('click',click); el.removeEventListener('pointerdown',down); el.removeEventListener('pointermove',move); el.removeEventListener('pointerup',up); el.removeEventListener('pointercancel',up); el.removeEventListener('wheel',wheel); };
  cleanup.updateGPS=gps=>{state={...state,gps};if(onFoot)paths[state.stepIndex]=stepProgressPaths(state,state.stepIndex);if(view.followLocation && validPoint(gps.position?.coordinates))center=project(gps.position.coordinates,zoom);draw();};
  cleanup.updateHeading=()=>rotateCone(overlays.querySelector('[data-bearing]'),view.heading);
  return cleanup;
}
