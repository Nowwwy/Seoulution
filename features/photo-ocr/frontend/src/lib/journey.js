import { both } from '../i18n.js';

export const stopsFor = step => step?.railStops || step?.busStops || [];

export function activePhase(trip, remaining) {
  const steps = trip.route.steps, index = trip.index, step = steps[index];
  if (!step) return 'arrived';
  const prior = steps.slice(0, index).some(s => s.type !== 'walk');
  if (step.type === 'walk') return !steps[index + 1] ? 'finishWalk' : prior ? 'transferWalk' : 'approachWalk';
  if (!trip.aboard) return prior ? 'transferBoard' : 'board';
  if (remaining === 0) return 'getOff';
  if (remaining === 1) return 'prepareOff';
  return 'ride';
}

export function sectorQuestion(trip, phase) {
  const steps = trip.route.steps, s = steps[trip.index];
  if (!s) return '';
  const ride = s.type === 'walk' ? steps.slice(trip.index + 1).find(x => x.type !== 'walk') : s;
  const line = ride?.linesKo?.join(' / ') || ride?.lines?.join(' / ') || '';
  if (['reverse','stopMismatch'].includes(trip.result?.status) && trip.result.card?.ko) return trip.result.card.ko;
  if (phase === 'finishWalk') return trip.destination.name + '까지 걸어가려면 어느 쪽으로 나가야 하나요?';
  if (!ride) return trip.destination.name + ' 쪽으로 가려면 어디로 가야 하나요?';
  const toward = ride.nextKo || ride.next || ride.toKo || ride.to;
  if (phase === 'prepareOff' || phase === 'getOff') return (ride.toKo || ride.to) + '에서 내리려고 해요. 여기서 내리면 될까요?';
  if (phase === 'ride') return (ride.toKo || ride.to) + '에서 내리려는데, 이 방향이 맞나요?';
  if (ride.type === 'bus') return (ride.fromKo || ride.from) + '에서 ' + line + '번 버스를 ' + toward + ' 방면으로 타려면 어디에서 기다려야 하나요?';
  if (phase.startsWith('transfer')) return (ride.toKo || ride.to) + '까지 가려고 해요. ' + line + ' ' + toward + ' 방면으로 갈아타려면 어디로 가야 하나요?';
  return line + ' ' + toward + ' 방면 승강장은 어디에 있나요?';
}

export function stageDetail(trip, phase, lang) {
  const steps = trip.route.steps, s = steps[trip.index];
  if (!s) return trip.destination.name;
  const ride = s.type === 'walk' ? steps.slice(trip.index + 1).find(x => x.type !== 'walk') : s;
  if (!ride || phase === 'finishWalk') return trip.destination.name;
  const from = both(ride.from, ride.fromKo, lang), to = both(ride.to, ride.toKo, lang);
  if (phase === 'prepareOff' || phase === 'getOff') return to;
  if (phase === 'ride') return from + ' → ' + to;
  return [from, ride.lines?.join(' / '), both(ride.next, ride.nextKo, lang)].filter(Boolean).join(' · ');
}

export function groupPlaces(places) {
  const groups = new Map();
  for (const p of places || []) {
    const name = p.name.trim().replace(/(역)\s+(?:수도권\s*)?(?:지하철\s*)?\d+호선$/, '$1');
    const key = name.toLocaleLowerCase().replace(/\s+/g, '');
    if (!groups.has(key)) groups.set(key, { name, places: [] });
    const group = groups.get(key);
    const duplicate = group.places.some(a => (a.address === p.address || (name.endsWith('역') && Math.hypot((p.lat-a.lat)*111195,(p.lon-a.lon)*88000)<100)) && Math.hypot((p.lat-a.lat)*111195,(p.lon-a.lon)*88000)<120);
    if (!duplicate) group.places.push(p);
  }
  return [...groups.values()];
}

export function routeColor(step) {
  if (step?.type==='bus') return '#168568';
  const label=(step?.linesKo || []).concat(step?.lines || []).join(' ');
  const line=label.match(/([1-9])\s*호선|(?:line|ligne)\s*([1-9])/i);
  const colors=['','#244990','#24833a','#c46516','#237ba8','#7942a7','#915631','#677231','#c44879','#8c7743'];
  return line ? colors[line[1] || line[2]] : '#6143a5';
}
