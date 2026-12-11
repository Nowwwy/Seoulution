import { escapeHTML as e, icon } from './html.js';
import { t } from './i18n.js';
import { localized } from '../../shared/contracts.js';
import { currentStep, guidanceLocations, remainingMinutes, rideStops } from '../../shared/guidance.js';

export function placeName(place,language,cls='') {
  if(!place) return `<span class="place-name ${cls}">${e(t(language,'unknownLocation'))}</span>`;
  const primary=localized(place.name,language), ko=localized(place.name,'ko');
  return `<span class="place-name ${cls}"><strong lang="${language==='zh'?'zh-Hans':language}">${e(primary)}</strong>${language!=='ko' && primary!==ko?`<small lang="ko">${e(ko)}</small>`:''}</span>`;
}
export function destinationCard(state) {
  const destination=state.route.steps.at(-1).to, minutes=remainingMinutes(state);
  return `<div class="destination-card"><span class="destination-label">${e(t(state.language,'destination'))}</span>${placeName(destination,state.language)}<span class="remaining-time"><strong>${minutes===null?'—':minutes}</strong><span>${e(t(state.language,minutes===null?'etaUnavailable':'minutesLeft'))}</span></span></div>`;
}
export function guidancePanel(state,config,ui={}) {
  const step=currentStep(state), {current,next,currentSource,nextSource,atRideEnd}=guidanceLocations(state), tr=key=>e(t(state.language,key));
  const stops=rideStops(step), atEnd=(state.stopIndex || 0)>=stops.length-1;
  let action='board',label='boarded';
  if(step.kind==='arrive') {action='reset';label='restart';}
  else if(step.kind!=='ride') {action='advance';label=step.kind==='transfer'?'transferDone':'stepDone';}
  else if(atEnd && !state.boarded) {action='advance';label='stepDone';}
  else if(state.boarded) {action=atEnd || state.direction?.status==='wrong' || state.offRoute?'alight':'next-stop';label=action==='alight'?'alighted':step.transport==='bus'?'confirmNextBus':'confirmNextStation';}
  const unavailable=state.recoveryRequired;
  return `<section class="active-guidance"><div class="guidance-step"><span>${state.stepIndex+1} / ${state.route.steps.length}</span><h1>${e(localized(step.title,state.language))}</h1>${config.mode==='demo'?`<span class="route-demo-label">${tr('routeExample')}</span>`:''}</div>
    <div class="guidance-locations"><div class="guidance-location current"><span class="location-kind">${tr('currentPosition')}</span>${placeName(current,state.language)}<span class="location-source ${currentSource}">${icon(currentSource==='sign'?'scan':'route',12)}${tr(currentSource==='sign'?'sourceSign':'sourceRoute')}</span></div><div class="location-connector">${icon('chevron-down',16)}</div><div class="guidance-location next"><span class="location-kind">${tr(atRideEnd?(state.route.steps[state.stepIndex+1]?.kind==='transfer'?'nextTransfer':'alightPosition'):step.kind==='transfer'?'nextTransfer':step.kind==='walk'?'nextWalk':step.kind==='ride'?step.transport==='bus'?'nextBusStop':'nextStation':'nextPosition')}</span>${placeName(next,state.language)}${nextSource==='sign'?`<span class="location-source sign">${tr('displayChecked')}</span>`:''}</div></div>
    ${state.direction?`<p class="guide-direction ${e(state.direction.status)}">${icon(state.direction.status==='correct'?'check':'warning',16)}${tr(state.direction.status==='uncertain'?'resultUncertain':state.direction.status)}${state.direction.method==='adjacent'?`<span>${tr('displayChecked')}</span>`:''}</p>`:''}
    ${unavailable?`<div class="route-feedback"><p>${tr('recoveryBody')}</p><button class="secondary" data-action="help">${tr('help')}</button><button class="secondary" data-action="recover">${tr('recover')}</button></div>`:`<button class="route-submit guidance-progress" data-action="${action}" ${state.busy || action==='board' && state.direction?.status==='wrong'?'disabled':''}>${icon(action==='board'?'train':'check',19)}${tr(label)}</button>`}
    ${step.kind==='ride' && state.boarded && action==='alight' && state.direction?.status!=='wrong' && !state.offRoute?`<p class="arrival-confirm">${e(t(state.language,'confirmAlightAt').replace('{place}',localized(step.to.name,state.language)))}</p>`:''}
    <details id="full-itinerary" class="full-itinerary" ${ui.itineraryOpen?'open':''}><summary>${icon('route',17)}${tr('itinerary')}${icon('chevron-down',16)}</summary><ol>${state.route.steps.map((s,i)=>`<li ${i===state.stepIndex?'aria-current="step"':''}><span class="itinerary-number">${i+1}</span><div><h3>${e(localized(s.title,state.language))}</h3>${placeName(s.from,state.language)}<span class="itinerary-separator">·</span>${placeName(s.to,state.language)}</div></li>`).join('')}</ol><button class="text-button" data-action="edit-route">${tr('newSearch')}</button></details>
  </section>`;
}
