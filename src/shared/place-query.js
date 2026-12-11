/** Match written station names across the four supported scripts (e.g. Myeong-dong / Myeongdong Station). */
export function withoutStationSuffix(value) {
  const text = value.normalize('NFKC').trim();
  return text.replace(/(?:\s+station|[역駅站驛])$/iu, '').trim() || text;
}

export function placeTerm(value) {
  return withoutStationSuffix(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}
