import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { distanceToRoute, initialDeviation, measure } from './navigation.ts';
import type { Deviation, Geometry } from './navigation.ts';
import { createPlaceSession, googleStatus, GooglePlacesError, suggestGooglePlaces } from './googlePlaces.ts';
import type { PlaceSession, PlaceSuggestion } from './googlePlaces.ts';
import { LANGUAGES, messagesFor } from './i18n.ts';
import type { ErrorCode, GoogleErrorCode, Language, Messages } from './i18n.ts';
import { normalizeQuery, samePlace as isSamePlace, searchSyntheticPlaces, syntheticPlaces } from './places.ts';
import type { Place } from './places.ts';
import { describeLeg, describeRoute, errorCode } from './routeView.ts';
import { RouteMap } from './RouteMap.tsx';
import { DeviationModal } from './DeviationModal.tsx';
import { useGeolocation } from './geolocation.ts';
import type { LocationFix } from './geolocation.ts';
import type { RouteSearchResponse } from './routeView.ts';
import './style.css';

const SEARCH_DEBOUNCE_MS = 400;
const GOOGLE_AUTO_SEARCH_MIN_CHARS = 2;

type RouteMode = 'ODSAY' | 'SIMULATION';

// 이탈 감지 시험용 가상 경로(/api/simulation). 실제 경로와 섞지 않는다.
type Route = {
  routeId: string;
  source: 'SIMULATION';
  legs: { legId: string; instruction: string; geometry: Geometry | null }[];
};

type SearchResult = { suggestions: PlaceSuggestion[]; places: Place[]; source: 'GOOGLE' | 'SIMULATION'; googleError?: GoogleErrorCode };

const baseName = (name: string) => name.replace(' (가상)', '');
const syntheticNames = syntheticPlaces.map((place) => baseName(place.name)).join(', ');

// Google 결과 이름은 공급자 값 그대로, 가상 장소는 '(가상)' 표시만 선택 언어로 바꾼다.
function placeLabel(place: Place, m: Messages): string {
  if (place.source === 'GPS') return m.currentLocation;
  return place.source === 'SIMULATION' ? `${baseName(place.name)} (${m.virtualTag})` : place.name;
}

async function runSearch(query: string, language: Language, session: PlaceSession): Promise<SearchResult> {
  if (googleStatus() === 'NO_KEY') return { suggestions: [], places: searchSyntheticPlaces(query), source: 'SIMULATION' };
  try {
    return { suggestions: await suggestGooglePlaces(query, language, session), places: [], source: 'GOOGLE' };
  } catch (error) {
    const code = error instanceof GooglePlacesError ? error.code : 'SEARCH_FAILED';
    return { suggestions: [], places: searchSyntheticPlaces(query), source: 'SIMULATION', googleError: code };
  }
}

type PlaceSearchProps = {
  id: string;
  label: string;
  placeholder: string;
  selected: Place | null;
  disabled: boolean;
  language: Language;
  m: Messages;
  onSelect: (place: Place | null) => void;
};

function PlaceSearch({ id, label, placeholder, selected, disabled, language, m, onSelect }: PlaceSearchProps) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<GoogleErrorCode | null>(null);
  const sequence = useRef(0);
  const session = useRef<PlaceSession>(createPlaceSession());

  async function search(text: string) {
    const current = ++sequence.current;
    setSearching(true);
    const next = await runSearch(text, language, session.current);
    if (current !== sequence.current) return; // 늦게 도착한 이전 검색 결과는 무시
    setResult(next);
    setSearching(false);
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
    const minChars = googleStatus() === 'NO_KEY' ? 1 : GOOGLE_AUTO_SEARCH_MIN_CHARS;
    if (normalizeQuery(query).length < minChars) return;
    const timer = setTimeout(() => void search(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="place-search">
      <form onSubmit={(event) => {
        event.preventDefault();
        if (query.trim()) void search(query);
      }}>
        <label htmlFor={id}>{label}</label>
        <div className="row">
          <input id={id} placeholder={placeholder} value={query} disabled={disabled}
            onChange={(event) => {
              sequence.current++;
              setQuery(event.target.value);
              setResult(null);
              setSearching(false);
              setResolveError(null);
              onSelect(null);
            }} required />
          <button disabled={disabled || !query.trim()}>{m.searchButton}</button>
        </div>
      </form>
      {searching && <p role="status">{m.searching}</p>}
      {result?.googleError && <p role="alert">{m.googleFallback(m.googleErrors[result.googleError])}</p>}
      {resolveError && <p role="alert">{m.googleErrors[resolveError]}</p>}
      {result && result.suggestions.length === 0 && result.places.length === 0 && (
        <p role="status">{result.source === 'GOOGLE' ? m.noResultsGoogle : m.noResultsSynthetic(syntheticNames)}</p>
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
                aria-pressed={isSamePlace(selected, place)} onClick={() => onSelect(place)}>{placeLabel(place, m)}</button>
            ))}
          </div>
        </>
      )}
      {result?.source === 'GOOGLE' && searchSyntheticPlaces(query).length > 0 && (
        <div className="synthetic-group">
          <p className="hint">{m.syntheticGroup}</p>
          <div className="row results">
            {searchSyntheticPlaces(query).map((place) => (
              <button key={place.name} type="button" disabled={disabled} className="secondary"
                aria-pressed={isSamePlace(selected, place)} onClick={() => onSelect(place)}>{placeLabel(place, m)}</button>
            ))}
          </div>
        </div>
      )}
      {selected && <p className="selected">{m.selected(placeLabel(selected, m))}{selected.source === 'SIMULATION' && ` · ${m.virtualData}`}</p>}
    </div>
  );
}

