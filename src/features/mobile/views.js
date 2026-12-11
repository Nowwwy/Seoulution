import { renderRouteDiagram } from './route-diagram.js';
import { renderItinerary, itineraryText } from './itinerary.js';
import { renderCamera, renderPhotoResult } from './camera.js';
import { renderFacilities } from './facilities.js';
import { localized } from '../../shared/contracts.js';
import { currentStep, guidanceLocations, adjacencyFor } from '../../shared/guidance.js';
import { t } from './i18n.js';
import { guidanceText } from './guidance-copy.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import { renderJourney } from './journey.js';
import { placeName } from './guidance-ui.js';
import { buildQuestion } from './questions.js';

export function renderApp(state,config,draft,photo,ui={}) {
  if(state.tab==='route-diagram') return renderRouteDiagram(state);
  if(state.tab==='itinerary') return `<header class="dedicated-header"><button data-action="back-guidance" aria-label="${e(t(state.language,'backGuidance'))}">${icon('chevron-left',25)}</button><h1>${e(itineraryText(state.language,'journey'))}</h1>${renderMenu(state.language)}</header><main id="main-content" class="dedicated-main journey-itinerary itinerary-screen">${state.route?renderItinerary(state,ui):`<p>${e(t(state.language,'noRoute'))}</p>`}${state.route?`<button class="secondary full-width" data-action="edit-route">${e(t(state.language,'newSearch'))}</button>`:''}<button class="secondary full-width" data-action="back-guidance">${e(t(state.language,'backGuidance'))}</button></main>`;
  if(state.tab==='camera') return renderCamera(state,config,photo,ui);
  if(state.tab==='facilities') return renderFacilities(state,ui.facilities);
  if(state.tab==='journey') return renderJourney(state,config,draft,ui);
  const tr=key=>e(t(state.language,key)), step=currentStep(state);
  const button=(action,label,symbol,cls='secondary')=>`<button class="${cls}" data-action="${action}" ${state.busy?'disabled':''}>${symbol?icon(symbol,19):''}${tr(label)}</button>`;
  const header=title=>`<header class="dedicated-header"><button data-action="back-guidance" aria-label="${tr('backGuidance')}">${icon('chevron-left',25)}</button><h1>${tr(title)}</h1>${renderMenu(state.language)}</header>`;
  const empty=`<div class="dedicated-empty"><p>${tr('noRoute')}</p>${button('back-guidance','backGuidance','route')}</div>`;
  const error=state.error?`<p class="route-feedback" role="alert">${tr(state.error)}</p>`:'';
  if(state.tab==='help') {
    const question=buildQuestion(state), locations=guidanceLocations(state), source=(state.helpTarget==='next'?locations.nextSource:locations.currentSource)==='sign'?'sourceSign':'sourceRoute';
    return `${header('questionCard')}<main id="main-content" class="dedicated-main question-screen">${state.direction?.method==='photo-card'?renderPhotoResult(state,ui.cameraResult,false):''}${!step?empty:`<p class="dedicated-intro">${tr('showThisCard')}</p><div class="location-tabs">${['current','next'].map(target=>`<button data-help-target="${target}" aria-pressed="${(state.helpTarget || 'current')===target}">${tr(target==='current'?'currentPosition':'nextPosition')}</button>`).join('')}</div><section class="question-location">${placeName(question.place,state.language)}<span class="location-source">${tr(source)}</span></section><article class="spoken-card"><p class="spoken-question" lang="ko">${e(question.korean)}</p>${question.translation?`<div class="question-translation" lang="${state.language==='zh'?'zh-Hans':state.language}"><span>${tr('questionTranslation')}</span><p>${e(question.translation)}</p></div>`:''}</article><div class="question-destination"><span>${tr('destination')}</span>${placeName(state.route.steps.at(-1).to,state.language)}</div>`}${error}</main>`;
  }
  const places=guidanceLocations(state), adjacency=adjacencyFor(state), bus=step?.transport==='bus';
  const result=()=>{
    const d=state.direction;
    if(!d) return '';
    let body=t(state.language,d.status==='correct'?'correctBody':'uncertainBody');
    if(bus && d.method==='stop-number' || bus && d.method==='photo') body=t(state.language,d.status==='correct'?'stopMatches':d.status==='wrong'?'stopOpposite':'busNoData');
    else if(d.status==='wrong') body=d.selectedStation && state.boarded?guidanceText(state.language,'wrongTrain',{place:localized(d.selectedStation.name,state.language)}):d.expectedStation?guidanceText(state.language,'correctPlatform',{place:localized(d.expectedStation.name,state.language)}):t(state.language,state.boarded?'wrongOnboard':'wrongBefore');
    return `<section class="direction-result ${e(d.status)}" aria-label="${tr('resultLabel')}" aria-live="polite">${icon(d.status==='correct'?'check':'warning',27)}<h2>${tr(d.status==='uncertain'?'resultUncertain':d.status)}</h2><p>${e(body)}</p>${d.selectedStation?`<div class="result-station">${placeName(d.selectedStation,state.language)}</div>`:''}${d.method==='adjacent'?`<small>${tr('evidenceNextOnly')}</small>`:''}${button('retry','retry','swap','secondary full-width')}${d.method!=='adjacent' && d.observation?.text?`<div class="readout"><span>${tr('readText')}</span><p>${e(d.observation.text)}</p></div>`:''}</section>`;
  };
  const photoPanel=()=>`<details id="photo-verification" class="photo-verification" ${ui.photoOpen?'open':''}><summary>${icon('camera',20)}${tr('photoFallback')}</summary><p class="muted">${tr('scanIntro')}</p>${button('camera','capture','camera','primary full-width')}${config.mode==='demo'?`<p class="fine-print">${tr('sampleIntro')}</p><div class="photo-samples">${!bus?button('sample-correct','sampleGood','check')+button('sample-wrong','sampleBad','swap'):''}${button('sample-uncertain','sampleBlur','scan')}</div>`:''}</details>`;
  return `${header('confirmDirection')}<main id="main-content" class="dedicated-main direction-screen ${state.direction?'has-result':''}">${!step?empty:step.kind!=='ride'?`<p class="dedicated-intro">${tr('noRide')}</p>${button('help','questionCard','question-card')}`:`<section class="direction-context"><span>${tr(bus?'location':'boardingStation')} · ${e(guidanceText(state.language,bus?'lineBus':'lineSubway',{line:step.line || ''}))}</span>${placeName(places.current,state.language)}<span class="location-source">${tr(places.currentSource==='sign'?'sourceSign':'sourceRoute')}</span></section><div class="boarding-tabs"><button data-boarded="false" aria-pressed="${!state.boarded}">${tr('beforeBoard')}</button><button data-boarded="true" aria-pressed="${state.boarded}">${tr('onboard')}</button></div>
${bus?`${state.boarded?`<p class="dedicated-intro">${tr('busOnboard')}</p>`:`<form id="bus-stop-form" class="bus-stop-form"><label for="bus-stop-number">${tr('busStopCheck')}</label><p>${tr('busStopPrompt')}</p><div><input id="bus-stop-number" name="stopId" inputmode="numeric" maxlength="7" placeholder="02-149" required pattern="[0-9 -]{5,7}" aria-label="${tr('busStopCheck')}"><button type="submit" class="primary">${tr('checkStop')}</button></div></form>${!step.stopVerification?.verified?`<p class="fine-print">${tr('busNoData')}</p>`:''}`}${button('gps-start','gpsStart','locate')}<div class="bus-gps-status"><p>${tr(state.gps.status)}</p><div class="route-feedback" role="alert" ${state.offRoute?'':'hidden'}><h2>${tr('offRoute')}</h2><p>${tr('offRouteBody')}</p>${button('back-guidance','backGuidance','route')}${state.boarded?'':button('recover','recover','route')}</div>${config.mode==='demo'?`<details><summary>${tr('demoTools')}</summary>${button('sim-on','simOn',null)}${button('sim-off','simOff',null)}${button('sim-weak','simWeak',null)}</details>`:''}</div>`:`<p class="dedicated-intro">${tr(adjacency?'selectNextStation':'noAdjacent')}</p>${adjacency?`<div class="adjacent-choices">${adjacency.neighbors.map(station=>`<button data-adjacent="${e(station.id)}" ${state.busy?'disabled':''}>${icon('train',23)}${placeName(station,state.language)}</button>`).join('')}</div>`:''}<button class="not-listed" data-action="not-listed">${tr('notListed')}</button>`}
<div class="direction-result-area">${state.busy?`<p role="status">${tr('searching')}</p>`:result()}</div><p class="fallback-hint">${tr('unknownFallback')}</p>${photoPanel()}${button('help','questionCard','question-card','secondary full-width')}`}${error}</main>`;
}
