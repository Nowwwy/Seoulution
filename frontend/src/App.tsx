import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { assessPosition, initialDeviation, measure } from './navigation.ts';
import type { Deviation } from './navigation.ts';
import { createPlaceSession, googleStatus, GooglePlacesError, suggestGooglePlaces } from './googlePlaces.ts';
import type { PlaceSession, PlaceSuggestion } from './googlePlaces.ts';
import { LANGUAGES, messagesFor } from './i18n.ts';
import type { ErrorCode, GoogleErrorCode, Language, Messages } from './i18n.ts';
import { normalizeQuery, samePlace as isSamePlace } from './places.ts';
import type { Place } from './places.ts';
import { describeLeg, describeRoute, errorCode, mapLines } from './routeView.ts';
import { navigationRequest } from './navigationApi.ts';
import { RouteMap } from './RouteMap.tsx';
import { DeviationModal } from './DeviationModal.tsx';
import { REROUTE_FIX_MAX_AGE_MS, useGeolocation } from './geolocation.ts';
import type { LocationFix } from './geolocation.ts';
import type { RouteSearchResponse } from './routeView.ts';
import './style.css';

const SEARCH_DEBOUNCE_MS = 550;
const GOOGLE_AUTO_SEARCH_MIN_CHARS = 2;

type SearchResult = { suggestions: PlaceSuggestion[]; places: Place[]; error?: ErrorCode };

function placeLabel(place: Place, m: Messages): string {
  return place.source === 'GPS' ? m.currentLocation : place.name;
}

async function runSearch(query: string, language: Language, session: PlaceSession, googleEnabled: boolean, submitted: boolean, signal: AbortSignal): Promise<SearchResult> {
  async function lookup(url: string) {
    const {status, body} = await navigationRequest(url, {}, signal);
    const places = (body as {places?: Place[]} | null)?.places;
    if (status === 200 && Array.isArray(places)) return {places, error: undefined};
    return {places: [] as Place[], error: errorCode(status, body)};
  }
  const params = new URLSearchParams({q: query.trim(), lang: language});
  const google = googleEnabled && googleStatus() !== 'NO_KEY'
    ? suggestGooglePlaces(query, language, session).catch(() => []) : [];
  const [stations, suggestions, addresses] = await Promise.all([
    lookup('/api/routes/stations?' + params), google,
    submitted && !googleEnabled ? lookup('/api/places/search?' + params) : {places: [], error: undefined},
  ]);
  const places = [...stations.places, ...addresses.places];
  return {suggestions, places, error: places.length || suggestions.length ? undefined : stations.error ?? addresses.error};

}

type PlaceSearchProps = {
  googleEnabled: boolean;
  id: string;
  label: string;
  placeholder: string;
  selected: Place | null;
  disabled: boolean;
  language: Language;
  m: Messages;
  onSelect: (place: Place | null) => void;
};

