import { headingCone, rotateCone } from './map-heading.js';
import { googleAuthFailed, loadGoogleMaps } from './google.js';
import { pathsForStep, stepProgressPaths, progressStroke, guidanceMapPlace } from './journey-path.js';
import { hasGeometry, localized } from '../../shared/contracts.js';
import { t } from '../mobile/i18n.js';
import { icon } from '../mobile/html.js';
import {createMapCamera,syncLocationButton} from './map-camera.js';

const latLng = ([lng,lat]) => ({lat,lng});
export function mountGoogleJourney(el,state,config,view,selected,tiles) {
  if (view.googleFailed || googleAuthFailed()) return tiles();
  const holder=view.googleHolder ??= document.createElement('div');
  holder.className='google-map';
  el.append(holder);
  const locate=document.createElement('button');
  locate.className='map-location map-touch';locate.dataset.action=['tracking','locating','uncertain'].includes(state.gps.status)?'gps-stop':'gps-start';
  locate.setAttribute('aria-label',t(state.language,['tracking','locating','uncertain'].includes(state.gps.status)?'gpsStop':'gpsStart'));locate.innerHTML=icon('locate',23);el.append(locate);
  let active=true, overlays=[], walkLines=[], cleanup,updateFix=null,stopCamera,recenter;
  let updateBearing=null,bearingListener;
  let stopViewport;
  function fallback() {
    if(!active || cleanup) return;
    view.googleFailed=true;stopCamera?.();stopViewport?.();stopViewport=null;cleanup=tiles(state);
  }
  window.addEventListener('seoulution-maps-auth-error',fallback);
  (async()=>{
    await loadGoogleMaps(config.maps.key,state.language);
    const [maps,marker]=await Promise.all([google.maps.importLibrary('maps'),google.maps.importLibrary('marker')]);
    if(!active || cleanup) return;
    if(googleAuthFailed()) return fallback();
    const map=view.googleMap ??= new maps.Map(holder,{center:{lat:37.56,lng:126.995},zoom:14,mapId:config.maps.mapId,
      streetViewControl:false,mapTypeControl:false,fullscreenControl:false,gestureHandling:'greedy',isFractionalZoomEnabled:true,clickableIcons:false});
    const camera=createMapCamera(state,view,selected,(point,zoom)=>{
      map.moveCamera({center:latLng(point),zoom});
    });
    const updateCamera=()=>{
      camera.update(state.gps,el.clientWidth,el.clientHeight);
      syncLocationButton(locate,state.gps,view,state.language);
    };
    recenter=()=>{camera.resume();updateCamera();};
    const pause=()=>{camera.pause();syncLocationButton(locate,state.gps,view,state.language);};
    const drag=map.addListener('dragstart',pause);
    const gesture=event=>{
      if(event.type==='keydown' && !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','-','='].includes(event.key)) return;
      if(event.type==='touchstart' && event.touches.length<2) return;
      if(event.type==='click' && !event.target.closest?.('button')) return;
      pause();
    };
    const gestures=['wheel','dblclick','keydown','touchstart','click'];
    for(const type of gestures) holder.addEventListener(type,gesture,{passive:true,capture:true});
    const size=new ResizeObserver(updateCamera);size.observe(el);
    stopCamera=()=>{drag.remove();size.disconnect();for(const type of gestures) holder.removeEventListener(type,gesture,true);};
    const projectionOverlay=new google.maps.OverlayView();
    projectionOverlay.onAdd=projectionOverlay.draw=projectionOverlay.onRemove=()=>{};
    projectionOverlay.setMap(map);
    const saveViewport=()=>{
      const bounds=map.getBounds(), center=map.getCenter();
      if(!bounds || !center || !el.clientWidth || !el.clientHeight) return;
      const viewport={bounds:bounds.toJSON(),center:[center.lng(),center.lat()]};
      if(map.getHeading() || map.getTilt()) {
        const region=projectionOverlay.getProjection()?.getVisibleRegion();
        if(region) viewport.corners=[region.farLeft,region.farRight,region.nearRight,region.nearLeft].map(p=>[p.lng(),p.lat()]);
      }
      view.facilityViewport=viewport;
    };
    const boundsListener=map.addListener('bounds_changed',saveViewport);
    const idleListener=map.addListener('idle',saveViewport);
    saveViewport();
    stopViewport=()=>{saveViewport();boundsListener.remove();idleListener.remove();projectionOverlay.setMap(null);};
    function pin(point,title,color,caption,cls) {
      const dot=document.createElement('span');dot.className='navigation-pin';dot.style.backgroundColor=color;
      if(caption) {
        dot.classList.add(cls);
        const label=document.createElement('span');label.className='navigation-pin-label';label.textContent=caption;dot.append(label);
      }
      overlays.push(new marker.AdvancedMarkerElement({map,position:latLng(point),title,content:dot,...(caption?{zIndex:cls==='journey-map-position'?12:11}:{})}));
    }
    const route=state.route;
    const walkIndex=['walk','transfer'].includes(route?.steps[state.stepIndex]?.kind) && !state.routePreview && !state.journeyComplete?state.stepIndex:-1;
    function drawLeg(index,layer) {
      const s=route.steps[index];
      for(const {path:part,passed} of stepProgressPaths(state,index)) {
        const path=part.map(latLng);
        const walk=s.kind!=='ride', solid=hasGeometry(s);
        const draw=(color,width,zIndex)=>layer.push(new maps.Polyline({map,path,clickable:false,strokeColor:color,strokeWeight:width,zIndex,
          strokeOpacity:solid?1:0,icons:solid?undefined:[{icon:{path:'M 0,-3 0,3',strokeColor:color,strokeWeight:width,strokeOpacity:1},repeat:'13px'}]}));
        if(walk && !passed) draw('#FFFFFF',9,3);
        draw(progressStroke(s,passed),passed?4:walk?6:5,passed?1:walk?4:2);
      }
    }
    if(route) {
      for(const alternative of (state.previewRoutes || []).slice(1)) {
        for(const step of alternative.steps) for(const path of pathsForStep(step))
          overlays.push(new maps.Polyline({map,path:path.map(latLng),strokeColor:'#818995',strokeWeight:4,strokeOpacity:.7,zIndex:0,clickable:false}));
      }
      route.steps.forEach((step,index)=>{
        if(index!==walkIndex) drawLeg(index,overlays);
      });
      const start=route.origin || route.steps[0].from.coordinates,end=route.steps.at(-1).to.coordinates;
      pin(start,t(state.language,'mapStart'),'#167f63');pin(end,t(state.language,'mapEnd'),'#b94347');
      const step=route.steps[state.stepIndex], current=guidanceMapPlace(state);
      const onFoot=['walk','transfer'].includes(step.kind) && !state.journeyComplete;
      const labeledPin=(place,key,color,cls)=>pin(place.coordinates,t(state.language,key)+' · '+localized(place.name,state.language),color,t(state.language,key),cls);
      if(onFoot && !state.routePreview) labeledPin(step.to,'walkEnd','#176852','walk-map-target');
      if(current) labeledPin(current,onFoot?'walkFrom':'progressPin','#11151C','journey-map-position');
    } else if(selected) {
      pin(selected.coordinates,selected.name.ko,'#b94347');
    }
    let positionMarker=null,accuracyCircle=null,cone=null;
    updateBearing=()=>rotateCone(cone,view.heading,map.getHeading());
    bearingListener=map.addListener('heading_changed',updateBearing);
    updateFix=gps=>{
      updateCamera();
      if(walkIndex>=0) { walkLines.forEach(line=>line.setMap(null));walkLines=[];drawLeg(walkIndex,walkLines); }
      const fix=gps.position,visible=fix && ['tracking','uncertain'].includes(gps.status);
      if(!visible){if(positionMarker)positionMarker.map=null;accuracyCircle?.setMap(null);return;}
      const center=latLng(fix.coordinates);
      if(!positionMarker){
        const dot=document.createElement('span');
        dot.innerHTML=`<svg width="46" height="46" viewBox="-23 -23 46 46" aria-hidden="true">${headingCone}<circle r="6" fill="#287be0" stroke="white" stroke-width="2"/></svg>`;
        cone=dot.querySelector('[data-bearing]');
        positionMarker=new marker.AdvancedMarkerElement({map,position:center,title:t(state.language,'mapCurrent'),content:dot,anchorLeft:'-50%',anchorTop:'-50%',zIndex:20});
        overlays.push(positionMarker);
      }
      updateBearing();
      positionMarker.map=map;positionMarker.position=center;
      if(!accuracyCircle){accuracyCircle=new maps.Circle({map,fillColor:'#287be0',fillOpacity:.1,strokeWeight:1,clickable:false});overlays.push(accuracyCircle);}
      accuracyCircle.setMap(map);accuracyCircle.setCenter(center);accuracyCircle.setRadius(fix.accuracy);
    };
    updateFix(state.gps);
  })().catch(fallback);
  const dispose=()=>{
    active=false;
    window.removeEventListener('seoulution-maps-auth-error',fallback);
    bearingListener?.remove();
    stopCamera?.();
    stopViewport?.();
    cleanup?.();
    for(const overlay of [...overlays,...walkLines]) {
      if(overlay.setMap) overlay.setMap(null);
      else overlay.map=null;
    }
  };
  dispose.updateGPS=gps=>{state={...state,gps};if(cleanup)cleanup.updateGPS?.(gps);else updateFix?.(gps);};
  dispose.recenter=()=>{if(cleanup)cleanup.recenter?.();else recenter?.();};
  dispose.updateHeading=()=>cleanup?cleanup.updateHeading?.():updateBearing?.();
  return dispose;
}
