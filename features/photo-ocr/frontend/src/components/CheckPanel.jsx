// Direction check panel: boarding state, verdict card, re-check loop, Korean card and free question.
// It only draws what the server returned. It never decides a direction itself.
import { checkView } from '../lib/checkView.js';
import { both } from '../i18n.js';
import Distance from './Distance.jsx';
import RouteStrip from './RouteStrip.jsx';

const circled = ['①', '②', '③', '④'];
const tone = r => ['reverse', 'stopMismatch', 'directionMismatch', 'placeMismatch'].includes(r.status) ? 'reverse' : r.status === 'unknown' ? 'unknown' : 'match';

function Evidence({ t, ev, stations, source }) {
  if (!ev) return null;
  const parts = [['evLine', ev.line], ['evCurrent', ev.current], ['evNext', ev.next], ['toward', ev.toward], ['evStop', ev.stop]].filter(([, v]) => v);
  return (
    <p className="evidence"><small>{t(source === 'photo' ? 'evidence' : 'typedClue')}</small>
      {parts.map(([k, v]) => <span key={k}>{t(k)} <b lang="ko">{v}</b></span>)}
      {stations?.length > 0 && <span>{t('signNames')} <b lang="ko">{stations.join(' · ')}</b></span>}
      {!parts.length && !stations?.length && <span>{t('noSignClue')}</span>}
    </p>
  );
}

function Recovery({t, lang, recovery, on, onboard}) {
  const {origin, destination, route} = recovery;
  return <section className="photo-recovery" aria-label={t('recoveryRoute')}>
    <strong>{t(onboard ? 'afterAlightingRoute' : 'recoveryRoute')}</strong>
    {route ? <>
      <p>{origin.name} → {destination} · {route.minutes} {t('minutes')}</p>
      <RouteStrip steps={route.steps} origin={origin.name} destination={destination} t={t} lang={lang}/>
      <ol>{route.steps.filter(step=>step.type!=='walk').map((step,i)=>
        <li key={i}>{(step.lines || []).join(' / ')} · {both(step.from,step.fromKo,lang)} → {both(step.to,step.toKo,lang)}</li>)}</ol>
    </> : <p>{t('recoveryPending')}</p>}
    <button type="button" className="primary primary-action wide" onClick={onboard ? on.alight : ()=>on.resumeFrom(origin)}>
      {t(onboard ? 'alight' : route ? 'useRecovery' : 'retryRecovery')}
    </button>
  </section>;
}

