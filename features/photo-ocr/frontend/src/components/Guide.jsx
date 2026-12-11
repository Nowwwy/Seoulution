// Journey screens: route choice, current step with direction check, arrival, replan and help nearby.
import RouteStrip, { WholeStopList } from './RouteStrip.jsx';
import Sectors from './Sectors.jsx';
import Companion from './Companion.jsx';
import { sectorQuestion, stageDetail, stopsFor } from '../lib/journey.js';
import { useState, useEffect } from 'react';
import Fold from './Fold.jsx';
import {transferAt,transferWords,transferTasks,doorSource} from '../lib/transfer.js';
import CheckPanel, { StageToggle } from './CheckPanel.jsx';
import Distance from './Distance.jsx';
import { walkTarget } from '../lib/itinerary.js';
import PlacePicker from './PlacePicker.jsx';
import { both } from '../i18n.js';

const Icon = ({ name }) => <span className={'ui-icon icon-' + name} aria-hidden="true" />;
const Primary = ({ label, onClick, disabled }) => (
  <button type="button" className="primary primary-action" onClick={onClick} disabled={disabled}><span>{label}</span><Icon name="arrow" /></button>
);

export function RouteOptions({ t, lang, trip, on }) {
  const [selected,setSelected]=useState('allRoutes');
  const modes=trip.options.map(route=>{
    const kinds=[...new Set(route.steps.filter(s=>s.type!=='walk').map(s=>s.type))];
    return kinds.length>1?'routeMix':kinds[0] || 'walking';
  });
  const filters=[...new Set(modes)];
  const active=filters.includes(selected)?selected:'allRoutes';
  const fare = value => new Intl.NumberFormat(lang, { style: 'currency', currency: 'KRW' }).format(value);
  return (
    <section className="recommended">
      <h2>{t('chooseRoute')}</h2>
      {filters.length>1 && <div className="mode-filter" role="group" aria-label={t('chooseRoute')}>
        {['allRoutes',...filters].map(mode=><button type="button" key={mode} aria-pressed={active===mode}
          onClick={()=>setSelected(mode)}>{t(mode)} <small>{mode==='allRoutes'?modes.length:modes.filter(m=>m===mode).length}</small></button>)}
      </div>}
      <div className="route-options">
        {trip.options.map((route, i) => {
          const mode=modes[i];
          if (active!=='allRoutes' && mode!==active) return null;
          const vehicles = route.steps.filter(s => s.type !== 'walk');
          const rides=vehicles.length;
          const transfers=vehicles.slice(0,-1).map(s=>both(s.to,s.toKo,lang)).join(' → ');
          return (
            <button key={i} type="button" className="route-option" onClick={() => on.select(i)}>
              <span className="route-option-head"><strong>{t(mode)} · {route.minutes} {t('minutes')}</strong><span aria-hidden="true">→</span></span>
              <span className="route-modes">
                {vehicles.map((s,k)=><span key={k} className={'mode-chip '+s.type}>{s.type==='bus'?t('bus')+' ':''}{s.lines.join(' / ')}</span>)}
              </span>
              <RouteStrip steps={route.steps} origin={trip.origin.name} destination={trip.destination.name} t={t} lang={lang}/>
              {transfers && <span className="route-via">{t('routeVia')} · {transfers}</span>}
              <small>{t('walking')} {route.walkMeters} m · {t('transfers')} {Math.max(0, rides - 1)}{route.fare ? ' · ' + t('fare') + ' ' + fare(route.fare) : ''}</small>
            </button>
          );
        })}
      </div>

      <p><small>{t(trip.route.source === 'city' ? 'cityEstimate' : 'approximate')}</small></p>
    </section>
  );
}

