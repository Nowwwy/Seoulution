import { freshFix } from '../navigation/gps.js';
import { renderJourneyProgress, renderMiniRoute } from './mini-route.js';
import { displayedSector, sectorAction } from '../../shared/sectors.js';
import { sectorText } from './sector-copy.js';
import { itineraryText, guidanceMilestone } from './itinerary.js';
import { escapeHTML as e, icon } from './html.js';
import { t } from './i18n.js';
import { localized } from '../../shared/contracts.js';
import { currentStep, guidanceLocations, remainingMinutes } from '../../shared/guidance.js';

export function placeName(place,language,cls='') {
  if(!place) return `<span class="place-name ${cls}">${e(t(language,'unknownLocation'))}</span>`;
  const primary=localized(place.name,language), ko=localized(place.name,'ko');
  return `<span class="place-name ${cls}"><strong lang="${language==='zh'?'zh-Hans':language}">${e(primary)}</strong>${language!=='ko' && primary!==ko?`<small lang="ko">${e(ko)}</small>`:''}</span>`;
}
export function destinationCard(state) {
  const destination=state.route.steps.at(-1).to, minutes=remainingMinutes(state);
  return `<div class="destination-card"><div class="destination-label"><span>${e(t(state.language,'destination'))}</span>${renderJourneyProgress(state)}</div>${placeName(destination,state.language)}<span class="remaining-time"><strong>${minutes===null?'—':e(new Intl.NumberFormat(state.language,{style:'unit',unit:'minute',unitDisplay:'short'}).format(minutes))}</strong><span>${e(t(state.language,minutes===null?'etaUnavailable':'remainingEstimate'))}</span></span></div>`;
}
export function guidancePanel(state,config,ui={}) {
  const focus=displayedSector(state), step=state.route.steps[focus], count=state.route.steps.length;
 const preview=focus!==state.stepIndex, arrived=state.journeyComplete && !preview;
 const milestone=guidanceMilestone({...state,stepIndex:focus}), places=guidanceLocations(state);
 const tr=key=>e(t(state.language,key)),copy=key=>e(sectorText(state.language,key));
 const title=arrived?sectorText(state.language,'finish'):localized(step.title,state.language);
 const stepLabel=(preview?copy('preview')+' · ':'')+(focus+1)+' / '+count;
 const start=preview?step.from:places.current;
 const originLabel=preview?copy('start'):copy('currentShort');
 const source=preview?'':`<span class="location-source">${tr(places.currentSource==='sign'?'sourceSign':'sourceRoute')}</span>`;
 return `<section class="active-guidance"><div class="guidance-step" aria-live="polite" aria-atomic="true"><span>${stepLabel}</span><h1>${e(title)}</h1>${config.mode==='demo'?`<span class="route-demo-label">${tr('routeExample')}</span>`:''}</div>
    <article id="guidance-sector" class="sector-card ${arrived?'is-complete':''}" role="group" tabindex="0" aria-keyshortcuts="ArrowLeft ArrowRight" data-swipe-enabled="${count>1}" data-sector-index="${focus}" data-sector-count="${count}" data-current-index="${state.stepIndex}" data-sector-preview="${preview}" aria-label="${stepLabel} · ${e(title)}">
    ${arrived?`<div class="sector-arrival-check">${icon('check',27)}</div><p class="sector-arrival-copy">${copy('arrived')}</p>${placeName(state.route.steps.at(-1).to,state.language)}`:`<div class="guidance-locations"><div class="sector-target"><span class="location-kind">${tr(milestone.label)}</span>${placeName(milestone.place,state.language)}</div><div class="sector-current"><span>${originLabel}</span>${placeName(start,state.language)}${source}</div></div><div class="sector-destination">${icon('pin',14)}<span>${tr('destination')}</span>${placeName(state.route.steps.at(-1).to,state.language)}</div>${renderMiniRoute(state)}`}
    </article></section>`;
}
export function gpsMode(state) {
 const gps=freshFix(state.gps) && state.gps.position.accuracy<=25;
 return `<span class="sector-mode" title="${e(sectorText(state.language,gps?'gps':'manual'))}">${icon(gps?'locate':'check',12)}${gps?'GPS':e(sectorText(state.language,'manualShort'))}</span>`;
}
export function sectorDock(state,ui={}) {
 const step=currentStep(state),result=sectorAction(state),copy=key=>e(sectorText(state.language,key));
 const index=displayedSector(state), count=state.route.steps.length, preview=index!==state.stepIndex;
 const label=preview?'current':result.action==='complete'?(step.kind==='transfer'?'transfer':step.kind==='walk'?'walk':'complete'):({board:'board',finish:'finish',restart:'restart','safe-alight':'safeAlight',review:'review',recover:freshFix(state.gps,20000)?'replan':'recover'}[result.action] || 'check');
 const warning=state.error || state.offRoute || state.recoveryRequired || state.direction?.status==='wrong';
 const feedbackKey=!preview && ui.feedbackKey || (count>1?'swipe':result.action==='board'?'beforeBoard':'manualShort');
 const feedback=warning?t(state.language,state.error || (state.offRoute?'offRoute':state.recoveryRequired?'recoveryTitle':'wrong')):sectorText(state.language,feedbackKey);
 const browse=(direction,disabled)=>{
   const previous=direction==='prev', caption=copy(previous?'previousStep':'nextStep');
   return `<button type="button" class="sector-browse" aria-controls="guidance-sector" data-action="browse-${direction}" aria-label="${caption}" title="${caption}" ${disabled?'disabled':''}>${icon(previous?'chevron-left':'chevron-right',20)}</button>`;
 };
 const primaryAction=preview?'focus-current':'complete-sector';
 const symbol=preview?'locate':state.journeyComplete?'route':result.action==='board'?'train':'check';
 return `<div class="sector-dock"><div class="sector-feedback ${warning?'warning':''}" role="${warning?'alert':'status'}"><span title="${e(feedback)}">${icon(warning?'warning':!preview && ui.feedbackKey?'check':'swap',15)}${e(feedback)}</span>${warning?`<button data-action="${state.error?'dismiss':state.recoveryRequired || step.kind!=='ride'?'help':'scan'}">${state.error?e(t(state.language,'close')):copy('read')}</button>`:state.undoSector && !preview?`<button data-action="undo-sector">${copy('undo')}</button>`:''}</div>
   <div class="sector-actions">${count>1?browse('prev',index===0):''}<button class="route-submit sector-complete" data-action="${primaryAction}" ${!preview && !result.enabled?'disabled':''}>${icon(symbol,22)}<span>${copy(label)}</span></button>${count>1?browse('next',index===count-1):''}</div>
   <div class="sector-dock-bottom"><button data-action="itinerary">${icon('route',17)}${e(itineraryText(state.language,'journey'))}${icon('chevron-right',16)}</button>${gpsMode(state)}</div></div>`;
}
