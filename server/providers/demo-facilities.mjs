import { distanceToRoute } from '../../src/features/navigation/gps.js';
// Curated demo names/addresses; coordinates are approximate, never live opening/availability data.
const fixtures={
  tourist:[{id:'demo:tourist',name:'명동관광정보센터',address:'서울특별시 중구 을지로 66',coordinates:[126.985052,37.565155]}],
  police:[{id:'demo:police',name:'명동파출소',address:'서울특별시 중구 명동길 30',coordinates:[126.9847,37.5636]}],
  hospital:[{id:'demo:hospital',name:'국립중앙의료원',address:'서울특별시 중구 을지로 245',coordinates:[127.0057,37.5672]}]
};
export function searchDemoFacilities(input) {
  return {source:'demo',facilities:fixtures[input.category].filter(p=>distanceToRoute(p.coordinates,input.geometry)<=1500)};
}