async function postJson(path: string, payload: unknown, signal: AbortSignal) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify(payload),
  });
  const body: unknown = await response.json().catch(() => null);
  return { response, body };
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
  const [mode, setMode] = useState<RouteMode>('ODSAY');
  const [plans, setPlans] = useState<RouteSearchResponse | null>(null);
  const [planIndex, setPlanIndex] = useState(0);
  const [route, setRoute] = useState<Route | null>(null);
  const [routeOriginName, setRouteOriginName] = useState<string | null>(null);
  const [routeTarget, setRouteTarget] = useState<Place | null>(null);
  const [deviation, setDeviation] = useState<Deviation>(initialDeviation);
  const [distance, setDistance] = useState<number | null>(null);
  // 마지막으로 이탈 판정에 쓴 위치(GPS 실측 또는 가상 입력). 재탐색 출발점으로 쓴다.
  const [fix, setFix] = useState<LocationFix | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const gps = useGeolocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const request = useRef<AbortController | null>(null);
  const eventId = useRef<string | null>(null);
  const state = useRef(initialDeviation);

  const samePlace = isSamePlace(origin, destination);
  const plan = plans?.routes[planIndex] ?? null;

  useEffect(() => () => request.current?.abort(), []);

  function clearMeasurements() {
    state.current = initialDeviation;
    eventId.current = null;
    setDeviation(initialDeviation);
    setDistance(null);
    setFix(null);
    setModalOpen(false);
  }

  function changeMode(next: RouteMode) {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setMode(next);
    setPlans(null);
    setRoute(null);
    setError(null);
    clearMeasurements();
  }

  async function withRequest(run: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return; // 진행 중 요청이 있으면 중복 실행하지 않음
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      await run(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError('NETWORK');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function searchOdsay(start: Place, target: Place) {
    void withRequest(async (signal) => {
      const { response, body } = await postJson('/api/routes/search', {
        origin: { coordinate: start.coordinate, source: start.source },
        // 백엔드에는 이름·좌표·출처만 보낸다(Google placeId 등은 전송하지 않음).
        destination: { name: target.name, coordinate: target.coordinate, source: target.source },
      }, signal);
      if (signal.aborted) return;
      if (!response.ok) {
        setError(errorCode(response.status, body));
        return; // 실패 시 기존 경로 유지
      }
      setPlans(body as RouteSearchResponse);
      setPlanIndex(0);
      setRouteTarget(target);
      setRouteOriginName(placeLabel(start, m));
    });
  }

  // from이 위치(LocationFix)면 이탈 지점에서의 재탐색이다. 목적지와 언어는 그대로 유지한다.
  function fetchSimulation(target: Place, from: Place | LocationFix) {
    const isPlace = 'name' in from;
    const recovery = !isPlace && route && eventId.current
      ? { previousRouteId: route.routeId, eventId: eventId.current }
      : null;
    void withRequest(async (signal) => {
      const { response, body } = await postJson('/api/simulation/routes/' + (recovery ? 'reroute' : 'search'), {
        origin: isPlace ? from.coordinate : from.coordinate,
        destination: { name: target.name, coordinate: target.coordinate },
        ...recovery,
      }, signal);
      if (signal.aborted) return;
      if (!response.ok) {
        setError(errorCode(response.status, body));
        return;
      }
      setRoute(body as Route);
      setRouteTarget(target);
      setRouteOriginName(isPlace ? placeLabel(from, m) : from.source === 'GPS' ? m.currentLocation : m.deviationOrigin);
      clearMeasurements(); // 새 경로 적용 후 카운터·모달 초기화(실패 시에는 기존 경로·알림 유지)
    });
  }

  const geometry = mode === 'SIMULATION' ? route?.legs[0]?.geometry ?? null : null;

  // 위치 1건을 활성 구간 형상과 비교해 70m 이탈 상태를 갱신한다(외부 API 호출 없음).
  function applyFix(next: LocationFix) {
    if (!geometry) return;
    const measured = distanceToRoute(next.coordinate, geometry);
    const updated = measure(state.current, measured, next.accuracyMeters, next.timestampMs, Date.now());
    if (state.current.phase !== 'OFF_ROUTE' && updated.phase === 'OFF_ROUTE') {
      // 새 이탈 사건: 알림은 eventId당 한 번만
      eventId.current = crypto.randomUUID();
      setModalOpen(true);
      navigator.vibrate?.(300);
    }
    if (updated.phase === 'ON_ROUTE') {
      eventId.current = null;
      setModalOpen(false);
    }
    state.current = updated;
    setDeviation(updated);
    setDistance(measured);
    setFix(next);
  }

  // GPS 위치가 갱신될 때마다 로컬에서만 거리 판정
  useEffect(() => {
    if (gps.fix) applyFix(gps.fix);
  }, [gps.fix, geometry]);

  function simulate(offset: number) {
    if (!geometry || geometry.type !== 'LineString' || gps.tracking) return;
    const [lng, lat] = geometry.coordinates[0];
    applyFix({
      coordinate: { lng: lng - offset / 88000, lat: lat + offset / 111195 },
      accuracyMeters: 5, timestampMs: Date.now(), source: 'SIMULATION',
    });
  }

  function reroute() {
    if (routeTarget && fix) fetchSimulation(routeTarget, fix);
  }

  const position = gps.tracking ? gps.fix : fix?.source === 'SIMULATION' ? fix : null;

  return (
    <main>
      <header>
        <span>{mode === 'ODSAY' ? m.badgeReal : m.badgeSimulation}</span>
        <h1>Seoulution</h1>
        <p>{m.tagline}</p>
      </header>
      <section aria-labelledby="search-heading">
        <h2 id="search-heading">{m.searchHeading}</h2>
        <fieldset className="mode">
          <legend>{m.modeLegend}</legend>
          <label><input type="radio" name="mode" checked={mode === 'ODSAY'} disabled={busy}
            onChange={() => changeMode('ODSAY')} /> {m.modeOdsay}</label>
          <label><input type="radio" name="mode" checked={mode === 'SIMULATION'} disabled={busy}
            onChange={() => changeMode('SIMULATION')} /> {m.modeSimulation}</label>
        </fieldset>
        <PlaceSearch id="origin" label={m.originLabel} placeholder={m.originPlaceholder} selected={origin}
          disabled={busy} language={language} m={m} onSelect={(place) => { setOrigin(place); setError(null); }} />
        <PlaceSearch id="destination" label={m.destinationLabel} placeholder={m.destinationPlaceholder} selected={destination}
          disabled={busy} language={language} m={m} onSelect={(place) => { setDestination(place); setError(null); }} />
        {samePlace && <p role="alert">{m.samePlace}</p>}
        <p>
          <button disabled={busy || !origin || !destination || samePlace}
            onClick={() => {
              if (!origin || !destination) return;
              if (mode === 'ODSAY') searchOdsay(origin, destination);
              else fetchSimulation(destination, origin);
            }}>{m.findRoute}</button>
        </p>
        {(!origin || !destination) && <p className="hint">{m.needBoth}</p>}
      </section>
      <section aria-labelledby="gps-heading">
        <h2 id="gps-heading">{m.gpsHeading}</h2>
        <p className="hint">{m.gpsNotice}</p>
        <div className="row">
          {gps.tracking
            ? <button type="button" className="secondary" onClick={gps.stop}>{m.gpsStop}</button>
            : <button type="button" disabled={gps.status === 'UNSUPPORTED'} onClick={gps.start}>{m.gpsStart}</button>}
          {gps.fix && (
            <button type="button" className="secondary" disabled={busy}
              onClick={() => { setOrigin({ name: m.currentLocation, coordinate: gps.fix!.coordinate, source: 'GPS' }); setError(null); }}>
              {m.useAsOrigin}
            </button>
          )}
        </div>
        <p role="status">
          <span className="badge">{m.sourceGps}</span> {m.gpsStatus[gps.status]}
          {gps.fix && ` · ${m.gpsAccuracy(gps.fix.accuracyMeters)}`}
        </p>
        {gps.fix && gps.fix.accuracyMeters > 30 && <p className="hint">{m.gpsLowAccuracy}</p>}
        {gps.fix && mode === 'ODSAY' && <p className="hint">{m.gpsNoDetection}</p>}
      </section>
      <RouteMap origin={origin} destination={destination} language={language} m={m} placeLabel={mapPlaceLabel}
        position={position} routeLine={geometry} />
      {error && <p role="alert">{m.errors[error]}</p>}
      {busy && <p role="status">{m.loadingRoute}</p>}
      {mode === 'ODSAY' && plans && plan && (
        <section aria-labelledby="plan-heading">
          <h2 id="plan-heading">{routeOriginName ?? m.deviationOrigin} → {routeTarget && placeLabel(routeTarget, m)}</h2>
          <p className="hint">{m.sortRule}</p>
          {plans.routes.length > 1 && (
            <div className="row results" role="group" aria-label={m.candidates}>
              {plans.routes.map((candidate, index) => (
                <button key={candidate.routeId} type="button" className="secondary" aria-pressed={index === planIndex}
                  onClick={() => setPlanIndex(index)}>{m.candidate(index + 1, describeRoute(candidate, m, language))}</button>
              ))}
            </div>
          )}
          <p className="summary">{describeRoute(plan, m, language)}</p>
          <ol>{plan.legs.map((leg) => <li key={leg.legId}>{describeLeg(leg, m)}</li>)}</ol>
          <p className="hint">{m.geometryNotice}</p>
          <p className="attribution">{m.routeAttribution}</p>
        </section>
      )}
      {mode === 'SIMULATION' && route && (
        <section aria-labelledby="route-heading">
          <h2 id="route-heading">{m.simulationHeading(routeOriginName ?? m.deviationOrigin, routeTarget ? placeLabel(routeTarget, m) : '')}</h2>
          <ol>{route.legs.map((leg) => <li key={leg.legId}>{leg.legId === 'demo-walk' ? m.simulationWalk : leg.instruction}</li>)}</ol>
          {route.legs[0]?.geometry ? (
            <>
              {gps.tracking ? <p className="hint">{m.virtualDisabled}</p> : (
                <>
                  <p>{m.deviationHelp}</p>
                  <div className="row">
                    <button disabled={busy} className="secondary" onClick={() => simulate(120)}>{m.offRouteInput}</button>
                    <button disabled={busy} className="secondary" onClick={() => simulate(0)}>{m.onRouteInput}</button>
                  </div>
                </>
              )}
              <p role="status">
                {fix && <span className="badge">{fix.source === 'GPS' ? m.sourceGps : m.sourceVirtual}</span>}{' '}
                {deviation.phase === 'SUSPECT' ? m.phaseSuspect :
                  deviation.phase === 'OFF_ROUTE' ? m.phaseOffRoute :
                  fix && deviation.uncertain ? m.phaseUncertain :
                  distance === null ? m.waitingFix : m.onRoute}
                {distance !== null && ' · ' + Math.round(distance) + ' m'}
              </p>
              {deviation.phase === 'OFF_ROUTE' && fix && !modalOpen && (
                <button disabled={busy} onClick={reroute}>{m.modalReroute}</button>
              )}
            </>
          ) : <p>{m.noGeometry}</p>}
        </section>
      )}
      {modalOpen && deviation.phase === 'OFF_ROUTE' && distance !== null && (
        <DeviationModal m={m} distance={distance} source={fix?.source ?? 'GPS'} busy={busy}
          error={error ? m.errors[error] : null} onReroute={reroute} onClose={() => setModalOpen(false)} />
      )}
      <footer>
        <p>{m.footerPlaces(googleStatus() !== 'NO_KEY')} · {m.footerRoute(mode === 'ODSAY')} · {m.footerLocation(position?.source ?? null)}</p>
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
