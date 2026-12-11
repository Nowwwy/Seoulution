import { PlaceResults } from './PlacePicker.jsx';

export function ExploreSearch({t,query,onQuery,onSearch,onPin,disabled}) {
  return <div className="explore-search">
    <form role="search" onSubmit={event=>{event.preventDefault();onSearch();}}>
      <span className="ui-icon icon-search" aria-hidden="true"/>
      <input type="search" aria-label={t('placeSearch')} placeholder={t('placeHint')} value={query}
        minLength={2} required maxLength={100} disabled={disabled} onChange={event=>onQuery(event.target.value)}
        enterKeyHint="search" autoComplete="off"/>
      <button type="submit" disabled={disabled || query.trim().length<2}>{t('search')}</button>
    </form>
    {onPin && <button type="button" className="explore-pin" disabled={disabled} onClick={onPin}>{t('chooseMap')}</button>}
  </div>;
}

export function ExploreDetails({t,selected,results,demo,onChoose,onAssign,onBack,onDismiss}) {
  if (selected) return <section className="panel place-detail">
    {onDismiss && <button type="button" className="back-link" onClick={onDismiss}>← {t('cancelPin')}</button>}
    {results?.length>0 && <button type="button" className="back-link" onClick={onBack}>← {t('backResults')}</button>}
    <h1 tabIndex={-1}>{selected.name}</h1>
    {selected.address && <p>{selected.address}</p>}
    <div className="place-actions">
      <button type="button" className="secondary" onClick={()=>onAssign('origin')}>{t('setOrigin')}</button>
      <button type="button" className="primary" onClick={()=>onAssign('destination')}>{t('setDestination')}</button>
    </div>
  </section>;
  if (!results) return null;
  return <section className="panel explore-results">
    <h1 tabIndex={-1}>{t('searchResults')}</h1>
    <PlaceResults t={t} field="origin" demo={demo} results={results} onChoose={onChoose}/>
  </section>;
}
