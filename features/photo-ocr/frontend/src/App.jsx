import { progressLeg } from './lib/itinerary.js';
// Seoulution screen. Draws server state and sends user actions. Nothing important lives only in the
// browser: boarding state and language are saved on the server, so a refresh or recovery keeps them.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api, journeyPath, storage } from './api.js';
import { LANGS, translator, errorWording, both } from './i18n.js';
import { currentLocation, destinationLink, meters, photoData, preCard, samplePhoto } from './lib/geo.js';
import { monitorLeg, inArea } from './lib/monitor.js';
import { walkTarget } from './lib/itinerary.js';
import { useJourneyProgress } from './lib/progress.js';
import { readStopQr } from './lib/stopQr.js';
import { walkRoute } from './lib/walking.js';
import MapView from './components/MapView.jsx';
import JourneyLayout from './components/JourneyLayout.jsx';
import PlacePicker from './components/PlacePicker.jsx';
import {ExploreSearch,ExploreDetails} from './components/Explore.jsx';
import { activePhase, routeColor, stopsFor } from './lib/journey.js';
import Guide, { RouteOptions } from './components/Guide.jsx';
import KoreanCardDialog from './components/KoreanCardDialog.jsx';

const TRIP_KEY = 'live-journey';
const LANG_KEY = 'service-language';
const LOCATION_KEY = 'test-location';
function savedTestPoint() {
  try {
    const p = JSON.parse(storage.get(LOCATION_KEY));
    return inArea(p) && typeof p.name === 'string' ? p : null;
  } catch { return null; }
}
const LANG_NAMES = { ko: '한국어', en: 'English', ja: '日本語', zh: '简体中文' };
// Actions that keep the step's screen state (search results, open panels).
const KEEPS_SCREEN = new Set(['check', 'confirm-photo', 'language']);
const freshUi = prev => ({
  candidates: undefined, answer: null, here: prev?.here ?? null, focus: null, resumed: false, trains: prev?.trains ?? [],
  mockOutcome: prev?.mockOutcome ?? 'reverse',
});
const initialLang = () => { const saved = storage.get(LANG_KEY); return LANGS.includes(saved) ? saved : 'ko'; };
const without = (object, key) => { const copy = { ...object }; delete copy[key]; return copy; };

function Primary({ label, onClick, disabled }) {
  return <button type="button" className="primary primary-action" onClick={onClick} disabled={disabled}><span>{label}</span><span className="ui-icon icon-arrow" aria-hidden="true" /></button>;
}

