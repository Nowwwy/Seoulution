import { groupPlaces } from '../lib/journey.js';
const Icon = ({ name }) => <span className={'ui-icon icon-' + name} aria-hidden="true" />;

/** Place search box for origin or destination. Results come from Kakao through the server. */
export default function PlacePicker({ t, field, demo, query, chosen, results, onQuery, onSearch, onChoose, onLocate, onMap, testPoint, compact=false }) {
  const canLocate = field === 'origin' && (testPoint || (navigator.geolocation && window.isSecureContext));
  return (
    <div className="live-picker" data-field={field}>
      <form onSubmit={e => { e.preventDefault(); onSearch(query); }}>
        <Icon name={field} />
        <label>{t(field)}
          <input name="query" required minLength={2} maxLength={100} placeholder={t(field + 'Hint')} value={query ?? ''}
            onChange={e => onQuery(e.target.value)} />
        </label>
        <button className="search-button" title={t('search')} aria-label={t(field) + ' · ' + t('search')}><Icon name="search" /></button>
      </form>
      {chosen && !compact && (
        <p className="notice place-confirmed"><Icon name="check" />
          <span>{chosen.address || t('selectedPlace')}</span>
        </p>
      )}
      {canLocate && <button type="button" className="location-chip" onClick={onLocate}><Icon name="locate" />{t(testPoint ? 'useTestPoint' : 'current')}</button>}
      {onMap && !compact && <button type="button" className="location-chip" onClick={onMap}>{t('chooseMap')}</button>}
      {demo && !compact && !chosen && (!results || !results.length) && <div className="demo-places">
        <small>{t('demoExamples')}</small>
        {['왕십리', '성수', '명동', 'DDP', '홍대'].map((term, i) =>
          <button key={term} type="button" onClick={() => { onQuery(term); onSearch(term); }}>{t('demoPlace' + i)}</button>)}
      </div>}
      <PlaceResults {...{t,field,demo,results,onChoose}} />
    </div>
  );
}


export function PlaceResults({t,field,demo,results,onChoose}) {
  if (!results) return null;
  return (results.length
        ? <div className="place-results">
            {groupPlaces(results).map(group => group.places.length === 1 ? (
              <button key={group.name} type="button" className="choice" onClick={() => onChoose(group.places[0])}>
                <Icon name={field} /><span><strong>{group.name}</strong><small>{group.places[0].address}</small></span><Icon name="chevron" />
              </button>
            ) : <details className="place-group" key={group.name}>
              <summary><strong>{group.name}</strong><small>{t('chooseStopPoint')} · {group.places.length}</small></summary>
              {group.places.map(p => <button key={p.lat + ',' + p.lon + ':' + p.address} type="button" className="choice" onClick={() => onChoose(p)}>{p.address || (p.lat.toFixed(5) + ', ' + p.lon.toFixed(5))}</button>)}
            </details>)}
          </div>
        : <p className="place-empty" role="status" tabIndex={-1}>{t(demo ? 'noDemoPlaces' : 'noPlaces')}</p>);
}
