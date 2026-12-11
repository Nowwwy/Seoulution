import { both } from '../i18n.js';
import { routeColor, stopsFor } from '../lib/journey.js';

function stopNames(step,lang) {
  const listed=stopsFor(step).map(s=>both(s.name,s.nameKo,lang)).filter(Boolean);
  if (listed.length) return listed;
  return [both(step.from,step.fromKo,lang),both(step.next,step.nextKo,lang),both(step.to,step.toKo,lang)]
    .filter((name,i,all)=>name && all.indexOf(name)===i);
}

export function WholeStopList({steps,t,lang}) {
  const rides=steps.filter(s=>s.type!=='walk');
  if (!rides.length) return null;
  return <details className="whole-stop-list" open>
    <summary>{t('stopsList')}</summary>
    {rides.map((step,i)=><section key={i} style={{'--segment':routeColor(step)}}>
      <strong>{step.lines?.join(' / ') || t(step.type)}</strong>
      <ol>{stopNames(step,lang).map((name,k)=><li key={k}>{name}</li>)}</ol>
    </section>)}
  </details>;
}

export default function RouteStrip({steps,origin,destination,t,lang}) {
  const rides=steps.filter(s=>s.type!=='walk');
  const change=rides.length>1 ? both(rides[0].to,rides[0].toKo,lang) : '';
  return <span className="whole-strip" role="group" aria-label={t('routeDetails')}>
    <span className="whole-track" aria-hidden="true">
      {steps.map((s,i)=>{
        const stopCount=stopsFor(s).length;
        return <span className="whole-leg" key={i} style={{
          '--segment':s.type==='walk'?'var(--walk-bar)':routeColor(s), flexGrow:Math.max(1,stopCount-1),
        }}>{Array.from({length:Math.max(1,stopCount-1)},(_,k)=><i key={k}/>)}</span>;
      })}
    </span>
    <span className="whole-labels">
      <span><small>{t('origin')}</small><strong>{origin}</strong></span>
      {change && <span className="via"><small>{t('routeVia')}{rides.length>2?' · '+(rides.length-1):''}</small><strong>{change}</strong></span>}
      <span><small>{t('destination')}</small><strong>{destination}</strong></span>
    </span>
  </span>;
}
