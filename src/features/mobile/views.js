import { localized } from '../../shared/contracts.js';
import { t } from './i18n.js';
import { escapeHTML as e, icon } from './html.js';
import { renderMenu } from './menu.js';
import { renderJourney } from './journey.js';
export function renderApp(state, config, draft, photo, ui = {}) {
  if (state.tab === 'journey') return renderJourney(state, config, draft, ui);
  const tr = key => e(t(state.language, key)), loc = names => e(localized(names, state.language));
  const step = state.route?.steps[state.stepIndex];
  const button = (action, label, symbol, cls = 'primary', disabled = false) => `<button class="${cls}" data-action="${action}" ${disabled || state.busy ? 'disabled' : ''}>${symbol ? icon(symbol) : ''}${tr(label)}</button>`;
  const nav = (tab, label, symbol) => `<button data-tab="${tab}" class="nav-item ${state.tab === tab ? 'active' : ''}" ${state.tab === tab ? 'aria-current="page"' : ''}>${icon(symbol)}<span>${tr(label)}</span></button>`;
  const status = state.boarded ? 'onboard' : 'beforeBoard';
  const result = () => {
    const d = state.direction;
    if (!d) return `<div class="result-empty">${icon('scan', 30)}<p>${tr('noResult')}</p></div>`;
    const title = d.status === 'uncertain' ? 'resultUncertain' : d.status;
    const body = d.status === 'correct' ? 'correctBody' : d.status === 'wrong' ? state.boarded ? 'wrongOnboard' : 'wrongBefore' : 'uncertainBody';
    return `<section class="result ${e(d.status)}" aria-label="${tr('resultLabel')}"><div class="result-icon">${icon(d.status === 'correct' ? 'check' : 'warning', 28)}</div><h2>${tr(title)}</h2><p>${tr(body)}</p><div class="readout"><span>${tr('readText')}</span><p>${e(d.observation.text)}</p></div>${button('help', 'askStaff', 'help', 'secondary')}${button('retry', 'retry', null, 'text-button')}</section>`;
  };
  const koreanCard = () => {
    if (!step) return '';
    const question = state.recoveryRequired ? 'cardUncertain' : state.direction?.status === 'wrong' ? (state.boarded ? 'cardWrong' : 'cardWrongBefore') : state.direction?.status === 'uncertain' ? 'cardUncertain' : 'cardAction';
    const arrived = step.kind === 'arrive';
    return `<article class="korean-card" lang="ko"><div class="card-mark">SEOULUTION ${icon('help')}</div><p class="korean-question">${e(t('ko', arrived ? 'cardArrived' : question))}</p><dl><div><dt>${e(t('ko', 'cardDestination'))}</dt><dd>${e(localized(state.route.steps.at(-1).to.name, 'ko'))}</dd></div><div><dt>${e(t('ko', 'cardLocation'))}</dt><dd>${e(state.location ? localized(state.location.name, 'ko') : t('ko', 'unknownLocation'))}</dd></div><div><dt>${e(t('ko', 'cardStatus'))}</dt><dd>${e(t('ko', arrived ? 'cardArrived' : state.boarded ? 'cardBoarded' : 'cardNotBoarded'))}</dd></div><div><dt>${e(t('ko', 'cardNext'))}</dt><dd>${e(localized(step.title, 'ko'))}</dd></div></dl></article><p class="translation">${tr(arrived ? 'cardArrived' : question)}</p>`;
  };
  const empty = `<section class="empty-state">${icon('route', 48)}<h2>${tr('emptyTitle')}</h2><p>${tr('emptyBody')}</p></section>`;
  let content;
  if (state.tab === 'scan') {
    content = `<section class="hero"><p class="eyebrow">CHECK YOUR DIRECTION</p><h1>${tr('scanTitle')}</h1><p>${tr('scanIntro')}</p></section>${!step ? empty : step.kind !== 'ride' ? `<section class="panel empty-state"><p>${tr('noRide')}</p>${button('journey','journey','route')}</section>` : `<div class="scan-grid"><section class="panel photo-panel"><div class="context-bar">${icon('train')}<span>${loc(step.title)}</span><span class="pill">${tr(status)}</span></div>${config.mode === 'demo' ? `<div class="sample-board" aria-hidden="true"><span>이번 역 · This station</span><strong>${loc(step.from.name)}</strong><div><span>${state.direction?.status === 'wrong' ? (step.line === '4' ? '회현 · Hoehyeon' : '을지로4가 · Euljiro 4-ga') : step.line === '4' ? '충무로 · Chungmuro' : '신당 · Sindang'}</span>${icon('train',28)}</div></div><p class="muted">${tr('sampleIntro')}</p><div class="sample-buttons">${button('sample-correct',step.line === '4' ? 'sampleCorrect' : 'sampleCorrect2','check','secondary')}${button('sample-wrong',step.line === '4' ? 'sampleWrong' : 'sampleWrong2','swap','secondary')}${button('sample-uncertain','sampleUncertain','scan','secondary')}</div>` : `<div class="photo-zone">${photo ? `<img class="photo-preview" src="${e(photo)}" alt="${tr('photoAlt')}">` : `<div class="camera-frame">${icon('scan',64)}<p>${tr('capture')}</p></div>`}</div><label class="secondary file-label">${icon('camera')}${tr(photo ? 'changePhoto' : 'capture')}<input id="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" ${state.busy ? 'disabled' : ''}></label>${photo ? button('analyze','analyze','scan') : ''}<p class="fine-print">${tr('privacy')}</p>`}</section><div aria-live="polite">${state.busy ? `<div class="result-empty"><span class="spinner"></span><p>${tr('searching')}</p></div>` : result()}</div></div>`}`;
  } else {
    content = `<section class="hero"><p class="eyebrow">A LITTLE HELP GOES A LONG WAY</p><h1>${tr('helpTitle')}</h1><p>${tr('helpIntro')}</p></section>${!step ? empty : `<section class="help-layout"><div><p class="section-label">${tr('koreanCard')}</p>${koreanCard()}${button('enlarge','enlarge','help','primary full-width')}</div><aside class="help-aside">${icon('globe',40)}<h2>${tr('helpIntro')}</h2><p>${loc(step.instruction)}</p></aside></section>`}`;
  }
  return `<header class="site-header"><a href="/" class="brand" aria-label="Seoulution"><span class="brand-symbol">s</span><span>seoulution<span class="brand-kr">서울루션</span></span></a><div class="header-right">${config.mode === 'demo' ? `<span class="demo-badge">${tr('demo')}</span>` : ''}${renderMenu(state.language)}</div></header>
      <nav class="desktop-nav" aria-label="Seoulution">${nav('journey','journey','route')}${nav('scan','scan','scan')}${nav('help','help','help')}</nav>
      <main id="main-content">${state.error ? `<div class="error-banner" role="alert">${icon('warning')}<span>${tr(state.error)}</span><button data-action="dismiss" aria-label="${tr('close')}">${icon('close')}</button></div>` : ''}${state.offRoute ? `<section class="deviation-alert" role="alert"><h2>${icon('warning')}${tr('offRoute')}</h2><p>${tr('offRouteBody')}</p>${button('recover','recover','route','secondary')}${button('help','help','help','text-button')}</section>` : ''}${content}</main>
      <footer>${tr('footer')}<span>SEOULUTION © 2026</span></footer><nav class="bottom-nav" aria-label="Seoulution">${nav('journey','journey','route')}${nav('scan','scan','scan')}${nav('help','help','help')}</nav>
      <dialog id="help-dialog" aria-label="${tr('koreanCard')}"><button class="dialog-close" data-action="close-dialog" aria-label="${tr('close')}">${icon('close')}</button>${koreanCard()}<button class="secondary full-width" data-action="close-dialog">${tr('close')}</button></dialog>`;
}