export default function Guide(props) {
  const { t, lang, trip, ui, capabilities, preview, nearby, replan, gps, on } = props;
  const {mode,openTool,cameraRef}=props;
  const [picture,setPicture]=useState(null);
  const leg=props.progress.leg;
  useEffect(()=>{setPicture(null);},[leg,trip.aboard]);
  useEffect(()=>()=>{if(picture) URL.revokeObjectURL(picture.url);},[picture]);
  if (trip.options && !trip.result && trip.index === 0) return <RouteOptions {...props} />;
  const step = trip.route.steps[trip.index];
  if (!step) {
    return (
      <section className="panel arrival-panel">
        <Icon name="check" />
        <h1 tabIndex={-1}>{t('arrived')}</h1>
        <p>{trip.destination.name}</p>
        <Primary label={t('newTrip')} onClick={on.clear} />
      </section>
    );
  }
  const canMonitor = props.testPoint || (navigator.geolocation && window.isSecureContext);
  const transit = step.type !== 'walk';
  const walk = walkTarget(trip, lang);
  const following = trip.route.steps[trip.index + 1];
  const approach = !transit && following?.type === 'subway';
  const phase=props.phase;
  const offRoute=['gpsOff','stopReverse'].includes(gps.state);
  const pendingAlight=trip.result?.status==='reverse' && trip.result.onboard===true;
  const remaining=gps.remaining;
  const totalStops=stopsFor(step).length;
  const ahead=transit && transferAt(trip.route.steps,trip.index+1);
  const exitDoor=ahead?.positions?.[0];
  const {transfer,cursor,setCursor}=props.progress;
  const task=transfer && transferWords(transfer,cursor,t,lang);
  const updating=trip.aboard && Number.isInteger(gps.stopIndex) && !offRoute;
  const nextStation=updating ? stopsFor(step)[gps.stopIndex+1] : null;
  const nextName=updating ? both(nextStation?.name,nextStation?.nameKo,lang) : both(step.next,step.nextKo,lang);
  const detail=task?.detail || stageDetail(trip,phase,lang);
  function advance() {
    if (!transfer) return transit && !trip.aboard ? on.stage(true) : on.advance();
    if (cursor===transferTasks.length-1 && transfer.walk) return on.advance();
    setCursor(cursor+1);
  }
  const previous=trip.route.steps[trip.index-1];
  const exiting=!transit && !approach && previous?.type==='subway';
  const canCheck=transit || approach || exiting;
  function receivePhoto(file) {
    if (!file || props.busy) return;
    openTool('camera');
    setPicture({leg,url:URL.createObjectURL(file),revision:trip.rev});
    if (canCheck) on.photo(file);
  }
  const shot=picture?.leg===leg ? picture : null;
  const missingReading = shot && !props.busy && (!canCheck || (props.notice && (!trip.result || shot.revision===trip.rev)));
  const helpPhrase = task?.phrase || sectorQuestion(trip, phase);
  const photoActions={...on,photo:receivePhoto,
    sign:id=>{setPicture(null);on.sign(id);}, samplePhoto:()=>{setPicture(null);on.samplePhoto();}};
  return <>
    <section className="panel live-guide">
      <div className="journey-summary">
        <div className="section-head"><span>{trip.origin.name} → {trip.destination.name}</span><span>{trip.route.minutes} {t('minutes')}</span></div>
        <RouteStrip steps={trip.route.steps} origin={trip.origin.name} destination={trip.destination.name} t={t} lang={lang}/>
      </div>
      {mode==='route' && <div className="sheet-tools">
        <button type="button" onClick={()=>openTool('camera',true)}>{t('signCheck')}</button>
        <button type="button" onClick={()=>openTool('card')}>{t('companion')}</button>
      </div>}
      <input className="native-camera" ref={cameraRef} type="file" tabIndex={-1} aria-label={t('camera')} accept="image/*" capture="environment"
        onChange={e=>{const file=e.target.files?.[0];e.target.value='';receivePhoto(file);}}/>
      <div id="journey-tool" hidden={mode==='route'}>
        <div className="tool-heading"><h2>{t(mode==='card'?'companion':'signCheck')}</h2>
          <button type="button" aria-label={t('closeTool')} title={t('closeTool')} onClick={()=>openTool('route')}>×</button></div>
        <div hidden={mode!=='camera'} id="sign-check">
          {shot && <img className="captured-sign" src={shot.url} alt={t('signPreview')}/>}
          {shot && props.busy && <p role="status">{t('readingSign')}</p>}
          {shot && !props.busy && props.notice && <p role="status">{t(props.notice)}</p>}
          {missingReading && helpPhrase && <blockquote className="ko-card" lang="ko">{helpPhrase}</blockquote>}
          {canCheck ? <CheckPanel key={'sign-'+trip.index} t={t} lang={lang} trip={trip} step={transit ? step : exiting ? previous : following}
            ui={ui} capabilities={capabilities} on={photoActions} approach={approach || exiting}
            capture={()=>cameraRef.current?.click()} hideResult={Boolean(shot && shot.revision===trip.rev)}/>
            : <><p>{t('walkPhotoHint')}</p><button className="secondary" onClick={()=>openTool('card')}>{t('showCard')}</button></>}
        </div>
        <div hidden={mode!=='card'}><Companion key={trip.id} trip={trip} phase={phase} task={task}
          detail={(task?.title || t(phase))+' · '+detail} t={t} on={on} gpsAlert={offRoute}/>
          {shot && <button type="button" className="link" onClick={()=>openTool('camera')}>{t('viewPhotoAgain')}</button>}</div>
      </div>
      {ui.resumed && <p className="notice resumed" role="status">{t('keptDest')} · {trip.destination.name}</p>}
      <div className="current-sector"><small>{t('stepLabel')} {trip.index+1} / {trip.route.steps.length}</small>
        <h1 tabIndex={-1}>{task?.title || t(phase)}</h1>
        <p>{detail}</p>
        {task && <small>{t('transfers')} {cursor+1} / {transferTasks.length}
          {transfer.positions && cursor!==1 && <> · {t('doorFormat')} <a href={doorSource} target="_blank" rel="noreferrer">{t('doorCredit')}</a></>}
        </small>}
        {transit && !task && <>
          <StageToggle train={step.type==='subway'} aboard={trip.aboard===true} t={t} on={on}/>
          <div className="stage-feedback" role="status">
            <strong>{t(trip.aboard?'onboardCheck':step.type==='subway'?'platformCheck':'busStopCheck')}</strong>
            {nextName && <span>{t(updating?'liveNext':'firstScheduled')} · {nextName}</span>}
            {trip.aboard && <span>{t('off')} · {both(step.to,step.toKo,lang)}</span>}
            {trip.aboard && exitDoor && <span>{t('doorOff')} · {exitDoor}</span>}
          </div></>}
        {transit && step.stopCode && <small>{t('stopNumber')} · {step.stopCode}</small>}
        {trip.aboard && <p className="remaining" aria-live="polite">{Number.isInteger(remaining)
          ? t('remainingStops')+' '+remaining : totalStops>1 ? t('plannedStops')+' '+(totalStops-1) : t('waitStopFix')}</p>}
        {gps.walkArrived && <p>{t('walkArrived')}</p>}
      </div>
      {offRoute && <div className="deviation-event" role="alert">
        <strong>{t(gps.state==='stopReverse'?'reverseTitle':'offRouteTitle')}</strong>
        <p>{t(trip.aboard?'offRouteAboard':'offRouteBefore')}</p>
        <button className="primary" onClick={on.gpsReroute}>{t(trip.aboard?'rerouteGotOff':'rerouteGps')}</button></div>}
      {pendingAlight ? <p className="notice">{t('mustAlightNote')}</p> : !offRoute &&
        <Primary label={task?.button || t(transit ? (trip.aboard?'confirmExit':'boardNow') : approach ? 'platformReached':'nextStep')}
          onClick={advance}/>}
      <WholeStopList steps={trip.route.steps} t={t} lang={lang}/>
      <Sectors trip={trip} t={t} lang={lang} gps={gps} />
      <details className="bus-monitor"><summary>{t('locationMonitor')}{gps.active?' · '+t('watchingGps'):''}</summary>
        {canMonitor && <button type="button" className="secondary" onClick={gps.active?on.gpsStop:on.gpsStart}>
          {t(gps.active?'gpsStop':props.testPoint?'testMonitor':'monitorStart')}</button>}
        <p role="status">{canMonitor ? (gps.state?t(gps.state):'') : t('gpsAccess')}</p>
        {gps.active && Number.isFinite(gps.accuracy) && <small>{props.testPoint?t('testAccuracy'):t('gpsAccuracy')+' · '+gps.accuracy+' m'}</small>}
      </details>
      {walk && <details className="guide-detail"><summary>{t('walkTarget')} · {walk.name}</summary><div className="inline">
        <button type="button" className="secondary" onClick={()=>on.focus('walk')}>{t('showOnMap')}</button>
        <button type="button" className="secondary" onClick={()=>on.measure('walk')}>{t('measure')}</button></div><Distance t={t} here={ui.here} target={walk}/></details>}
    </section>
      <Fold t={t} title={t('toolsMore')} className="extra-tools" open={replan.open || nearby ? true : undefined}>
      <details className="help" open={replan.open || undefined}>
        <summary>{t('replan')}</summary>
        <PlacePicker t={t} field="origin" {...replan} />
        <Primary label={t('start')} onClick={on.reroute} disabled={!replan.chosen} />
      </details>

      <details className="help" open={nearby ? true : undefined}>
        <summary>{t('nearby')}</summary>
        <div className="inline">
          {['tourism', 'police', 'hospital'].map(key => <button key={key} type="button" className="secondary" onClick={() => on.nearby(key)}>{t(key)}</button>)}
        </div>
        {nearby && <p className="notice">{t(ui.facilityScope === 'ahead' ? 'aheadScope' : 'localScope')}</p>}
        {nearby && (nearby.length ? (
          <div className="facilities">
            {nearby.map((place, i) => (
              <article key={i} className="facility">
                <strong>{place.name}</strong><small>{place.address}</small>
                {ui.focus === 'place' + i && <Distance t={t} here={ui.here} target={place} />}
                <div className="inline">
                  <button type="button" className="secondary" onClick={() => on.focus('place' + i)}>{t('showOnMap')}</button>
                  <button type="button" className="secondary" onClick={() => on.resumeFrom(place)}>{t('visitDone')}</button>
                </div>
              </article>
            ))}
          </div>
        ) : <p>{t('noPlaces')}</p>)}
      </details>
      <button type="button" className="link" onClick={on.clear}>{t('newTrip')}</button></Fold>
    </>;
}
