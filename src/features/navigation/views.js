/** 길찾기·GPS 이탈 화면 조각(경로 담당). mobile/views.js가 호출한다. */
import { hasGeometry, localized } from '../../shared/contracts.js';
import { escapeHTML as e, icon } from '../mobile/html.js';
import { t } from '../mobile/i18n.js';
import { fill } from './i18n.js';

const tr = (language, key, values) => e(values ? fill(t(language, key), values) : t(language, key));

/** 장소 자동완성 목록. 서비스 모드이고 Google 키가 있을 때만 표시한다. */
export function placeSuggestions(field, state, config, places) {
  if (config?.mode !== 'service' || !config.maps || !places || places.field !== field) return '';
  return `<div class="place-popover place-${field}">${placeBody(field, state.language, places)}</div>`;
}
function placeBody(field, language, places) {
  if (places.status === 'loading') return `<p class="place-status" role="status">${tr(language, 'placeSearching')}</p>`;
  if (places.status === 'error') return `<p class="place-status error" role="alert">${tr(language, places.error || 'errorPlaces')}</p>`;
  if (places.status === 'empty') return `<p class="place-status" role="status">${tr(language, 'placeNoResults')}</p>`;
  if (!places.items?.length) return '';
  return `<ul class="place-list" id="${field}-suggestions" role="listbox">${places.items.map((item, i) => `<li role="option"><button type="button" data-place-field="${field}" data-place-index="${i}">${item.station ? `<span class="station-tag">${tr(language, 'stationTag')}</span>` : ''}<strong>${e(item.mainText)}</strong>${item.secondaryText ? `<small>${e(item.secondaryText)}</small>` : ''}</button></li>`).join('')}</ul><p class="place-attribution">${tr(language, 'placeAttribution')}</p>`;
}

export function placeHint(state, config, selected) {
  if (config?.mode !== 'service' || !config.maps) return '';
  const picked = ['origin', 'destination'].filter(f => selected?.[f]);
  return `<p class="place-hint">${picked.length === 2 ? `${icon('check', 15)}${tr(state.language, 'placeSelected')}` : tr(state.language, 'placeHint')}</p>`;
}

export function routeSummary(state) {
  const summary = state.route?.summary, { language } = state;
  if (!summary || !Number.isFinite(summary.totalMinutes)) return '';
  const transfers = summary.transfers ? fill(t(language, 'transfers'), { count: summary.transfers }) : t(language, 'noTransfer');
  const fare = Number.isFinite(summary.fare) ? fill(t(language, 'fare'), { fare: summary.fare.toLocaleString(language === 'zh' ? 'zh-CN' : language) }) : '—';
  return `<section class="panel route-summary"><p><strong>${e(fill(t(language, 'routeSummary'), { minutes: summary.totalMinutes, transfers, fare }))}</strong></p><p class="fine-print">${tr(language, 'routeSource')}</p></section>`;
}

/** 위치 패널에 붙는 이탈 판정 상태. 형상이 없는 구간은 자동 감지를 하지 않는다고 안내한다. */
export function deviationStatus(state) {
  const step = state.route?.steps[state.stepIndex], { language } = state;
  if (!step || step.kind === 'arrive' || ['idle', 'denied', 'unavailable'].includes(state.gps.status)) return '';
  if (!state.deviation && !hasGeometry(step)) return `<p class="deviation-status muted">${tr(language, 'noGeometry')}</p>`;
  const d = state.deviation;
  if (!d) return '';
  const accuracy = state.gps.position?.accuracy;
  let label = d.phase === 'OFF_ROUTE' ? 'confirmed' : d.phase === 'SUSPECT' ? 'suspect' : d.detail === 'origin' ? 'atOrigin' : 'onRoute';
  if (d.uncertain) {
    if (accuracy > 30) label = 'gpsLowAccuracy';
    else if (d.detail === 'walkGap') label = 'walkGap';
    else if (d.detail === 'transitGap') label = 'noGeometry';
    else if (Number.isFinite(d.distance) && Math.abs(d.distance - 70) <= accuracy) label = 'phaseUncertain';
    else label = 'waitingFix';
  }
  const distance = !d.uncertain && Number.isFinite(d.distance) ? ` · ${tr(language, 'distance', { meters: Math.round(d.distance) })}` : '';
  const badge = state.gps.position?.source === 'SIMULATION' ? `<span class="pill sim-badge">${tr(language, 'gpsSimulated')}</span>` : '';
  return `<p class="deviation-status phase-${e(label)}">${badge}${tr(language, label)}${distance}</p>`;
}

/** 이탈 확정 시 한 번 여는 모달. app.js가 렌더 후 showModal()을 호출한다. */
export function deviationDialog(state) {
  const d = state.deviation, { language } = state;
  if (!state.deviationDialog || !d) return '';
  const simulated = state.gps.position?.source === 'SIMULATION';
  return `<dialog id="deviation-dialog" class="deviation-dialog" role="alertdialog" aria-labelledby="deviation-title" aria-describedby="deviation-body">
    <span class="pill ${simulated ? 'sim-badge' : ''}">${tr(language, simulated ? 'gpsSimulated' : 'gpsMeasured')}</span>
    <h2 id="deviation-title">${icon('warning', 24)}${tr(language, 'deviationTitle')}</h2>
    <p id="deviation-body">${Number.isFinite(d.distance) ? tr(language, 'deviationBody', { meters: Math.round(d.distance) }) : ''} ${tr(language, 'deviationUncertainty')}</p>
    <p class="fine-print">${tr(language, 'deviationSafety')}</p>
    ${state.error ? `<p class="place-status error" role="alert">${tr(language, state.error)}</p>` : ''}
    <div class="action-row"><button class="primary" data-action="recover" ${state.busy ? 'disabled' : ''}>${icon('route')}${tr(language, state.busy ? 'searching' : 'deviationReroute')}</button><button class="secondary" data-action="close-deviation">${tr(language, 'deviationClose')}</button></div>
  </dialog>`;
}

export const stationName = (step, language) => localized(step?.to?.name, language);

export function gpsConsentDialog(language) {
  return `<dialog id="gps-consent" class="deviation-dialog gps-consent" aria-labelledby="gps-consent-title" aria-describedby="gps-consent-body">
    <h2 id="gps-consent-title">${icon('locate',22)}${tr(language,'gpsConsentTitle')}</h2>
    <p id="gps-consent-body">${tr(language,'gpsConsentBody')}</p>
    <div class="action-row"><button class="primary" data-action="allow-guidance-gps">${tr(language,'gpsAllow')}</button><button class="secondary" data-action="skip-guidance-gps">${tr(language,'gpsSkip')}</button></div>
  </dialog>`;
}
