const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[\s·・()\-]/g, '');
function match(stops, expected) {
  return expected.some(names => Object.values(names).some(name => stops.some(stop => normalize(stop) === normalize(name))));
}
/** A line number alone never establishes direction. Compare the next stop. */
export function judgeDirection(observation, step, boarded) {
  if (!step || step.kind !== 'ride' || observation.confidence < 0.8 || !observation.nextStops.length || observation.context === 'unknown' || (boarded && observation.context !== 'onboard')) return { status: 'uncertain', reason: 'insufficient', observation };
  const correct = match(observation.nextStops, step.expectedNext);
  const wrong = match(observation.nextStops, step.oppositeNext);
  if (correct === wrong) return { status: 'uncertain', reason: 'ambiguous', observation };
  return { status: correct ? 'correct' : 'wrong', reason: correct ? 'nextStopMatches' : 'oppositeStopMatches', observation };
}
