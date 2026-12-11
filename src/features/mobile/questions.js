import { questionFor, guidanceLocations, currentStep } from '../../shared/guidance.js';
import { localized } from '../../shared/contracts.js';
import { guidanceText } from './guidance-copy.js';
import { t } from './i18n.js';
export function buildQuestion(state,target=state.helpTarget || 'current') {
  const {kind,place}=questionFor(state,target), step=currentStep(state), places=guidanceLocations(state);
  const text=language=>guidanceText(language,`q_${kind}`,{
    place:place?localized(place.name,language):t(language,'unknownLocation'),
    next:localized(places.next?.name,language),
    destination:localized(state.route?.steps.at(-1).to.name,language),
    line:step?.line?guidanceText(language,step.transport==='bus'?'lineBus':'lineSubway',{line:step.line}):t(language,'journey')
  });
  return {kind,place,korean:text('ko'),translation:state.language==='ko'?null:text(state.language)};
}
