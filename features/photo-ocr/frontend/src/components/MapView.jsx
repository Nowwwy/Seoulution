import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { mountMap } from '../lib/map.js';
import { stationPins } from '../lib/stationPins.js';
import { api } from '../api.js';

/**
 * Canvas map (OpenStreetMap tiles). Draws route lines, markers and pedestrian routes.
 * If tiles fail, the itinerary panel keeps working.
 */
export default function MapView({ t, markers, lines, focus, fitKey, routeUnavailable, focusTick, walkGoal, route, from, onPick, testPoint, hasLocation, pickField, onChooseField, onCancelField, onPlaceTap, selectedPin, lang, showStations, openTool, activeTool, toolBusy }) {
  const canvas = useRef(null);
  const map = useRef(null);
  const tapHandler=useRef(null);
  useLayoutEffect(()=>{tapHandler.current=onPlaceTap;},[onPlaceTap]);
  const [picking, setPicking] = useState(false);
  const [tiles, setTiles] = useState('loading');
  const [credit, setCredit] = useState({ text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' });

  useEffect(() => {
    const instance = mountMap(canvas.current, setTiles);
    let active = true;
    map.current = instance;
    api('/api/map').then(({ template, attribution, attributionUrl }) => {
      if (!active) return;
      setCredit({ text: attribution, url: attributionUrl });
      instance.configure(template);
    }).catch(() => { if (active) setTiles('failed'); });
    return () => { active = false; instance.destroy(); };
  }, []);

  useEffect(() => { map.current?.data(markers, lines); }, [markers, lines]);
  useEffect(() => {
    if (!map.current) return;
    if (selectedPin) map.current.centerOn(selectedPin);
    else if (focus) map.current.focus(focus); else map.current.fit();
  }, [fitKey,selectedPin]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setPicking(false); }, [walkGoal?.lat, walkGoal?.lon]);
  useEffect(() => {
    if (focusTick && window.matchMedia('(max-width:730px)').matches) {
      canvas.current?.closest('.map-pane')?.scrollIntoView({ block: 'start' });
    }
  }, [focusTick]);
  useEffect(() => { map.current?.setPointPicking(pickField === 'testLocation' || pickField === 'place'); }, [pickField]);
  useEffect(() => { if (testPoint) map.current?.focus(testPoint); }, [testPoint]);
  const tapEnabled=Boolean(onPlaceTap) && pickField!=='testLocation' && !picking;
  useEffect(()=>{
    map.current?.setSelection(tapEnabled ? place=>tapHandler.current?.(place) : null);
  },[tapEnabled,pickField]);
  useEffect(()=>{map.current?.setStations(showStations ? stationPins(lang) : []);},[showStations,lang]);
  const feedback = tiles === 'failed' ? t('mapFailed') : tiles === 'loading' ? t('mapLoading') : routeUnavailable ? t('routeUnavailable') : '';
  return (
    <section className="map-pane" aria-label={t('mapLabel')}>
      <canvas ref={canvas} id="city-map" tabIndex={0} aria-label={t('mapLabel')+(tapEnabled?' · '+t('tapPlace'):'')} />
      <div className="map-caption"><span className="map-dot" /><span>{t(testPoint ? 'testLocation' : hasLocation ? 'locatedHome' : 'city')}</span>{tapEnabled && !pickField && <small>{t('tapPlace')}</small>}</div>
      {openTool && <div className="map-journey-tools">
        <button type="button" disabled={toolBusy} aria-label={t('signCheck')} aria-controls="journey-tool" aria-pressed={activeTool==='camera'}
          title={t('signCheck')} onClick={()=>openTool('camera',true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3.5"/></svg>
        </button>
        <button type="button" aria-label={t('showCard')} aria-controls="journey-tool" aria-pressed={activeTool==='card'}
          title={t('showCard')} onClick={()=>openTool(activeTool==='card'?'route':'card')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v13H9l-5 4v-4H3z"/><path d="M7 9h10M7 12h7"/></svg>
        </button>
      </div>}
      <div className="map-tools">
        <button type="button" aria-label={t('fitMap')} title={t('fitMap')} onClick={() => map.current.fit()}>⌖</button>
        <div className="map-zoom">
          <button type="button" aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => map.current.zoom(1)}>+</button>
          <button type="button" aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => map.current.zoom(-1)}>−</button>
        </div>
      </div>
      {(pickField || (picking && walkGoal)) && <span className="walk-cross" aria-hidden="true">＋</span>}
      {pickField && <div className="walking-tools" role="group" aria-label={t(pickField)}>
        <span>{t(pickField === 'testLocation' ? 'pickTestHint' : 'movePin')}</span>
        <button type="button" onClick={() => onChooseField(map.current.centerPoint())}>{t(pickField==='place'?'chooseThisPlace':pickField === 'testLocation' ? 'useTestPin' : pickField === 'origin' ? 'pinOrigin' : 'pinDestination')}</button>
        <button type="button" onClick={onCancelField}>{t('cancelPin')}</button>
      </div>}
      {!pickField && walkGoal && <div className="walking-tools">
        <span role="status">{picking ? t('movePin') : route ? t('walkNetwork') + ' ' + route.meters + ' m' : from ? t('walkUnavailable') : t('walkNeedsOrigin')}</span>
        <button type="button" onClick={() => {
          if (picking) { onPick(map.current.centerPoint()); setPicking(false); }
          else { map.current.focus(from || walkGoal); setPicking(true); }
        }}>{t(picking ? 'usePin' : 'pickPin')}</button>
        {picking && <button type="button" onClick={() => setPicking(false)}>{t('cancelPin')}</button>}
      </div>}
      <p className={'map-feedback' + (walkGoal ? ' walking-feedback' : '')} role="status">{feedback}</p>
      <a className="map-credit" target="_blank" rel="noopener noreferrer" href={credit.url}>{credit.text}</a>
    </section>
  );
}
