import Fold from './Fold.jsx';
import {transferAt,transferWords,transferTasks} from '../lib/transfer.js';
import { both } from '../i18n.js';
import { routeColor, stopsFor } from '../lib/journey.js';

export default function Sectors({trip, gps, t, lang}) {
  const steps=trip.route.steps;
  const name=(s,field)=>both(s?.[field],s?.[field+'Ko'],lang);
  return <Fold t={t} className="sector-list" title={t('routeDetails')+' · '+steps.length+' '+t('legs')}>
    <ol>{steps.map((s,i)=>{
      const before=steps.slice(0,i).filter(x=>x.type!=='walk').at(-1);
      const next=steps.slice(i+1).find(x=>x.type!=='walk');
      const walk=s.type==='walk', stops=stopsFor(s);
      const start=walk ? (before ? name(before,'to') : trip.origin.name) : name(s,'from');
      const end=walk ? (next ? name(next,'from') : trip.destination.name) : name(s,'to');
      const here=i===trip.index;
      const transfer=transferAt(steps,i);
      return <li key={i} className={'sector '+s.type+(here?' current':'')} aria-current={here?'step':undefined}>
        <div className="sector-rail"><i aria-hidden="true" style={walk?undefined:{borderColor:routeColor(s)}}/></div>
        <div className="sector-body"><div className="sector-mode"><strong>{walk ? t(next ? before?'transferWalk':'walking' : 'finishWalk') : (s.type==='bus'?t('bus')+' ':'')+(s.lines.join(' / ') || t(s.type))}</strong>
          <small>{s.minutes} {t('minutes')}</small></div>
          <p>{start}{start!==end && <> → {end}</>}</p>
          {walk ? <small>{s.meters} m {next && ' · '+next.lines.join(' / ')}</small> : <>
            <small>{t('boarding')} · {name(s,'from')}{s.entry && ' · '+t('exit')+' '+s.entry}</small>
            <small>{t('toward')} · {name(s,'next') || s.way || '—'}</small>
            {stops.length>1 && <details className="passing-stops"><summary>{t('stopsList')} · {stops.length-1}</summary>
              <ol>{stops.map((station,k)=><li key={k} aria-current={here && gps.stopIndex===k?'location':undefined}>
                {both(station.name,station.nameKo,lang)}{here && gps.stopIndex===k && ' · '+t('locatedHome')}</li>)}</ol></details>}
            <small>{t('off')} · {name(s,'to')}{s.exit && ' · '+t('exit')+' '+s.exit}</small>
            {next && <small className="transfer-line">{t('transfers')} → {next.lines.join(' / ')} · {name(next,'next')}</small>}
          </>}
          {transfer && <ol className="indoor-steps">{transferTasks.map((key,k)=>{
            const item=transferWords(transfer,k,t,lang);
            return <li key={key}><b>{item.title}</b><small>{item.detail}</small></li>;
          })}</ol>}
        </div></li>;
    })}</ol>
  </Fold>;
}