function Verdict({ t, lang, step, r, capabilities, ui, on }) {
  const needsHelp = Boolean(checkView(r).autoCard) && !r.currentChoices?.length;
  const photo = r.source === 'photo';
  const decided = photo && step.type === 'subway' && (Boolean(r.photoContext) || r.status === 'match' || r.status === 'reverse' || Boolean(r.pointToSide));
  let head = null;
  let tail = null;
  if (r.next === 'alight') {
    head = <><p className="eyebrow">{t('getOffAt')}</p><strong className="big-station">{both(r.location.name, r.location.nameKo, lang)}</strong></>;
    tail = !r.recovery && <button type="button" className="primary primary-action wide" onClick={on.alight}><span>{t('alight')}</span><span className="ui-icon icon-arrow" aria-hidden="true" /></button>;
  } else if (r.next === 'findPlatform' && r.expected) {
    head = <><p className="eyebrow">{t('boardSide')}</p><strong className="big-station">{both(r.expected.name, r.expected.nameKo, lang)}</strong></>;
  } else if (r.next === 'walkToStop') {
    const target = r.stopTarget ?? { name: step.from, nameKo: step.fromKo, ars: step.stopCode };
    head = <>
      <p className="eyebrow">{t('plannedStop')}</p>
      <strong className="big-station">{both(target.name, target.nameKo, lang)}</strong>
      {target.ars && <p className="stop-number">{t('stopNumber')} <b>{target.ars}</b></p>}
    </>;
    if (r.stopTarget) {
      tail = <>
        <div className="inline">
          <button type="button" className="secondary" onClick={() => on.focus('stopTarget')}>{t('showOnMap')}</button>
          <button type="button" className="secondary" onClick={() => on.measure('stopTarget')}>{t('measure')}</button>
        </div>
        {r.observedStop && <p>{t('scannedStop')} · {r.observedStop.name} ({r.observedStop.ars})</p>}
        <Distance t={t} here={ui.here || r.observedStop} target={r.stopTarget} />
      </>;
    }
  }
  return (
    <div className={'result verdict ' + tone(r)} id="verdict" role="status" tabIndex={-1}>
      {!decided && <div className="result-meta">
        <span className="badge">{t('src_' + r.source)}</span>
        {r.sign && <span className="badge prepared">{t('preparedBadge')}</span>}
        {r.sign?.synthetic && <span className="badge mock">{t('synthetic')}</span>}
        {capabilities.mock && <span className="badge mock">{t('mock')}</span>}
      </div>}
      {r.sign && <img className="sign-shot" src={'/api/signs/' + encodeURIComponent(r.sign.id)} alt={r.sign.label} lang="ko" />}
      {photo && <p className="say">{r.say.text}</p>}
      {!decided && head}
      {r.reason === 'boardTarget' && !r.pointToSide && <fieldset>
        <legend>{t('boardCheckNext')}</legend>
        <div className="inline">{[r.board.forward, r.board.opposite].map(s =>
          <button type="button" className="secondary" key={s.nameKo} onClick={()=>on.confirmPhoto(undefined,s.nameKo)}>
            {both(s.name,s.nameKo,lang)}
          </button>)}</div>
      </fieldset>}
      {r.currentChoices?.length > 0 && <fieldset>
        <legend>{t(r.stationCandidate ? 'confirmNextAndCurrent' : 'currentOrPrevious')}</legend>
        <div className="inline">{r.currentChoices.map(stop => <button type="button" className="secondary"
          key={stop.nameKo} onClick={() => on.confirmPhoto(stop.nameKo)}>{both(stop.name, stop.nameKo, lang)}</button>)}</div>
      </fieldset>}
      {r.stationCandidate && !r.currentChoices?.length && <button type="button" className="secondary wide"
        onClick={() => on.confirmPhoto()}>
        {t('confirmDisplayedNext')} · {r.stationCandidate}
      </button>}
      {!photo && <p className="say">{r.say.text}</p>}
      {lang !== 'ko' && r.source !== 'photo' && <p className="say-ko" lang="ko">{r.say.ko}</p>}
      {r.busDirection && <p className="evidence">
        {t('busVerified')} <b>{r.busDirection.line}</b> · <b lang="ko">{r.busDirection.nextKo}</b>
      </p>}
      {!decided && r.reader === 'device' && <small>{t('localOcr')}</small>}
      {decided ? <details className="manual-fold"><summary>{t('evidence')}</summary>
        <Evidence t={t} ev={r.evidence} stations={r.readStations} source={r.source}/></details>
        : <Evidence t={t} ev={r.evidence} stations={r.readStations} source={r.source}/>}
      {r.source === 'photo' && r.status === 'unknown' && !r.board && !r.confirmedPair && r.evidence && r.expected && <p><small>{both(step.from, step.fromKo, lang)} · {t('firstAfterBoarding')}</small> <b>{both(r.expected.name, r.expected.nameKo, lang)}</b></p>}
      {r.recovery && <Recovery t={t} lang={lang} recovery={r.recovery} onboard={r.onboard} on={on}/>}
      {needsHelp && <>
        <small>{r.card.prompt}</small>
        <blockquote className="ko-card" lang="ko">{r.card.ko}</blockquote>
        <button type="button" className="secondary wide" onClick={() => on.openCard(r.card)}>{t('showCard')}</button>
      </>}
      {tail}
    </div>
  );
}

function LiveTrains({ t, ui, capabilities, on }) {
  const trains = ui.trains;
  if (!trains?.length) return null;
  return (
    <div className="live-trains" role="group" aria-labelledby="live-title">
      <p className="live-head">
        <strong id="live-title">{t('liveTitle')}</strong>
        <span lang="ko">{trains[0].toward}</span> {t('liveToward')}
        {capabilities.mock && <span className="badge mock">{t('mock')}</span>}
        <button type="button" className="link" onClick={on.arrivals}>{t('liveRefresh')}</button>
      </p>
      <ul>
        {trains.map((train, i) => (
          <li key={i}><b>{t('liveToPre')}<span lang="ko">{train.destination}</span>{t('liveToPost')}</b> <small lang="ko">{train.message}</small></li>
        ))}
      </ul>
      <small>{t('liveNote')}</small>
    </div>
  );
}

function PreparedSigns({ t, signs, on }) {
  if (!signs.length) return null;
  return (
    <details className="prepared-signs">
      <summary>{t('preparedTitle')}</summary>
      <small>{t('preparedNote')}</small>
      <div className="sign-list">
        {signs.map(s => (
          <button key={s.id} type="button" className="sign-choice" onClick={() => on.sign(s.id)}>
            <img src={'/api/signs/' + encodeURIComponent(s.id)} alt="" loading="lazy" />
            <span lang="ko">{s.label}</span>
          </button>
        ))}
      </div>
    </details>
  );
}

function Clarify({ t, lang, list, on }) {
  if (list === null) return <div className="clarify" aria-busy="true"><p>{t('busy')}</p></div>;
  if (!list.length) {
    return (
      <div className="clarify">
        <p>{t('noCandidates')}</p>
        <button type="button" className="secondary wide" onClick={on.unsure}>{t('unsure')}</button>
      </div>
    );
  }
  return (
    <div className="clarify" role="group" aria-labelledby="clarify-title">
      <p id="clarify-title"><strong>{t('arrowChoice')}</strong></p>
      <div className="candidates">
        {list.map((c, i) => (
          <button key={c.id ?? i} type="button" className="choice candidate" onClick={() => on.choice(c)}>
            <span className="num">{circled[i]}</span>
            <span><strong>{lang === 'ko' ? c.nameKo : c.name}</strong>{lang !== 'ko' && c.nameKo !== c.name && <small lang="ko">{c.nameKo}</small>}</span>
          </button>
        ))}
      </div>
      <div className="inline">
        <button type="button" className="secondary" onClick={on.unsure}>{t('noneListed')}</button>
        <button type="button" className="secondary" onClick={on.unsure}>{t('unsure')}</button>
      </div>
    </div>
  );
}

