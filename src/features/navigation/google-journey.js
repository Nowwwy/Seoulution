import { googleAuthFailed, loadGoogleMaps } from './google.js';
import { pathsForStep } from './journey-path.js';
import { hasGeometry } from '../../shared/contracts.js';
import { t } from '../mobile/i18n.js';
import { icon } from '../mobile/html.js';

const latLng = ([lng,lat]) => ({lat,lng});
export function mountGoogleJourney(el,state,config,view,selected,tiles) {
  if (view.googleFailed || googleAuthFailed()) return tiles();
  const holder=view.googleHolder ??= document.createElement('div');
  holder.className='google-map';
  el.append(holder);
  const locate=document.createElement('button');
  locate.className='map-location map-touch';locate.dataset.action=['tracking','locating','uncertain'].includes(state.gps.status)?'gps-stop':'gps-start';
  locate.setAttribute('aria-label',t(state.language,['tracking','locating','uncertain'].includes(state.gps.status)?'gpsStop':'gpsStart'));locate.innerHTML=icon('locate',23);el.append(locate);
  let active=true, overlays=[], cleanup,updateFix=null;
  function fallback() {
    if(!active || cleanup) return;
    view.googleFailed=true;cleanup=tiles();
  }
  window.addEventListener('seoulution-maps-auth-error',fallback);
  (async()=>{
    await loadGoogleMaps(config.maps.key,state.language);
    const [maps,marker]=await Promise.all([google.maps.importLibrary('maps'),google.maps.importLibrary('marker')]);
    if(!active || cleanup) return;
    if(googleAuthFailed()) return fallback();
    const map=view.googleMap ??= new maps.Map(holder,{center:{lat:37.56,lng:126.995},zoom:14,mapId:config.maps.mapId,
      streetViewControl:false,mapTypeControl:false,fullscreenControl:false,gestureHandling:'greedy',clickableIcons:false});
    const bounds=new google.maps.LatLngBounds();
    function pin(point,title,color) {
      const dot=document.createElement('span');dot.className='navigation-pin';dot.style.backgroundColor=color;
      overlays.push(new marker.AdvancedMarkerElement({map,position:latLng(point),title,content:dot}));
    }
    const route=state.route;
    if(route) {
      for(const s of route.steps) for(const part of pathsForStep(s)) {
        const path=part.map(latLng);path.forEach(p=>bounds.extend(p));
        const walk=s.kind!=='ride', solid=hasGeometry(s);
        const draw=(color,width,zIndex)=>overlays.push(new maps.Polyline({map,path,clickable:false,strokeColor:color,strokeWeight:width,zIndex,
          strokeOpacity:solid?1:0,icons:solid?undefined:[{icon:{path:'M 0,-3 0,3',strokeColor:color,strokeWeight:width,strokeOpacity:1},repeat:'13px'}]}));
        if(walk) draw('#FFFFFF',9,3);
        draw(s.color || (walk?'#576879':'#474253'),walk?6:5,walk?4:2);
      }
      const start=route.origin || route.steps[0].from.coordinates,end=route.steps.at(-1).to.coordinates;
      pin(start,t(state.language,'mapStart'),'#167f63');pin(end,t(state.language,'mapEnd'),'#b94347');
      bounds.extend(latLng(start));bounds.extend(latLng(end));
      if(view.googleRoute!==route.id){map.fitBounds(bounds,54);view.googleRoute=route.id;}
    } else if(selected) {
      pin(selected.coordinates,selected.name.ko,'#b94347');
      if(view.placeId!==selected.id){map.setCenter(latLng(selected.coordinates));map.setZoom(16);view.placeId=selected.id;}
    }
    let positionMarker=null,accuracyCircle=null;
    updateFix=gps=>{
      const fix=gps.position,visible=fix && ['tracking','uncertain'].includes(gps.status);
      if(!visible){if(positionMarker)positionMarker.map=null;accuracyCircle?.setMap(null);return;}
      const center=latLng(fix.coordinates);
      if(!positionMarker){const dot=document.createElement('span');dot.className='navigation-pin';dot.style.backgroundColor='#287be0';positionMarker=new marker.AdvancedMarkerElement({map,position:center,title:t(state.language,'mapCurrent'),content:dot});overlays.push(positionMarker);}
      positionMarker.map=map;positionMarker.position=center;
      if(!accuracyCircle){accuracyCircle=new maps.Circle({map,fillColor:'#287be0',fillOpacity:.1,strokeWeight:1,clickable:false});overlays.push(accuracyCircle);}
      accuracyCircle.setMap(map);accuracyCircle.setCenter(center);accuracyCircle.setRadius(fix.accuracy);
      if(view.followLocation){map.panTo(center);view.followLocation=false;}
    };
    updateFix(state.gps);
  })().catch(fallback);
  const dispose=()=>{active=false;window.removeEventListener('seoulution-maps-auth-error',fallback);cleanup?.();for(const o of overlays){if(o.setMap)o.setMap(null);else o.map=null;}};
  dispose.updateGPS=gps=>{state={...state,gps};if(cleanup)cleanup.updateGPS?.(gps);else updateFix?.(gps);};
  return dispose;
}
