import { questionFor, guidanceLocations, currentStep } from '../../shared/guidance.js';
import { localized } from '../../shared/contracts.js';
import { guidanceText } from './guidance-copy.js';
import { t } from './i18n.js';
export function buildQuestion(state,target=state.helpTarget || 'current') {
  const {kind,place}=questionFor(state,target), step=currentStep(state), places=guidanceLocations(state);
  const upcomingRide=state.route?.steps.slice(step?.kind==='ride'?state.stepIndex+1:state.stepIndex).find(item=>item.kind==='ride');
  const transferQuestion=['transfer','transferPlatform'].includes(kind);
  const questionRide=transferQuestion?upcomingRide:step;
  const destination=['alert','recovery','unknown'].includes(kind)?state.route?.steps.at(-1).to:questionRide?.to || step?.to;
  const text=language=>guidanceText(language,`q_${kind}`,{
    place:place?localized(place.name,language):t(language,'unknownLocation'),
    next:localized(places.next?.name,language),
    destination:localized(destination?.name,language),
    line:questionRide?.line?guidanceText(language,questionRide.transport==='bus'?'lineBus':'lineSubway',{line:questionRide.line}):t(language,'journey')
  });
  return {kind,place,korean:text('ko'),translation:state.language==='ko'?null:text(state.language)};
}
