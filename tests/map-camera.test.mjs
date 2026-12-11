import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../src/shared/store.js';
import {demoRoute} from '../server/providers/demo.mjs';
import {createMapCamera, mapDisplayState, project} from '../src/features/navigation/map-camera.js';

const handheld={width:390,height:290};
const fix=coordinates=>({status:'tracking',position:{coordinates,accuracy:8,timestamp:Date.now()}});
function observe(state,view={}) {
  let last;
  const camera=createMapCamera(state,view,null,(center,zoom)=>{ last={center,zoom}; });
  return {camera,update(gps,size=handheld){camera.update(gps,size.width,size.height);return last;}};
}
test('route candidates fit before selection while GPS cannot displace the overview',()=>{
  const store=createStore(),first=demoRoute({}),other=demoRoute({originCoordinates:[126.92,37.59]});
  const state=mapDisplayState(store.get(),{options:[first,other]});
  assert.equal(store.get().route,null);assert.equal(state.routePreview,true);
  const map=observe(state);
  for(const size of [handheld,{width:320,height:176}]) {
    const {center,zoom}=map.update(fix([127.2,37.7]),size);
    const [cx,cy]=project(center,zoom);
    for(const point of [first.steps.at(-1).to.coordinates,other.steps[0].from.coordinates]) {
      const [x,y]=project(point,zoom);
      assert.ok(Math.abs(x-cx)<size.width/2 && Math.abs(y-cy)<size.height/2);
    }
  }
});
test('guidance follows successive fixes at a 500 m radius and falls back to confirmed progress',()=>{
  const route=demoRoute({}),store=createStore();store.setRoute(route);
  const map=observe(store.get());
  for(const point of [[126.986,37.561],[126.994,37.562]]) {
    const {center,zoom}=map.update(fix(point));
    assert.deepEqual(center,point);
    const radius=156543.033928*Math.cos(point[1]*Math.PI/180)*handheld.height/2/2**zoom;
    assert.ok(Math.abs(radius-500)<1);
  }
  const stale=fix([127.2,37.7]);stale.position.timestamp-=60000;
  assert.deepEqual(map.update(stale).center,route.steps[0].from.coordinates);
  store.completeSector();store.progressRide();
  assert.deepEqual(observe(store.get()).update({status:'denied'}).center,route.steps[0].stops[1].coordinates);
});
test('manual map exploration survives GPS updates until recentered',()=>{
  const store=createStore();store.setRoute(demoRoute({}));
  const map=observe(store.get()), first=map.update(fix([127,37.5]));
  map.camera.pause();
  assert.deepEqual(map.update(fix([127.01,37.51])),first);
  map.camera.resume();
  assert.deepEqual(map.update(fix([127.01,37.51])).center,[127.01,37.51]);
});
