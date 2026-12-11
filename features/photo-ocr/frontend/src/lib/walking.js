// A* on connected pedestrian ways. Coordinates are quantized to five decimal places.
import graph from '../data/walking.json' with { type: 'json' };

const coords = graph.nodes.map(([lat, lon]) => [lat / 100000, lon / 100000]);
const neighbours = coords.map(() => []);
const distance = (a, b) => Math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 88170);
for (const [a, b] of graph.edges) {
  const cost = distance(coords[a], coords[b]);
  neighbours[a].push([b, cost]);
  neighbours[b].push([a, cost]);
}

function nearbyNodes(point) {
  const nearby = [];
  for (let id = 0; id < coords.length; id++) {
    const gap = distance(point, coords[id]);
    if (gap <= 40 && neighbours[id].length) nearby.push({ id, gap });
  }
  return nearby;
}

// Mark components once so a stop next to an isolated footpath can still use a connected entrance.
const components = new Int32Array(coords.length).fill(-1);
for (let root = 0; root < coords.length; root++) {
  if (components[root] !== -1) continue;
  const stack = [root];
  components[root] = root;
  while (stack.length) {
    for (const [next] of neighbours[stack.pop()]) {
      if (components[next] !== -1) continue;
      components[next] = root;
      stack.push(next);
    }
  }
}

export function walkRoute(origin, target) {
  if (!origin || !target) return null;
  const starts = nearbyNodes([origin.lat, origin.lon]), ends = nearbyNodes([target.lat, target.lon]);
  let start, end, gap = Infinity;
  for (const a of starts) {
    for (const b of ends) {
      if (components[a.id] === components[b.id] && a.gap + b.gap < gap) {
        start = a.id; end = b.id; gap = a.gap + b.gap;
      }
    }
  }
  if (start === undefined) return null;
  const costs = new Map([[start, 0]]);
  const previous = new Map();
  const open = new Set([start]);
  while (open.size) {
    let current, best = Infinity;
    for (const id of open) {
      const score = costs.get(id) + distance(coords[id], coords[end]);
      if (score < best) { best = score; current = id; }
    }
    if (current === end) {
      const points = [coords[end]];
      while (previous.has(current)) { current = previous.get(current); points.push(coords[current]); }
      return { points: points.reverse(), meters: Math.round(costs.get(end)) };
    }
    open.delete(current);
    for (const [next, cost] of neighbours[current]) {
      const candidate = costs.get(current) + cost;
      if (candidate >= (costs.get(next) ?? Infinity)) continue;
      costs.set(next, candidate);
      previous.set(next, current);
      open.add(next);
    }
  }
  return null;
}
