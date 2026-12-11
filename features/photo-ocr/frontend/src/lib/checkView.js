import { journeyView } from './itinerary.js';
import { translator } from '../i18n.js';

// The server owns direction verification. This function only chooses what to show.
const clarifyReasons = new Set(['boardTarget', 'laterStop', 'needCurrent', 'pairGap', 'offLeg', 'otherNext']);

export function checkView(result) {
  if (!result) return null;
  const showCard = result.source === 'photo'
    ? result.status === 'unknown' && !clarifyReasons.has(result.reason)
    : result.next === 'card';
  let kind = 'clarify';
  if (['match','stopMatch','placeMatch'].includes(result.status)) kind = 'continue';
  else if (['reverse','stopMismatch','placeMismatch','directionMismatch'].includes(result.status)) kind = 'recover';
  else if (showCard) kind = 'help';
  return {
    kind, status: result.status, reason: result.reason || null, next: result.next,
    message: result.say.text, evidence: result.evidence || null,
    autoCard: showCard ? result.card : null,
    recovery: result.recovery || null, expected: result.expected || null,
    location: result.location || null, stopTarget: result.stopTarget || null,
  };
}

// A failed reader gives no direction evidence. Never reuse an older photo or its recovery route.
export function photoFailureView(trip, error) {
  if (!['photo', 'photoError'].includes(error?.message)) return null;
  const t = translator(() => trip.lang);
  return {kind:'help', status:'unavailable', reason:error.message, next:'card',
    message:t('photoError'), autoCard:journeyView({...trip, result:null}).helpCard,
    evidence:null, recovery:null, expected:null, location:null, stopTarget:null};
}
