// Distances are measured perpendicular to the nearest segment of the route.
export function routeDistance(latitude, longitude, points) {
  const longitudeScale = 111_320 * Math.cos(latitude * Math.PI / 180);
  const local = points.map(([lat, lon]) => [(lon - longitude) * longitudeScale, (lat - latitude) * 111_320]);
  let nearest = Infinity;
  for (let i = 1; i < local.length; i++) {
    const [x, y] = local[i - 1];
    const dx = local[i][0] - x;
    const dy = local[i][1] - y;
    const lengthSquared = dx * dx + dy * dy;
    const along = lengthSquared ? Math.max(0, Math.min(1, -(x * dx + y * dy) / lengthSquared)) : 0;
    nearest = Math.min(nearest, Math.hypot(x + along * dx, y + along * dy));
  }
  return nearest;
}

export function locationCheck(previous, { distance, accuracy, time }) {
  if (!Number.isFinite(distance) || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 45) {
    return { count: 0, distance: 0, time, status: 'weak' };
  }
  if (previous && time - previous.time < 4000) return previous;
  const outside = distance - accuracy > 70;
  const consecutive = previous?.count && time - previous.time <= 30000;
  const count = outside ? (consecutive ? previous.count + 1 : 1) : 0;
  return { count, distance, time, status: count >= 3 ? 'deviation' : outside ? 'watching' : 'onRoute' };
}



// A stop sequence is not a street shape. Use only distinct, well-separated fixes near
// unambiguous scheduled stops; never infer deviation while a train is underground.
export function stopProgress(previous, points, coords, time) {
  const fresh = previous && time - previous.time < 240000 && time >= previous.time;
  const state = fresh ? previous : {index:null, backwards:0, time};
  if (!Number.isFinite(coords.accuracy) || coords.accuracy < 0 || coords.accuracy > 45) return {...state, status:'weak'};
  const hits = points.map((point,index) => ({index, distance:point ? Math.hypot(
    (coords.latitude-point[0])*111195,(coords.longitude-point[1])*88170) : Infinity})).filter(p => p.distance+coords.accuracy <= 100);
  if (hits.length !== 1) return {...state, status:'stopHold'};
  const index = hits[0].index;
  if (index === state.index) return {...state, status:state.backwards>=2?'stopReverse':'stopProgress'};
  if (state.index !== null && time - state.time < 10000) return state;
  const backwards = state.index !== null && index === state.index-1 ? state.backwards+1 : 0;
  return {time,index,backwards,status:backwards>=2?'stopReverse':'stopProgress'};
}
