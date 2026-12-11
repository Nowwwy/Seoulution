import {validFix} from './gps.js';
import {guidanceMapPlace,pathsForStep} from './journey-path.js';
import {t} from '../mobile/i18n.js';

export function project([lng,lat],zoom) {
  const scale=256*2**zoom, sin=Math.sin(Math.max(-85.05,Math.min(85.05,lat))*Math.PI/180);
  return [(lng+180)/360*scale,(.5-Math.log((1+sin)/(1-sin))/(4*Math.PI))*scale];
}
export function unproject([x,y],zoom) {
  const scale=256*2**zoom;
  return [x/scale*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y/scale)))*180/Math.PI];
}

export function mapDisplayState(state,choices) {
  const routes=choices?.options;
  if(!routes?.length) return state;
  return {...state,route:routes[0],routePreview:true,previewRoutes:routes,stepIndex:0,stopIndex:0};
}

function routeBounds(routes) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  function extend(point) {
    const [x,y]=project(point,0);
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  for(const route of routes) {
    if(route.origin) extend(route.origin);
    for(const step of route.steps) {
      extend(step.from.coordinates);extend(step.to.coordinates);
      for(const path of pathsForStep(step)) path.forEach(extend);
    }
  }
  return {left,right,top,bottom};
}

export function createMapCamera(state,view,selected,move) {
  const mode=state.route ? state.routePreview?'overview':'guidance' : 'search';
  if(view.cameraMode!==mode || view.cameraRoute!==state.route) {
    view.cameraPaused=false;
    if(mode!=='search') view.followLocation=mode==='guidance';
    view.cameraMode=mode;view.cameraRoute=state.route;
  }
  const bounds=mode==='overview'?routeBounds(state.previewRoutes || [state.route]):null;
  let lastCenter,lastZoom;
  function apply(center,zoom) {
    if(lastZoom===zoom && lastCenter?.[0]===center[0] && lastCenter[1]===center[1]) return;
    move(center,zoom);
    lastCenter=center;lastZoom=zoom;
  }
  return {
    pause() {view.cameraPaused=true;view.followLocation=false;},
    resume() {view.cameraPaused=false;view.followLocation=true;lastCenter=null;},
    update(gps,width,height) {
      if(width<=0 || height<=0) return;
      if(mode==='search' && selected && view.placeId!==selected.id) {
        view.placeId=selected.id;view.followLocation=false;
        apply(selected.coordinates,16);return;
      }
      if(view.cameraPaused) return;
      if(bounds) {
        const head=Math.min(90,height*.4),foot=Math.min(32,height*.15);
        const scale=Math.min((width-Math.min(64,width*.2))/(bounds.right-bounds.left),
          (height-head-foot)/(bounds.bottom-bounds.top));
        const zoom=Math.max(1,Math.min(18,Math.log2(scale)));
        const y=(bounds.top+bounds.bottom)/2-(head-foot)/(2*2**zoom);
        apply(unproject([(bounds.left+bounds.right)/2,y],0),zoom);
        return;
      }
      const fix=gps?.status==='tracking' && validFix(gps.position)?gps.position.coordinates:null;
      const center=mode==='guidance' ? (!state.journeyComplete && fix) || guidanceMapPlace(state)?.coordinates : view.followLocation && fix;
      if(!center) return;
      // Web Mercator metres per CSS pixel. Fit a 1 km diameter on the shorter axis.
      const metresPerPixelAtZero=156543.033928*Math.cos(center[1]*Math.PI/180);
      const zoom=Math.log2(metresPerPixelAtZero*Math.min(width,height)/1000);
      apply(center,Math.max(1,Math.min(19,zoom)));
    }
  };
}

export function syncLocationButton(button,gps,view,language) {
  const watching=['tracking','locating','uncertain'].includes(gps.status);
  const stop=watching && !view.cameraPaused;
  button.dataset.action=stop?'gps-stop':'gps-start';
  button.setAttribute('aria-label',t(language,stop?'gpsStop':watching?'mapCurrent':'gpsStart'));
}
