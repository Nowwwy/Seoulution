import { renderJourneyProgress, renderMiniRoute } from './mini-route.js';
import { sectorAction } from '../../shared/sectors.js';
import { sectorText } from './sector-copy.js';
import { itineraryText, guidanceMilestone } from './itinerary.js';
import { escapeHTML as e, icon } from './html.js';
import { t } from './i18n.js';
import {transitLabel} from './guidance-copy.js';
import {readableAddress} from '../../shared/search-intent.js';
import { hasGeometry, localized } from '../../shared/contracts.js';
import { currentStep, guidanceLocations, remainingMinutes } from '../../shared/guidance.js';

export function placeName(place,language,cls='') {
  if(!place) return `<span class="place-name ${cls}">${e(t(language,'unknownLocation'))}</span>`;
  const primary=localized(place.name,language), ko=localized(place.name,'ko');
  return `<span class="place-name ${cls}"><strong lang="${language==='zh'?'zh-Hans':language}">${e(primary)}</strong>${language!=='ko' && primary!==ko?`<small lang="ko">${e(ko)}</small>`:''}</span>`;
}
export function destinationCard(state) {
  const destination=state.route.steps.at(-1).to, minutes=remainingMinutes(state);
  return `<div class="destination-card"><div class="destination-label"><span>${e(t(state.language,'destination'))}</span>${renderJourneyProgress(state)}</div>${placeName(destination,state.language)}<span class="remaining-time"><strong>${minutes===null?'—':minutes}</strong><span>${e(t(state.language,minutes===null?'etaUnavailable':'minutesLeft'))}</span></span></div>`;
}
function walkingLocations(state,step,draft) {
  const language=state.language, next=state.route.steps[state.stepIndex+1];
  const tr=key=>e(t(language,key));
  const nextRide=next?.kind==='ride'?next:null;
  const metrics=[];
  if(Number.isFinite(step.distanceMeters) && step.distanceMeters>0) metrics.push(new Intl.NumberFormat(language,{style:'unit',unit:'meter',unitDisplay:'short'}).format(Math.round(step.distanceMeters)));
  if(Number.isFinite(step.durationMinutes) && step.durationMinutes>0) metrics.push(new Intl.NumberFormat(language,{style:'unit',unit:'minute',unitDisplay:'short'}).format(step.durationMinutes));
  const endpoint=draft.destinationPlace;
  const selected=endpoint?.coordinates?.every((n,i)=>n===step.to.coordinates[i]) ? endpoint : null;
  const address=readableAddress(step.to.addressNames?.[language] || selected?.addressNames?.[language] || step.to.address || selected?.address);
  return `<div class="guidance-locations paired-locations"><div class="current-place"><span class="location-kind">${tr('walkFrom')}</span>${placeName(step.from,language)}</div><div class="alight-place"><span class="location-kind">${tr(nextRide?'walkBoard':'walkEnd')}</span>${placeName(step.to,language)}${nextRide?`<small>${e(transitLabel(nextRide,language))}</small>`:''}${address?`<small>${e(address)}</small>`:''}</div></div>
    <p class="walk-facts">${icon('walk',15)}${e([t(language,'walking'),...metrics].join(' · '))}${!hasGeometry(step) && (step.kind==='walk' || step.distanceMeters>0)?`<small>${tr('walkGapHint')}</small>`:''}</p>`;
}
export function guidancePanel(state,config,ui={},draft={}) {
  const actual=currentStep(state), focus=Number.isInteger(state.timelineFocusIndex)?state.timelineFocusIndex:state.stepIndex;
  const preview=focus!==state.stepIndex,step=state.route.steps[focus] || actual;
  const shown={...state,stepIndex:focus},milestone=guidanceMilestone(shown),places=guidanceLocations(state);
  const tr=key=>e(t(state.language,key)),copy=key=>e(sectorText(state.language,key));
  const action=sectorAction(state), swipe=['complete','finish'].includes(action.action) && !preview;
  const onFoot=['walk','transfer'].includes(actual.kind);
  const title=state.journeyComplete?sectorText(state.language,'finish'):!preview && actual.kind==='walk'?t(state.language,'walking'):localized(step.title,state.language);
  return `<section class="active-guidance"><div class="guidance-step"><span>${state.journeyComplete?state.route.steps.length:focus+1} / ${state.route.steps.length}</span><h1>${e(title)}</h1>${config.mode==='demo'?`<span class="route-demo-label">${tr('routeExample')}</span>`:''}</div>
    <article class="sector-card ${state.journeyComplete?'is-complete':''}" data-swipe-enabled="${swipe}" aria-label="${e(title)}">
    ${state.journeyComplete?`<div class="sector-arrival-check">${icon('check',27)}</div><p class="sector-arrival-copy">${copy('arrived')}</p>${placeName(state.route.steps.at(-1).to,state.language)}`:`${preview?`<p class="sector-preview">${icon('locate',13)}${copy('preview')}</p>`:''}${onFoot?walkingLocations(state,actual,draft):`<div class="guidance-locations paired-locations"><div class="current-place"><span class="location-kind">${tr('currentPosition')}</span>${placeName(places.current,state.language)}</div><div class="alight-place"><span class="location-kind">${tr(actual.kind==='ride'?'alightPosition':milestone.label)}</span>${placeName(actual.kind==='ride'?actual.to:milestone.place,state.language)}</div></div>`}${preview?`<p class="sector-swipe-hint"><button data-action="focus-current">${copy('current')}</button></p>`:''}${renderMiniRoute(state)}`}
    </article></section>`;
}
export function sectorDock(state,ui={}) {
 const step=currentStep(state),result=sectorAction(state),copy=key=>e(sectorText(state.language,key));
 const preview=Number.isInteger(state.timelineFocusIndex) && state.timelineFocusIndex!==state.stepIndex;
 const label=result.action==='complete'?(preview?'previewConfirm':step.kind==='transfer'?'transfer':step.kind==='walk'?'walk':'complete'):({board:'board',finish:'finish',restart:'restart','safe-alight':'safeAlight',review:'review',recover:'recover'}[result.action] || 'check');
 const warning=state.error || state.offRoute || state.recoveryRequired || state.direction?.status==='wrong';
 const feedback=warning?t(state.language,state.error || (state.offRoute?'offRoute':state.recoveryRequired?'recoveryTitle':'wrong')):ui.feedbackKey?sectorText(state.language,ui.feedbackKey):sectorText(state.language,result.action==='board'?'beforeBoard':'swipe');
 const canReroute=state.offRoute || state.recoveryRequired;
 const warningAction=state.error?'dismiss':canReroute?'recover':step.kind==='ride'?'scan':'help';
 const warningLabel=state.error?e(t(state.language,'close')):canReroute?e(t(state.language,'deviationReroute')):copy('read');
 const gps=state.gps.status==='tracking' && state.gps.position?.accuracy<=25 && Date.now()-state.gps.position.timestamp<=10000;
 return `<div class="sector-dock"><div class="sector-feedback ${warning?'warning':''}" role="${warning?'alert':'status'}"><span title="${e(feedback)}">${feedback?icon(warning?'warning':ui.feedbackKey?'check':result.action==='board'?'train':'swap',15):''}${e(feedback)}</span>${warning?`<button data-action="${warningAction}">${warningLabel}</button>`:state.undoSector?`<button data-action="undo-sector">${copy('undo')}</button>`:''}</div><button class="route-submit sector-complete" data-action="complete-sector" ${!result.enabled?'disabled':''}>${icon(state.journeyComplete?'route':result.action==='board'?'train':'check',23)}<span>${copy(label)}</span></button><div class="sector-dock-bottom"><button data-action="itinerary">${icon('route',17)}${e(itineraryText(state.language,'journey'))}${icon('chevron-right',16)}</button><span class="sector-mode" title="${copy(gps?'gps':'manual')}">${icon(gps?'locate':'check',12)}${gps?'GPS':copy('manualShort')}</span></div></div>`;
}