export default function CheckPanel({ t, lang, trip, step, ui, capabilities, on, approach = false, capture, hideResult }) {
  const train = step.type === 'subway';
  const aboard = trip.aboard === true;
  const r = hideResult ? null : trip.result;
  const showClarify = train && (!r || (r.status==='unknown' && !r.board)) && (r?.next === 'clarify' || ui.candidates !== undefined);
  const upload = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) on.photo(file);
  };
  const asking = r?.next === 'ask';

  const submitClue = event => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('clue');
    on.check(r?.reason === 'needCurrent'
      ? { source: 'manual', current: value, value: r.observedNext }
      : { source: 'manual', value });
  };
  return (
    <section className="result live-check">
      {r && <Verdict t={t} lang={lang} step={step} r={r} capabilities={capabilities} ui={ui} on={on} />}
      <p>{t(aboard ? 'onboardCheck' : train ? 'platformCheck' : 'busStopCheck')}</p>
      {ui.photoFallback && <p className="notice">{t('photoChoose')}</p>}
      {showClarify && <Clarify t={t} lang={lang} list={ui.candidates ?? null} on={on} />}

      {train && !approach && !aboard && <LiveTrains t={t} ui={ui} capabilities={capabilities} on={on} />}

      <details className="manual-fold" open={asking || undefined}><summary>{t('typeClue')}</summary>
      <form className={'manual' + (asking ? ' asking' : '')} onSubmit={submitClue} key={trip.rev}>
        <label>{r?.reason === 'needCurrent' ? t('currentOrPrevious') : t(train ? 'next' : 'stop')}
          <input name="clue" id="clue" required maxLength={100} autoComplete="off"
            {...(train ? {} : { inputMode: 'numeric', pattern: '[0-9]{2}-?[0-9]{3}' })} />
        </label>
        <button className="secondary">{t('verifyBtn')}</button>
      </form></details>

      {!train && !aboard && <div className="photo-row">
        {[true, false].map(camera => <label key={String(camera)} className="upload">{t(camera ? 'qrCamera' : 'qrAlbum')}
          <input type="file" accept="image/*" capture={camera ? 'environment' : undefined} data-kind="qr" onChange={event => {
            const file = event.target.files?.[0]; event.target.value = ''; if (file) on.qr(file);
          }} />
        </label>)}
      </div>}
      {!train && !aboard && capabilities.mock && <details className="prepared-signs">
        <summary>{t('qrDemo')}</summary>
        <div className="qr-examples">{['02151', '02150'].map(number =>
          <a key={number} href={'/demo/stop-' + number + '.png'} download>
            <img src={'/demo/stop-' + number + '.png'} alt={'QR ' + number} />{number} ↓
          </a>)}</div>
      </details>}
      {(capabilities.photo || train) && <>
        {capabilities.photo && !capabilities.mock && <small>{t(capabilities.localOcr ? 'freeReader' : 'photoNotice')}</small>}
        <div className="photo-row">
          <button type="button" className="upload" onClick={capture}>{t('camera')}</button>
          <label className="upload">{t('photo')}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} />
          </label>
          {capabilities.mock && <button type="button" className="secondary" onClick={on.samplePhoto}>{t('samplePhoto')}</button>}
        </div>
        <PreparedSigns t={t} signs={(capabilities.signs || []).filter(s => s.type === step.type)} on={on} />
        {capabilities.mock
          ? <label className="mock-photo">{t('mockPhoto')}{' '}
              <select value={ui.mockOutcome} onChange={e => on.mockOutcome(e.target.value)}>
                {['reverse', 'correct', 'blurry', 'conflict'].map(o => <option key={o} value={o}>{t('mock_' + o)}</option>)}
              </select>
            </label>
          : null}
      </>}

      {!capabilities.photo && <p className="photo-unavailable">{t(train?'photoManual':'photoOff')}</p>}
      {train && !showClarify && <button type="button" className="link" onClick={on.hardToRead}>{t('hardToRead')}</button>}

    </section>
  );
}

export function StageToggle({train,aboard,t,on}) {
  return <fieldset className="stage-toggle">
        <legend>{t('stage')}</legend>
        <button type="button" className="seg" aria-pressed={!aboard} onClick={() => on.stage(false)}>{t(train ? 'onPlatform' : 'atStop')}</button>
        <button type="button" className="seg" aria-pressed={aboard} onClick={() => on.stage(true)}>{t('aboard')}</button>
      </fieldset>;
}