function PlaceSearch({ googleEnabled, id, label, placeholder, selected, disabled, language, m, onSelect }: PlaceSearchProps) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<GoogleErrorCode | null>(null);
  const sequence = useRef(0);
  const lookup = useRef<AbortController | null>(null);
  useEffect(() => () => lookup.current?.abort(), []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const session = useRef<PlaceSession>(createPlaceSession());
  useEffect(() => {
    if (selected) {
      lookup.current?.abort();
      sequence.current++;
      setQuery(placeLabel(selected, m)); setResult(null); setSearching(false);
    }
  }, [selected, m]);

  async function search(text: string, submitted = false) {
    if (timer.current) clearTimeout(timer.current);
    const current = ++sequence.current;
    setSearching(true);
    lookup.current?.abort();
    const controller = new AbortController();
    lookup.current = controller;
    try {
      const next = await runSearch(text, language, session.current, googleEnabled, submitted, controller.signal);
      if (!controller.signal.aborted && current === sequence.current) setResult(next);
    } catch {
      if (!controller.signal.aborted && current === sequence.current) setResult({places: [], suggestions: [], error: 'NETWORK'});
    } finally {
      if (!controller.signal.aborted && current === sequence.current) setSearching(false);
    }
  }

  // 자동완성 후보를 고르면 그 1건만 좌표를 조회한다. 조회가 끝나면 새 자동완성 세션을 시작한다.
  async function choose(suggestion: PlaceSuggestion) {
    if (resolving) return;
    const current = sequence.current;
    setResolving(true);
    setResolveError(null);
    try {
      const place = await suggestion.resolve();
      if (current === sequence.current) onSelect(place);
    } catch (error) {
      if (current === sequence.current) setResolveError(error instanceof GooglePlacesError ? error.code : 'SEARCH_FAILED');
    } finally {
      session.current = createPlaceSession();
      setResolving(false);
    }
  }

  useEffect(() => {
    const minChars = GOOGLE_AUTO_SEARCH_MIN_CHARS;
    if (selected || normalizeQuery(query).length < minChars) return;
    timer.current = setTimeout(() => void search(query), SEARCH_DEBOUNCE_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [query, selected, googleEnabled]);

  return (
    <div className="place-search">
      <form onSubmit={(event) => {
        event.preventDefault();
        if (query.trim().length >= 2) void search(query, true);
      }}>
        <label htmlFor={id}>{label}</label>
        <div className="row">
          <input id={id} placeholder={placeholder} value={query} disabled={disabled}
            onChange={(event) => {
              lookup.current?.abort();
              sequence.current++;
              setQuery(event.target.value);
              setResult(null);
              setSearching(false);
              setResolveError(null);
              onSelect(null);
            }} required />
          <button disabled={disabled || query.trim().length < 2}>{m.searchButton}</button>
        </div>
      </form>
      {searching && <p role="status">{m.searching}</p>}
      {result?.error && <p role="alert">{m.errors[result.error]}</p>}
      {resolveError && <p role="alert">{m.googleErrors[resolveError]}</p>}
      {result && !result.error && result.suggestions.length === 0 && result.places.length === 0 && (
        <p role="status">{m.noStations}</p>
      )}
      {result && result.suggestions.length > 0 && (
        <>
          <div className="row results">
            {result.suggestions.map((suggestion) => (
              <button key={suggestion.placeId} type="button" disabled={disabled || resolving} className="secondary suggestion"
                aria-pressed={selected?.placeId === suggestion.placeId} onClick={() => void choose(suggestion)}>
                {suggestion.mainText}
                {(suggestion.station || suggestion.secondaryText) && (
                  <small>{[suggestion.station ? m.stationTag : null, suggestion.secondaryText].filter(Boolean).join(' · ')}</small>
                )}
              </button>
            ))}
          </div>
          <p className="attribution">Google Maps</p>
        </>
      )}
      {result && result.places.length > 0 && (
        <>
          <div className="row results">
            {result.places.map((place) => (
              <button key={place.placeId ?? place.name} type="button" disabled={disabled} className="secondary"
                aria-pressed={isSamePlace(selected, place)} onClick={() => onSelect(place)}>{placeLabel(place, m)} {place.detail && <small>{place.detail}</small>}</button>
            ))}
          </div>
        </>
      )}
      {result?.places.some(place => place.source === 'OSM') && <p className="attribution"><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · Photon</p>}
      {selected && <p className="selected">{m.selected(placeLabel(selected, m))}</p>}
    </div>
  );
}

function LanguageSelect({ onConfirm }: { onConfirm: (language: Language) => void }) {
  const [choice, setChoice] = useState<Language | null>(null);
  return (
    <main className="language-select">
      <header>
        <h1>Seoulution</h1>
        {/* 언어를 고르기 전이므로 네 언어로 함께 안내한다 */}
        <p lang="ko">언어를 선택하세요</p>
        <p lang="en">Choose your language</p>
        <p lang="ja">言語を選択してください</p>
        <p lang="zh-CN">请选择语言</p>
      </header>
      <section aria-label="Language / 언어">
        <div className="language-options" role="group" aria-label="Language / 언어 / 言語 / 语言">
          {LANGUAGES.map(({ code, label }) => (
            <button key={code} type="button" lang={code} className="secondary" aria-pressed={choice === code}
              onClick={() => setChoice(code)}>{label}</button>
          ))}
        </div>
        <p>
          <button type="button" disabled={choice === null} lang={choice ?? undefined}
            onClick={() => { if (choice) onConfirm(choice); }}>
            {choice ? messagesFor(choice).continueButton : '계속 · Continue · 続ける · 继续'}
          </button>
        </p>
      </section>
    </main>
  );
}

function Root() {
  // 선택 언어는 경로 응답과 별개로 앱 수준에서만 관리한다.
  const [language, setLanguage] = useState<Language | null>(null);
  if (language === null) {
    return <LanguageSelect onConfirm={(code) => {
      document.documentElement.lang = code;
      setLanguage(code);
    }} />;
  }
  return <App language={language} />;
}

function App({ language }: { language: Language }) {
  const m = messagesFor(language);
  const mapPlaceLabel = useCallback((place: Place) => placeLabel(place, m), [m]);
  const [origin, setOrigin] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  useEffect(() => {
    void fetch('/api/health').then(r => r.json()).then(h => setGoogleEnabled(h.compliance?.googleCoordinatesToOdsay === true)).catch(() => {});
  }, []);
  const [plans, setPlans] = useState<RouteSearchResponse | null>(null);
  const [planIndex, setPlanIndex] = useState(0);
  const [routeOrigin, setRouteOrigin] = useState<Place | null>(null);
  const [routeOriginName, setRouteOriginName] = useState<string | null>(null);
  const [routeTarget, setRouteTarget] = useState<Place | null>(null);
  const [deviation, setDeviation] = useState<Deviation>(initialDeviation);
  const [distance, setDistance] = useState<number | null>(null);
  // 마지막으로 이탈 판정에 쓴 위치(GPS 실측 또는 가상 입력). 재탐색 출발점으로 쓴다.
  const [fix, setFix] = useState<LocationFix | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [autoPending, setAutoPending] = useState(false);
  const autoArmed = useRef(true);
  const latestReroute = useRef<() => void>(() => {});
  const gps = useGeolocation();
  const [busy, setBusy] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [rerouteError, setRerouteError] = useState<ErrorCode | null>(null);
  const request = useRef<{controller: AbortController; recovery: boolean} | null>(null);
  const eventId = useRef<string | null>(null);
  const state = useRef(initialDeviation);

  const samePlace = isSamePlace(origin, destination);
  const plan = plans?.routes[planIndex] ?? null;

  useEffect(() => () => request.current?.controller.abort(), []);

  const cancelRecovery = useCallback(() => {
    setAutoPending(false);
    setRerouteError(null);
    if (request.current?.recovery) {
      request.current.controller.abort();
      request.current = null;
      setBusy(false);
    }
  }, []);

  function clearMeasurements(skipThrough: number | null = null) {
    state.current = { ...initialDeviation, seenAt: skipThrough };
    eventId.current = null;
    setDeviation(state.current);
    setDistance(null);
    setRerouteError(null);
    setFix(null);
    setModalOpen(false);
    setAutoPending(false);
  }

  async function withRequest(recovery: boolean, run: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return; // 진행 중 요청이 있으면 중복 실행하지 않음
    const controller = new AbortController();
    request.current = {controller, recovery};
    setBusy(true);
    setReconnecting(false);
    setError(null);
    setRerouteError(null);
    try {
      await run(controller.signal);
    } catch {
      if (!controller.signal.aborted) (recovery ? setRerouteError : setError)('NETWORK');
    } finally {
      if (request.current?.controller === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function searchOdsay(start: Place, target: Place, recovery?: {previousRouteId: string; eventId: string}) {
    void withRequest(!!recovery, async (signal) => {
      const payload = {
        ...recovery,
        origin: { coordinate: start.coordinate, source: start.source },
        // 백엔드에는 이름·좌표·출처만 보낸다(Google placeId 등은 전송하지 않음).
        destination: { name: target.name, coordinate: target.coordinate, source: target.source },
      };
      const { status, body } = await navigationRequest(recovery ? '/api/routes/reroute' : '/api/routes/search', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload),
      }, signal, () => setReconnecting(true));
      if (signal.aborted) return;
      const candidates = (body as RouteSearchResponse | null)?.routes;
      if (status !== 200 || !Array.isArray(candidates) || !candidates.length) {
        (recovery ? setRerouteError : setError)(errorCode(status, body));
        return; // 실패 시 기존 경로 유지
      }
      // The accepted reroute fix is the origin of the new route. Re-evaluate it even when stationary.
      clearMeasurements(recovery && state.current.seenAt !== fix?.timestampMs ? state.current.seenAt : null);
      autoArmed.current = !recovery;
      setRouteOrigin(start);
      setOrigin(start);
      setPlans(body as RouteSearchResponse);
      setPlanIndex(0);
      setRouteTarget(target);
      setRouteOriginName(placeLabel(start, m));
    });
  }

  const lines = useMemo(() => mapLines(plan), [plan]);
  const assessment = useMemo(() => plan && gps.fix
    ? assessPosition(gps.fix.coordinate, plan, gps.fix.accuracyMeters) : null, [plan, gps.fix]);
  useEffect(() => {
    const next = gps.fix;
    if (!gps.tracking) {
      cancelRecovery();
      clearMeasurements();
      autoArmed.current = true;
      return;
    }
    if (!plan) return;
    if (!next) {
      state.current = {...state.current, uncertain: true, count: 0};
      setDeviation(state.current);
      return;
    }
    const measured = assessment?.distance ?? null;
    const previous = state.current;
    const firstAtOrigin = assessment?.detail === 'origin' && previous.acceptedAt === null && previous.uncertain;
    const updated = measure(firstAtOrigin ? initialDeviation : previous, measured, next.accuracyMeters, next.timestampMs, Date.now());
    if (updated === previous) return;
    if (previous.phase !== 'OFF_ROUTE' && updated.phase === 'OFF_ROUTE') {
      eventId.current = globalThis.crypto?.randomUUID?.() ?? String(next.timestampMs);
      setAutoPending(autoArmed.current);
      setModalOpen(true);
      navigator.vibrate?.(300);
    }
    if (updated.phase === 'ON_ROUTE') {
      if (previous.phase === 'OFF_ROUTE') cancelRecovery();
      if (!updated.uncertain) autoArmed.current = true;
      setAutoPending(false);
      eventId.current = null;
      setModalOpen(false);
    }
    state.current = updated;
    setDeviation(updated);
    if (!updated.uncertain) { setDistance(measured); setFix(next); }
  }, [gps.fix, gps.tracking, plan, assessment, cancelRecovery]);

  function reroute() {
    if (!routeTarget || !plan || !fix || !gps.fix || !eventId.current || !gps.tracking || deviation.uncertain) return;
    setAutoPending(false);
    autoArmed.current = false;
    if (Date.now() - fix.timestampMs > REROUTE_FIX_MAX_AGE_MS) { setRerouteError('STALE_GPS'); return; }
    searchOdsay({name: m.currentLocation, coordinate: fix.coordinate, source: 'GPS'}, routeTarget,
      {previousRouteId: plan.routeId, eventId: eventId.current});
  }

  useEffect(() => { latestReroute.current = reroute; });
  useEffect(() => {
    if (!autoPending || !modalOpen || busy || deviation.uncertain || deviation.phase !== 'OFF_ROUTE') return;
    const timer = setTimeout(() => latestReroute.current(), 5000);
    return () => clearTimeout(timer);
  }, [autoPending, modalOpen, busy, deviation.uncertain, deviation.phase]);

  function editPlace(set: (place: Place | null) => void, place: Place | null) {
    cancelRecovery(); set(place); setError(null); setPlans(null); setRouteOrigin(null); setRouteTarget(null); clearMeasurements();
  }

  let trackingLabel = m.waitingFix;
  if (gps.tracking && gps.fix) {
    if (!deviation.uncertain) {
      trackingLabel = deviation.phase === 'SUSPECT' ? m.phaseSuspect : deviation.phase === 'OFF_ROUTE' ? m.phaseOffRoute
        : assessment?.detail === 'origin' ? m.atOrigin : m.onRoute;
    } else if (gps.fix.accuracyMeters > 30) trackingLabel = m.gpsLowAccuracy;
    else if (assessment?.detail === 'walkGap') trackingLabel = m.walkGap;
    else if (assessment?.distance == null) trackingLabel = m.noGeometry;
    else if (Math.abs(assessment.distance - 70) <= gps.fix.accuracyMeters) trackingLabel = m.phaseUncertain;
    else trackingLabel = m.waitingFix;
  }

  return (
    <main>
      <header>
        <span>{m.badgeReal}</span>
        <h1>Seoulution</h1>
        <p>{m.tagline}</p>
      </header>
      <section aria-labelledby="search-heading">
        <h2 id="search-heading">{m.searchHeading}</h2>
        <PlaceSearch googleEnabled={googleEnabled} id="origin" label={m.originLabel} placeholder={m.originPlaceholder} selected={origin}
          disabled={busy} language={language} m={m} onSelect={(place) => editPlace(setOrigin, place)} />
        <PlaceSearch googleEnabled={googleEnabled} id="destination" label={m.destinationLabel} placeholder={m.destinationPlaceholder} selected={destination}
          disabled={busy} language={language} m={m} onSelect={(place) => editPlace(setDestination, place)} />
        {samePlace && <p role="alert">{m.samePlace}</p>}
        <p>
          <button disabled={busy || !origin || !destination || samePlace}
            onClick={() => {
              if (!origin || !destination) return;
              searchOdsay(origin, destination);
            }}>{m.findRoute}</button>
        </p>
        {(!origin || !destination) && <p className="hint">{m.needBoth}</p>}
      </section>
      <section aria-labelledby="gps-heading">
        <h2 id="gps-heading">{m.gpsHeading}</h2>
        <p className="hint">{m.gpsNotice}</p>
        <div className="row">
          {gps.tracking
            ? <button type="button" className="secondary" onClick={() => { cancelRecovery(); gps.stop(); clearMeasurements(); }}>{m.gpsStop}</button>
            : <button type="button" disabled={!window.isSecureContext || gps.status === 'UNSUPPORTED'} onClick={gps.start}>{m.gpsStart}</button>}
          {gps.fix && (
            <button type="button" className="secondary" disabled={busy}
              onClick={() => { editPlace(setOrigin, { name: m.currentLocation, coordinate: gps.fix!.coordinate, source: 'GPS' }); }}>
              {m.useAsOrigin}
            </button>
          )}
        </div>
        <p role="status">
          {gps.fix && <span className="badge">{m.sourceGps}</span>} {window.isSecureContext ? m.gpsStatus[gps.status] : m.secureGps}
          {gps.fix && ` · ${m.gpsAccuracy(gps.fix.accuracyMeters)}`}
        </p>
        {gps.fix && gps.fix.accuracyMeters > 30 && <p className="hint">{m.gpsLowAccuracy}</p>}
        {!window.isSecureContext && !/Android|iPhone|iPad/i.test(navigator.userAgent) &&
          <a href={`http://localhost:${window.location.port || '4210'}/`}>{m.laptopGpsLink}</a>}
      </section>
      <RouteMap origin={routeOrigin ?? origin} destination={routeTarget ?? destination} language={language} m={m} placeLabel={mapPlaceLabel}
        position={gps.fix} lines={lines} />
      {error && <p role="alert">{m.errors[error]}</p>}
      {busy && !modalOpen && <p role="status">{reconnecting ? m.reconnecting : m.loadingRoute}</p>}
      {plans && plan && (
        <section aria-labelledby="plan-heading">
          <h2 id="plan-heading">{routeOriginName ?? m.deviationOrigin} → {routeTarget && placeLabel(routeTarget, m)}</h2>
          <p className="hint">{m.sortRule}</p>
          {plans.routes.length > 1 && (
            <div className="row results" role="group" aria-label={m.candidates}>
              {plans.routes.map((candidate, index) => (
                <button key={candidate.routeId} type="button" className="secondary" aria-pressed={index === planIndex}
                  onClick={() => { if (index !== planIndex) { cancelRecovery(); autoArmed.current = true; clearMeasurements(); setPlanIndex(index); } }}>{m.candidate(index + 1, describeRoute(candidate, m, language))}</button>
              ))}
            </div>
          )}
          <p className="summary">{describeRoute(plan, m, language)}</p>
          <ol>{plan.legs.map((leg) => <li key={leg.legId}>{describeLeg(leg, m)}</li>)}</ol>
          <p className="hint">{m.geometryNotice}</p>
          <p className="attribution">{m.routeAttribution}</p>
        </section>
      )}
      {plan && <section aria-live="polite">
        <p>{trackingLabel}
          {gps.tracking && !deviation.uncertain && distance !== null && ` · ${Math.round(distance)} m`}</p>
        {deviation.phase === 'OFF_ROUTE' && !modalOpen &&
          <button disabled={busy || deviation.uncertain} onClick={() => { setModalOpen(true); reroute(); }}>{m.modalReroute}</button>}
      </section>}
      {modalOpen && deviation.phase === 'OFF_ROUTE' && distance !== null && (
        <DeviationModal m={m} distance={distance} source={fix?.source ?? 'GPS'} busy={busy} reconnecting={reconnecting} uncertain={deviation.uncertain} uncertaintyLabel={trackingLabel} autoPending={autoPending}
          error={rerouteError ? m.errors[rerouteError] : null} onReroute={reroute} onClose={() => { cancelRecovery(); setModalOpen(false); }} />
      )}
      <footer>
        <p>{m.footerPlaces(googleEnabled)} · {m.footerRoute(true)} · {m.footerLocation(gps.fix?.source ?? null)}</p>
        <p>
          <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">{m.termsLink}</a>
          {' · '}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">{m.privacyLink}</a>
        </p>
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
