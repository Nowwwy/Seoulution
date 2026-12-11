/** Match written station names across the four supported scripts (e.g. Myeong-dong / Myeongdong Station). */
export function withoutStationSuffix(value) {
  const text = value.normalize('NFKC').trim();
  return text.replace(/(?:\s+station|[역駅站驛])$/iu, '').trim() || text;
}

export function placeTerm(value) {
  return withoutStationSuffix(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

// Keep an exact station selectable for bare names, alongside general place predictions.
export function mergePlaceSuggestions(query, groups) {
  const local = groups.get('local') || [];
  const term = placeTerm(query);
  const exactStations = local.filter(place => place.kind === 'rail' &&
    Object.values(place.name).some(name => placeTerm(name) === term));
  const ordered = [...exactStations, ...(groups.get('google') || []), ...(groups.get('online') || []), ...local];
  const unique = new Map();
  for (const place of ordered) {
    if (!unique.has(place.id)) unique.set(place.id, place);
  }
  return [...unique.values()];
}