export default function App() {
  const [lang, setLang] = useState(initialLang);
  const t = useMemo(() => translator(() => lang), [lang]);
  const [entered, setEntered] = useState(() => storage.get('language-selected') === '1');
  const [homeFix, setHomeFix] = useState(null);
  const [locating, setLocating] = useState(false);
  const [capabilities, setCapabilities] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [trip, setTrip] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [routeFormOpen,setRouteFormOpen]=useState(false);
  const [explore,setExplore]=useState({query:'',results:null,selected:null});
  const browsing=!trip && !routeFormOpen;
  const [inputs, setInputs] = useState({});
  const [picked, setPicked] = useState({});
  const [results, setResults] = useState({});
  const [pickField, setPickField] = useState(null);
  const [pinPlace,setPinPlace]=useState(null);
  const [toolChoice,setToolChoice]=useState(null);
  const cameraInput=useRef(null);
  const sheetRef=useRef(null);
  const [testPoint, setTestPoint] = useState(savedTestPoint);
  const [streetRoute, setStreetRoute] = useState(null);
  const [replanOpen, setReplanOpen] = useState(false);
  const [nearby, setNearby] = useState(null);
  const [ui, setUi] = useState(() => freshUi());
  const [monitorEpoch,setMonitorEpoch] = useState(0);
  const preview = 0;
  const [gps, setGps] = useState({ active: false, state: '', point: null });
  const [geometry, setGeometry] = useState({ key: '', lines: [], unavailable: false });
  const [card, setCard] = useState(null);
  const [focusTick, setFocusTick] = useState(0);

  const tripRef = useRef(trip);
  tripRef.current = trip;
  const queryRef = useRef({});
  const busyRef = useRef(false);
  const focusNext = useRef(null);
  const watch = useRef({ id: undefined, token: null });


  // Move keyboard focus after each change, like the original screen did.
  useLayoutEffect(() => {
    const target = focusNext.current;
    if (!target || busy) return;
    focusNext.current = null;
    const selectors = [].concat(typeof target === 'function' ? target() : target);
    for (const selector of selectors) {
      const node = selector && document.querySelector(selector);
      if (node) {
        node.focus();
        if (selector === '.trip-meter') {
          window.scrollTo(0,0);
          document.querySelector('.planner')?.scrollTo(0,0);
        }
        break;
      }
    }
  });

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
  }, [lang]);

  // Start-up: capabilities, then the saved journey (if any). The server's language wins after a refresh.
  useEffect(() => {
    (async () => {
      try {
        const status = await api('/api/status');
        // Prepared sign photos (plan p.9) for when a live shot is not possible. Optional: failure hides the list.
        const signs = status.photo ? await api('/api/signs').then(r => r.signs, () => []) : [];
        setCapabilities({ ...status, signs });
        if (status.mockPhoto) setUi(u => ({ ...u, mockOutcome: status.mockPhoto }));
        const id = storage.get(TRIP_KEY);
        const target = destinationLink(window.location.search);
        if (!id && target) {
          setRouteFormOpen(true);
          setInputs({ destination: target.name });
          if (target.place) setPicked({ destination: target.place });
          if (LANGS.includes(target.lang)) { setLang(target.lang); storage.set(LANG_KEY, target.lang); }
        }
        if (id && status.configured) {
          const saved = await api('/api/journeys/' + encodeURIComponent(id));
          setTrip(saved);
          if (saved.options) {setRouteFormOpen(true); setPicked({origin:saved.origin,destination:saved.destination}); setInputs({origin:saved.origin.name,destination:saved.destination.name});}
          if (LANGS.includes(saved.lang)) { setLang(saved.lang); storage.set(LANG_KEY, saved.lang); }
        }
      } catch (error) {
        if (error.status === 404) { storage.remove(TRIP_KEY); setNotice('expired'); } else setNotice('provider');
      } finally {
        setLoaded(true);
      }
    })();
    return () => stopMonitoring();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!entered || !loaded || testPoint || trip || !window.isSecureContext || !navigator.geolocation) return;
    let live = true;
    setLocating(true);
    currentLocation(t('currentName')).then(point => {
      if (live && inArea(point)) setHomeFix(point);
    }, () => {}).finally(() => { if (live) setLocating(false); });
    return () => { live = false; };
  }, [entered, loaded, Boolean(trip), Boolean(testPoint)]);

  function stopMonitoring() {
    watch.current.token?.stop();
    watch.current = { id: undefined, token: null };
    setGps({ active: false, state: '', point: null });
  }

  function changeTestPoint(point) {
    setPinPlace(null);
    const tracker = watch.current.token;
    if (!point || !tracker?.simulated) stopMonitoring();
    setTestPoint(point);
    setUi(u => ({ ...u, here: null, focus: null, answer: null }));
    setNearby(null);
    setNotice('');
    if (point) {
      storage.set(LOCATION_KEY, JSON.stringify(point));
      if (tracker?.simulated) tracker.sample(point);
      if (!browsing && !trip && (!picked.origin || picked.origin.simulated)) {
        pickerHandlers('origin').onChoose({ ...point, simulated: true });
      }
    } else {
      storage.remove(LOCATION_KEY);
      if (picked.origin?.simulated) pickerHandlers('origin').onQuery('');
    }
  }

  function chooseTestOnMap() {
    setPinPlace(null);
    setPickField('testLocation');
    document.querySelector('.map-pane')?.scrollIntoView({ block: 'start' });
  }

  function clearTrip() {
    setRouteFormOpen(false);
    setPinPlace(null);
    setExplore({query:'',results:null,selected:null});
    setPickField(null);
    stopMonitoring();
    setTrip(null);
    setNearby(null);
    setReplanOpen(false);
    setResults({});
    setInputs({});
    setPicked({});
    setUi(u => ({ ...freshUi(u), here: null }));
    storage.remove(TRIP_KEY);
  }

  async function run(work, focusTarget) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice('');
    let failed = '';
    try {
      return await work();
    } catch (error) {
      failed = errorWording[error.message] ?? error.message;
      const current = tripRef.current;
      if (error.status === 404 && current) { clearTrip(); failed = 'expired'; }
      if (error.status === 409 && current) {
        try {
          const latest = await api(journeyPath(current));
          setTrip(latest); setLang(latest.lang); storage.set(LANG_KEY, latest.lang); setUi(u => freshUi(u));
        }
        catch (latest) { if (latest.status === 404) { clearTrip(); failed = 'expired'; } }
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
      setNotice(failed);
      focusNext.current = failed ? '#status' : focusTarget;
    }
  }

  /** Send a journey action. Returns the server's new journey so a follow-up call can use its revision. */
  async function update(action, extra = {}, base = tripRef.current) {
    const next = await api(journeyPath(base), { action, rev: base.rev, ...extra });
    setTrip(next);
    tripRef.current = next;
    if (KEEPS_SCREEN.has(action)) {
      if (action === 'check' || action === 'confirm-photo') setUi(u => ({ ...u, candidates: next.result?.next === 'clarify' ? null : undefined, answer: null, photoFallback:false }));
      return next;
    }
    if (action !== 'stage' || base.aboard !== next.aboard) stopMonitoring();
    if (action === 'alight' || action === 'reroute') {
      storage.set('route-revision:'+next.id,String(next.rev));
      setMonitorEpoch(value=>value+1);
    }
    setNearby(null);
    setReplanOpen(false);
    setPicked({});
    setResults({});
    setInputs({});
    const keepHere = action === 'stage' && base.index === next.index;
    setUi(u => ({ ...freshUi(u), here: keepHere ? u.here : null, resumed: action === 'alight' || action === 'reroute' }));
    return next;
  }

  // The clarify loop asks the server for verified neighbours as soon as it is shown.
  useEffect(() => {
    if (!trip || busy || Array.isArray(ui.candidates)) return;
    if (ui.candidates !== null && trip.result?.next !== 'clarify') return;
    let active = true;
    api(journeyPath(trip), { action: 'clarify', rev: trip.rev })
      .then(({ candidates }) => {
        if (!active) return;
        focusNext.current = '.clarify button';
        setUi(u => ({ ...u, candidates }));
      }).catch(() => {
        if (!active) return;
        setNotice('provider');
        setUi(u => ({ ...u, candidates: [] }));
      });
    return () => { active = false; };
  }, [trip, ui.candidates, busy]);

  // Route geometry for the map (the previewed option, or the chosen route).
  const plan = trip?.options?.[preview] ?? trip?.route;
  const geometryKey = plan ? JSON.stringify([trip.id, plan.mapObject, plan.steps.map(s=>[s.from,s.to])]) : '';
  useEffect(() => {
    if (geometryKey === geometry.key) return;
    setGeometry({ key: geometryKey, lines: [], unavailable: Boolean(plan && !plan.mapObject) });
    if (!plan) return;
    const current = tripRef.current;
    const request = { action: 'overview', rev: current.rev };
    if (current.options) request.option = preview;
    let live = true;
    api(journeyPath(current), request)
      .then(({ lines }) => { if (live) setGeometry({ key: geometryKey, lines, unavailable: !lines.length }); })
      .catch(() => { if (live) setGeometry(g => ({ ...g, unavailable: true })); });
    return () => { live = false; };
  }, [geometryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live trains toward the planned next station, on the platform only. Optional: failures just hide the box.
  const liveKey = trip && trip.route && !trip.options?.length && trip.aboard !== true
    && trip.route.steps[trip.index]?.type === 'subway' ? trip.id + ':' + trip.index : '';
  const loadArrivals = () => {
    const current = tripRef.current;
    if (!current) return;
    api(journeyPath(current), { action: 'arrivals' })
      .then(({ trains }) => setUi(u => ({ ...u, trains })), () => setUi(u => ({ ...u, trains: [] })));
  };
  useEffect(() => {
    setUi(u => ({ ...u, trains: [] }));
    if (liveKey) loadArrivals();
  }, [liveKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const afterCheck = () => tripRef.current?.result?.source === 'photo' ? '#verdict'
    : tripRef.current?.result?.stationCandidate ? '#verdict button'
    : tripRef.current?.result?.next === 'ask' ? '#clue' : '#verdict';

  // ---- Planner (no journey yet) and replan (origin only) ----
  function editPlan() {
    if (!tripRef.current?.options) return;
    setRouteFormOpen(true); setTrip(null); tripRef.current = null; storage.remove(TRIP_KEY);
  }
  function searchPlaces() {
    setPinPlace(null);
    const query=explore.query.trim();
    if(query.length<2) return;
    run(async ()=>{
      setPickField(null);
      setExplore(prev=>({...prev,selected:null,results:null}));
      const {places}=await api('/api/places',{query});
      setExplore(prev=>({...prev,results:places}));
    },['.explore-results h1','.explore-search input']);
  }

  function selectExplorePlace(place) {
    setPickField(null);
    setExplore(prev=>({...prev,selected:place}));
    focusNext.current='.place-detail h1';
  }

  function previewPin(point) {
    if (busyRef.current || !capabilities.configured) return;
    if (!inArea(point)) {setNotice('outsideCity');return;}
    const coordinate=point.lat.toFixed(5)+', '+point.lon.toFixed(5);
    setPinPlace({lat:point.lat,lon:point.lon,name:point.name || t('pickedPlace'),address:point.address || coordinate});
    setPickField(null); setNotice('');
    focusNext.current='.place-detail h1';
  }

  function assignPlace(field) {
    const place=pinPlace || explore.selected;
    if(!place) return;
    setPinPlace(null);
    if (!browsing || Object.values(inputs).some(Boolean) || picked.origin || picked.destination) {
      pickerHandlers(field).onChoose(place);
      setRouteFormOpen(true);
      focusNext.current='.planner-home h1';
      return;
    }
    const endpoints={[field]:place};
    const here=testPoint ? {...testPoint,simulated:true} : homeFix;
    if(field==='destination' && here && inArea(here) && meters(here,place)>=20) endpoints.origin=here;
    setPicked(endpoints);
    setInputs(Object.fromEntries(Object.entries(endpoints).map(([key,p])=>[key,p.name])));
    setResults({}); setPickField(null); setNotice('');
    setRouteFormOpen(true);
    focusNext.current='.planner-home h1';
  }

  function backToSearch() {
    setPinPlace(null);
    editPlan();
    setRouteFormOpen(false);
    setPicked({}); setInputs({}); setResults({}); setPickField(null); setNotice('');
    setExplore(prev=>({...prev,selected:null}));
    focusNext.current='.explore-search input';
  }

  const pickerHandlers = field => ({
    demo: capabilities.mock,
    testPoint,
    onMap: capabilities.city ? () => {
      setPickField(field);
      document.querySelector('.map-pane')?.scrollIntoView({block:'start'});
    } : undefined,
    query: inputs[field],
    chosen: picked[field],
    results: results[field],
    onQuery: value => {
      editPlan(); queryRef.current[field] = value;
      setInputs(v => ({ ...v, [field]: value }));
      setPicked(p => without(p, field));
      setResults(r => without(r, field));
    },
    onSearch: query => run(async () => {
      setPicked(p => without(p, field));
      setResults(r => without(r, field));
      editPlan(); queryRef.current[field] = query;
      setReplanOpen(Boolean(tripRef.current));
      const { places } = await api('/api/places', { query });
      if (queryRef.current[field] === query) setResults(r => ({ ...r, [field]: places }));
    }, ['[data-field="' + field + '"] .place-results button', '[data-field="' + field + '"] .place-empty', '[data-field="' + field + '"] input']),
    onChoose: place => {
      editPlan();
      setPicked(p => ({ ...p, [field]: place }));
      setInputs(v => ({ ...v, [field]: place.name }));
      setResults(r => without(r, field));
      focusNext.current = !trip && field === 'origin' && !picked.destination
        ? '[data-field="destination"] input' : ['.primary-action:enabled', '[data-field="' + field + '"] input'];
    },
    onLocate: () => run(async () => {
      editPlan(); setReplanOpen(Boolean(tripRef.current));
      const here = testPoint ? { ...testPoint, simulated: true } : await currentLocation(t('currentName'));
      if (!testPoint && inArea(here)) setHomeFix(here);
      setPicked(p => ({ ...p, origin: here }));
      setInputs(v => ({ ...v, origin: here.name }));
      setResults(r => without(r, 'origin'));
    }, trip ? '.help[open] .primary-action' : '[data-field="destination"] input'),
  });

  async function createJourney(origin, destination) {
    setPickField(null);
    const created = await api('/api/journeys', { origin, destination, lang });
    storage.set(TRIP_KEY, created.id);
    setTrip(created);
    setPicked({origin,destination}); setResults({}); setInputs({origin:origin.name,destination:destination.name});
    setUi(u => freshUi(u));
    return created;
  }
  const start = () => run(() => createJourney(picked.origin, picked.destination), '.route-options button');
  const quickTrip = mode => run(async () => {
    const station = async query => {
      const { places } = await api('/api/places', { query });
      const match = places.find(p => p.name === query);
      if (!match) throw new Error('noPlaces');
      return match;
    };
    const [origin, destination] = await Promise.all([station('명동역'), station(mode === 'bus' ? '동대문역사문화공원역' : '성수역')]);
    const created = await createJourney(origin, destination);
    const index = created.options.findIndex(route => {
      const rides = route.steps.filter(step => step.type !== 'walk');
      return rides.length && rides.every(step => step.type === mode);
    });
    if (index >= 0) await update('select', { option: index }, created);
  }, 'h1');

  const swap = () => {
    editPlan();
    const flip = o => ({ ...without(without(o, 'origin'), 'destination'), ...(o.destination !== undefined && { origin: o.destination }), ...(o.origin !== undefined && { destination: o.origin }) });
    setInputs(flip); setPicked(flip); setResults(flip);
    focusNext.current = '.swap-button';
  };

  const changeLanguage = value => {
    const save = () => { setLang(value); storage.set(LANG_KEY, value); };
    if (trip) run(async () => { await update('language', { lang: value }); save(); }, '#language');
    else save();
  };

  const step = trip?.route?.steps[trip.index];
  const legKey = trip && !trip.options && step ? [trip.id, trip.index, trip.route.mapObject, trip.origin.lat, trip.origin.lon, trip.aboard, monitorEpoch].join(':') : '';
  const canWatch = Boolean(testPoint || (window.isSecureContext && navigator.geolocation));

  function startMonitoring() {
    const activeTrip = tripRef.current;
    if (!activeTrip || activeTrip.options || !step || !canWatch) return;
    stopMonitoring();
    const tracking = current => api(journeyPath(current), {action:'tracking', rev:current.rev});
    const walking = async (origin, destination) => walkRoute(origin, destination) ||
      (capabilities.city && (await api('/api/walk', {origin, destination})).route);
    watch.current = {token:monitorLeg(activeTrip, setGps, {testPoint, tracking, walking})};
  }
  useEffect(() => {
    if (legKey && entered && canWatch) startMonitoring();
    return stopMonitoring;
  }, [legKey, entered, canWatch, Boolean(testPoint)]);

  // ---- Journey actions passed down to the guide and check panel ----
  const on = {
    select: option => run(() => update('select', { option }), '.trip-meter'),
    clear: () => { clearTrip(); focusNext.current = 'h1'; },
    advance: () => run(() => update('advance'), 'h1'),
    alight: () => run(() => update('alight'), 'h1'),
    reroute: () => run(() => update('reroute', { origin: picked.origin }), 'h1'),
    gpsReroute: () => run(async () => {
      const origin = testPoint || gps.point || await currentLocation(t('currentName'), 45);
      await update('reroute', { origin });
    }, 'h1'),
    resumeFrom: place => run(() => update('reroute', { origin: place }), 'h1'),
    nearby: category => run(async () => {
      const { places, facilityScope } = await api(journeyPath(trip), { action: 'nearby', category, ahead: true, center: testPoint || gps.point || ui.here });
      setNearby(places);
      setUi(u => ({ ...u, focus: null, facilityScope }));
    }),
    stage: aboard => {
      if (aboard === (trip.aboard === true) && !trip.result) return;
      run(() => update('stage', { aboard }), '.stage-toggle [aria-pressed="true"]');
    },
    confirmPhoto: (current, seen) => run(() => update('confirm-photo', {current, seen}), '#verdict'),
    check: body => run(() => update('check', body), afterCheck),
    choice: candidate => run(() => update('check', { source: 'choice', value: candidate.nameKo || candidate.name }), afterCheck),
    unsure: () => run(() => update('check', { source: 'unsure' }), afterCheck),
    qr: file => run(async () => {
      let current = tripRef.current;
      if (current.result) current = await update('stage', { aboard: current.aboard === true }, current);
      const value = await readStopQr(file);
      await update('check', { source: 'qr', value }, current);
    }, afterCheck),
    photo: file => run(async () => {
      let current=tripRef.current;
      if (current.result) current=await update('stage',{aboard:current.aboard===true},current);
      const viewing=step.type==='walk' ? current.route.steps[current.index+1] : step;
      if (!capabilities.photo) {
        if (viewing?.type !== 'subway') throw new Error('photoError');
        const {candidates}=await api(journeyPath(current),{action:'clarify',rev:current.rev});
        setUi(u=>({...u,candidates,photoFallback:true}));
        throw new Error('photoError');
      }
      const image=await photoData(file);
      const fix = !gps.simulated && gps.leg === progressLeg(current) && gps.point
        ? {lat:gps.point.lat, lon:gps.point.lon, accuracy:gps.accuracy, timestamp:gps.timestamp} : undefined;
      const next=await update('check',{source:'photo',image,fix},current);
      if (viewing?.type==='subway' && next.result?.reason==='unreadable' && (!current.aboard || !(gps.stopIndex>0))) {
        const {candidates}=await api(journeyPath(next),{action:'clarify',rev:next.rev});
        setUi(u=>({...u,candidates,photoFallback:true}));
      }
    }, '#verdict'),
    sign: id => run(() => update('check', { source: 'photo', sign: id }), afterCheck),
    samplePhoto: () => run(() => update('check', { source: 'photo', image: samplePhoto() }), afterCheck),
    mockOutcome: outcome => run(async () => {
      const reply = await api('/api/mock/photo', { outcome });
      setUi(u => ({ ...u, mockOutcome: reply.outcome }));
    }, '.mock-photo select'),
    hardToRead: () => run(async () => {
      // Start the re-check from a clean slate: a stale verdict must not stay next to the choices.
      let current = tripRef.current;
      if (current.result) current = await update('stage', { aboard: current.aboard === true }, current);
      const { candidates } = await api(journeyPath(current), { action: 'clarify', rev: current.rev });
      setUi(u => ({ ...u, candidates }));
    }, '.clarify button'),
    ask: text => run(async () => {
      const { answer, ...latest } = await api(journeyPath(trip), { action: 'ask', rev: trip.rev, text, center: testPoint || gps.point || ui.here });
      setTrip(latest);
      tripRef.current = latest;
      setUi(u => ({ ...u, answer: latest.rev === trip.rev ? answer : null, facilityScope: answer?.facilityScope ?? u.facilityScope, candidates: answer?.next === 'clarify' ? null : u.candidates }));
      if (answer?.places) setNearby(answer.places);
      return answer;
    }, () => ['.answer', afterCheck()]),
    openCard: (answerCard = null) => {
      if (!step) return;
      const r = trip.result;
      const wording = answerCard?.ko ? answerCard : r?.card;
      setCard({ prompt: wording?.prompt ?? t('help'), ko: wording?.ko ?? preCard(step, trip.aboard === true) });
    },
    focus: key => { setUi(u => ({ ...u, focus: key })); setFocusTick(n => n + 1); },
    measure: key => run(async () => {
      const here = testPoint ? { ...testPoint, simulated: true } : await currentLocation(t('currentName'));
      setUi(u => ({ ...u, here, focus: key }));
      setFocusTick(n => n + 1);
    }),
    arrivals: loadArrivals,
    gpsStart: () => run(startMonitoring),
    gpsStop: stopMonitoring,
  };

  // ---- Map data ----
  const map = useMemo(() => {
    if(browsing) {
      const places=explore.selected?[explore.selected]:explore.results || [];
      const markers=places.map(place=>({...place,type:explore.selected?'destination':'stop'}));
      const here=testPoint || homeFix;
      if(here) markers.push({...here,type:'location',name:t(testPoint?'testLocation':'currentName')});
      return {markers,lines:[],focus:explore.selected || (!places.length?here:null),
        fitKey:'browse:'+JSON.stringify(places.map(p=>[p.lat,p.lon]))+'|'+(!places.length && here?.lat)+'|'+Boolean(explore.selected)};
    }
    const r = trip?.result;
    const points = {};
    if (r?.location) points.location = { ...r.location, name: both(r.location.name, r.location.nameKo, lang) };
    if (r?.stopTarget) points.stopTarget = { ...r.stopTarget, name: both(r.stopTarget.name, r.stopTarget.nameKo, lang) };
    const walk = trip?.route ? walkTarget(trip, lang) : null;
    if (walk) points.walk = walk;
    (nearby ?? []).forEach((place, i) => { points['place' + i] = place; });
    const key = ui.focus || (points.stopTarget ? 'stopTarget' : points.location ? 'location' : 'walk');
    const target = points[key];
    const walkGoal = key !== 'location' && target;
    const origin = picked.origin || trip?.origin;
    const destination = picked.destination || trip?.destination;
    const rides=(plan?.steps || []).filter(s=>s.type!=='walk');
    const coloredLines=geometry.lines.map((line,i)=>({...line,color:routeColor(rides[i])}));
    const transfers=rides.slice(1).filter(s=>s.stop).map(s=>({...s.stop,type:'transfer',name:both(s.from,s.fromKo,lang)}));
    const markers = [
      ...(origin ? [{ ...origin, type: 'origin' }] : []),
      ...(destination ? [{ ...destination, type: 'destination' }] : []),
      ...transfers,
      ...(step?.stop && step.type !== 'walk' ? [{ ...step.stop, type: 'stop', name: both(step.from, step.fromKo, lang) }] : []),
      ...Object.values(results).flat().map(place => ({ ...place, type: 'stop' })),
      ...(nearby ?? []).map(place => ({ ...place, type: 'facility' })),
      ...(target ? [{ ...target, type: 'target' }] : []),
    ];
    if (key === 'stopTarget' && r?.observedStop) markers.push({ ...r.observedStop, type: 'stop' });
    const fitKey = JSON.stringify(markers) + '|' + geometry.lines.length + '|' + focusTick + '|' + (!trip && homeFix?.lat);
    if (testPoint) markers.push({ ...testPoint, type: 'location', name: t('testLocation') });
    else if (gps.point || (!trip && homeFix)) markers.push({ ...(gps.point || homeFix), type: 'location' });
    const from = testPoint || ui.here || gps.point || (key === 'stopTarget' && r?.observedStop) || (step?.type === 'walk' ? (trip.index === 0 ? trip.origin : trip.route.steps[trip.index - 1]?.end) : null);
    if (!testPoint && ui.here) markers.push({ ...ui.here, type: 'location' });
    const route = walkGoal && from ? walkRoute(from, walkGoal) : null;
    const walkLines = route ? [{ type: 'walk', points: route.points }] : [];
    return { markers, lines: [...coloredLines, ...walkLines], focus: ui.focus && target ? target : (!trip && !origin && !destination && !Object.keys(results).length ? testPoint || homeFix : null),
      fitKey, walkGoal, from, route };
  }, [browsing,explore.selected,explore.results,trip, step, lang, nearby, ui.focus, ui.here, picked, results, geometry.lines, gps.point, focusTick, testPoint, homeFix, t]);

  const streetKey = capabilities.city && map.walkGoal && map.from && !map.route
    ? [map.from.lat, map.from.lon, map.walkGoal.lat, map.walkGoal.lon].join(',') : '';
  useEffect(() => {
    setStreetRoute(null);
    if (!streetKey) return;
    let active = true;
    api('/api/walk', {origin: map.from, destination: map.walkGoal}).then(({route}) => {
      if (active && route) setStreetRoute({key:streetKey, route});
    }).catch(() => {});
    return () => { active=false; };
  }, [streetKey]);
  const street = streetKey && streetRoute?.key === streetKey ? streetRoute.route : null;

  useEffect(() => {
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hourCycle: 'h23' });
    const refresh = () => {
      const hour = Number(clock.format(new Date()));
      document.documentElement.dataset.theme = hour >= 19 || hour < 7 ? 'night' : 'day';
    };
    refresh();
    const timer = setInterval(refresh, 60000);
    return () => clearInterval(timer);
  }, []);

  const locked = busy || !capabilities.configured;
  const planning = !trip || Boolean(trip.options);
  const phase = !planning && step ? activePhase(trip,gps.remaining) : null;
  const progress=useJourneyProgress(trip,gps);
  const fraction=progress.fraction;
  const activeTool=toolChoice?.leg===progress.leg ? toolChoice.mode : trip?.result ? 'camera' : 'route';
  function openJourneyTool(mode, capture=false) {
    if (mode!=='route') sheetRef.current?.expand();
    setToolChoice({leg:progress.leg,mode});
    if (capture) cameraInput.current?.click();
    requestAnimationFrame(()=>document.querySelector('#route-sheet')?.scrollTo({top:0}));
  }
  const browseIdle=browsing && !pinPlace && !explore.selected && !explore.results;
  if (!entered) return <main className="welcome">
    <div className="welcome-panel"><div className="welcome-brand"><span className="brand-icon" aria-hidden="true">↗</span> Seoulution</div>
      <h1>{t('pickLanguage')}</h1><p lang="en">Choose your language</p>
      <div className="language-list">{LANGS.map(code=><button key={code} lang={code} onClick={()=>{
        changeLanguage(code); storage.set('language-selected','1'); setEntered(true);
      }}>{LANG_NAMES[code]}<span aria-hidden="true">→</span></button>)}</div>
    </div></main>;
  return (
    <>
      <header className="top"><div className="top-inner">
        <a className="brand" href="/"><span className="brand-icon" aria-hidden="true">↗</span><span>Seoulution<span className="period">.</span></span></a>
        {capabilities.mock && <span className="mock-badge">{t('mock')}</span>}
        <label className="language">
          <select id="language" aria-label="Language" value={lang} disabled={busy} onChange={e => changeLanguage(e.target.value)}>
            {LANGS.map(code => <option key={code} value={code}>{LANG_NAMES[code]}</option>)}
          </select>
        </label>
      </div></header>
      {!planning && <section tabIndex={-1} className={'trip-meter'+(gps.moving?' moving':'')} aria-label={t('journeyProgress')}>
        <div><span>{t('journeyProgress')} <small>· {t(gps.moving?'movingGps':'confirmedProgress')}</small></span><strong>{Math.round(fraction*100)}%</strong></div>
        <progress aria-label={t('journeyProgress')} value={fraction} max="1"/></section>}
      {browsing && <ExploreSearch t={t} query={explore.query} disabled={locked}
        onQuery={query=>{setPinPlace(null);setExplore({query,results:null,selected:null});setPickField(null);setNotice('');}}
        onSearch={searchPlaces} onPin={capabilities.city?()=>{setPinPlace(null);setPickField('place');setNotice('');}:undefined}/>}
      <JourneyLayout ref={sheetRef} planning={planning} t={t}
        compactGuide={!planning && Boolean(step) && !['gpsOff','stopReverse'].includes(gps.state) && trip?.result?.next!=='alight'}
        browseIdle={browseIdle && !results.origin && !results.destination}
        sheetScope={pinPlace || (browsing ? (explore.selected || explore.results || results.origin || results.destination || 'home') : planning ? 'planner' : trip.id)}>
        <aside id="route-sheet" className="planner">
          <main id="app">
            <fieldset className="app-controls" disabled={locked}>
              {!planning
                ? <Guide busy={busy} notice={notice} cameraRef={cameraInput} mode={activeTool} openTool={openJourneyTool} t={t} lang={lang} trip={trip} ui={testPoint ? { ...ui, here: testPoint } : ui} testPoint={testPoint} capabilities={capabilities} preview={preview} nearby={nearby} phase={phase} gps={gps} progress={progress} on={on}
                    replan={{ open: replanOpen, ...pickerHandlers('origin') }} />
                : pinPlace ? <ExploreDetails t={t} selected={pinPlace} onAssign={assignPlace}
                    onDismiss={()=>{setPinPlace(null);focusNext.current='#city-map';}}/>
                : browsing && (explore.selected || explore.results) ? <ExploreDetails t={t} demo={capabilities.mock} results={explore.results} selected={explore.selected}
                    onChoose={selectExplorePlace} onAssign={assignPlace}
                    onBack={()=>{setExplore(prev=>({...prev,selected:null}));focusNext.current='.explore-results h1';}}/>
                : (
                  <section className={'panel planner-home'+(browseIdle?' home-endpoints':'')}>
                    {!browseIdle && <button type="button" className="back-link" onClick={backToSearch}>← {t('placeSearch')}</button>}
                    <h1 tabIndex={-1}>{t('title')}</h1>
                    <p className="location-summary">{t(testPoint ? 'testLocation' : homeFix ? 'locatedHome' : locating ? 'locatingHome' : 'manualHome')}</p>
                    <div className="route-form">
                      <PlacePicker compact={browseIdle} t={t} field="origin" {...pickerHandlers('origin')} />
                      <div className="field-divider">
                        <button type="button" className="swap-button" onClick={swap} title={t('swap')} aria-label={t('swap')}><span aria-hidden="true">⇅</span></button>
                      </div>
                      <PlacePicker compact={browseIdle} t={t} field="destination" {...pickerHandlers('destination')} />
                    </div>
                    <Primary label={t('start')} onClick={start} disabled={!picked.origin || !picked.destination} />
                    {trip?.options && <RouteOptions t={t} lang={lang} trip={trip} on={on} />}
                    {capabilities.city && <details className="guide-detail">
                      <summary>{t('quickTrips')}</summary>
                      <div className="inline">
                        <button type="button" className="secondary" onClick={() => quickTrip('subway')}>{t('quickRail')}</button>
                        <button type="button" className="secondary" onClick={() => quickTrip('bus')}>{t('quickBus')}</button>
                      </div>
                    </details>}
                  </section>
                )}
              {loaded && !capabilities.configured && <div className="setup-note"><strong>{t('setupTitle')}</strong><span>{t('setup')}</span></div>}
              {capabilities.city && <details className="test-location">
                <summary>{t('testLocationChange')}{testPoint && <strong> · {testPoint.name}</strong>}</summary>
                <p role="status">{testPoint ? testPoint.lat.toFixed(5) + ', ' + testPoint.lon.toFixed(5) : t('testLocationHint')}</p>
                <div className="inline">
                  {['명동역', '충무로역', '회현역', '동대문역사문화공원역', '성수역', '홍대입구역', '압구정로데오역'].map(name => <button type="button" className="secondary" key={name}
                    onClick={() => run(async () => {
                      const { places } = await api('/api/places', { query: name });
                      const station = places.find(p => p.name === name && inArea(p));
                      if (!station) throw new Error('noPlaces');
                      changeTestPoint(station);
                    })}>{name}</button>)}
                  <button type="button" className="secondary" onClick={chooseTestOnMap}>{t('chooseMap')}</button>
                  {testPoint && <button type="button" className="link" onClick={() => changeTestPoint(null)}>{t('endTestLocation')}</button>}
                </div>
              </details>}
            </fieldset>
            <p id="status" role="status" tabIndex={-1}>{busy ? t('busy') : notice ? t(notice) : ''}</p>
          </main>
          <footer className="provider-credit">{capabilities.city ? t('cityCredit') : 'Kakao Map · ODsay'}</footer>
        </aside>
        <MapView activeTool={activeTool} openTool={!planning && step ? openJourneyTool : null} toolBusy={busy} t={t} lang={lang} showStations={planning && capabilities.city}
          onPlaceTap={planning && !locked ? previewPin : null} selectedPin={pinPlace} testPoint={testPoint} pickField={pickField} onCancelField={() => setPickField(null)} onChooseField={point => {
          if (!pickField) return;
          if (!inArea(point)) { setNotice('outsideCity'); return; }
          if (pickField==='place') {
            selectExplorePlace({...point,name:t('pickedPlace'),address:point.lat.toFixed(5)+', '+point.lon.toFixed(5)});
            setNotice('');
            return;
          }
          if (pickField === 'testLocation') {
            changeTestPoint({ ...point, name: t('testPinName') });
            setPickField(null);
            return;
          }
          pickerHandlers(pickField).onChoose({ ...point, name:t(pickField === 'origin' ? 'pinOrigin':'pinDestination'),
            address:point.lat.toFixed(5)+', '+point.lon.toFixed(5) });
          setPickField(null); setNotice('');
          document.querySelector('[data-field="'+pickField+'"]')?.scrollIntoView({block:'center'});
        }} focusTick={focusTick} walkGoal={map.walkGoal} route={map.route || street} from={map.from}
          onPick={here => testPoint ? changeTestPoint({ ...here, name: t('testPinName') }) : setUi(u => ({ ...u, here }))}
          markers={pinPlace?[{...pinPlace,type:'pin'},...map.markers]:map.markers} lines={street ? [...map.lines,{type:'walk',points:street.points}] : map.lines} focus={map.focus} fitKey={map.fitKey} routeUnavailable={geometry.unavailable} hasLocation={Boolean(!testPoint && (gps.point || (!trip && homeFix)))} />
      </JourneyLayout>
      <KoreanCardDialog t={t} card={card} onClose={() => setCard(null)} />
    </>
  );
}
