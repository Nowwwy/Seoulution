import { forwardRef, useImperativeHandle, useRef, useState } from 'react';

const MIN_MAP = 14;
const MAX_MAP = 100;
const limit = value => Math.max(MIN_MAP, Math.min(MAX_MAP, Math.round(value)));

const PEEK_MAP=82;
const OPEN_MAP=39;

export default forwardRef(function JourneyLayout({ planning, t, children, browseIdle, sheetScope, compactGuide },ref) {
  const layout = useRef(null);
  const drag = useRef(null);
  const suppressClick = useRef(false);
  const [manual,setManual]=useState(null);
  const setManualShare=value=>setManual(value===null?null:{scope:sheetScope,value});
  const chosen=manual?.scope===sheetScope ? manual.value : null;
  const peek=Boolean(compactGuide && chosen===null);
  const share=chosen ?? (peek ? PEEK_MAP : browseIdle ? 63 : planning ? 49 : OPEN_MAP);
  useImperativeHandle(ref,()=>({expand:()=>setManualShare(Math.min(share,OPEN_MAP))}));

  function sheetStart(event) {
    if (!peek || !window.matchMedia('(max-width:730px)').matches || !event.target.closest('.journey-summary')) return;
    startDrag(event);
  }

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0) return;
    const handle = event.currentTarget;
    const available = layout.current.clientHeight - layout.current.querySelector('.sheet-bar').offsetHeight;
    if (available <= 0) return;
    drag.current = { id: event.pointerId, start: event.clientY, share:layout.current.querySelector('.map-pane').offsetHeight*100/available, available, moved: false };
    handle.setPointerCapture(event.pointerId);
  }

  function resize(event) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const distance = event.clientY - active.start;
    if (!active.moved && Math.abs(distance) < 3) return;
    active.moved = true;
    setManualShare(limit(active.share + distance * 100 / active.available));
  }

  function finishDrag(event) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    if (event.type === 'pointerup') {
      // Resizing can put an action under the finger before the browser sends its click.
      suppressClick.current=true;
      resize(event);
      if (!active.moved) setManualShare(peek ? OPEN_MAP : null);
      else if (compactGuide) {
        const released=limit(active.share+(event.clientY-active.start)*100/active.available);
        if (released>=PEEK_MAP-5 && released<MAX_MAP) setManualShare(null);
      }
    }
    drag.current = null;
  }

  function useKeyboard(event) {
    const positions = {
      ArrowUp: limit(share - 10), ArrowDown: limit(share + 10),
      Home: MIN_MAP, End: MAX_MAP, Enter: null, ' ': null,
    };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    setManualShare(positions[event.key]);
  }

  return <div ref={layout} className={'live-layout ' + (planning ? 'planning-layout' : 'guiding-layout')}
    onPointerDownCapture={()=>{suppressClick.current=false;}}
    onClickCapture={event=>{
      if (suppressClick.current && event.detail>0) {
        event.preventDefault(); event.stopPropagation(); suppressClick.current=false;
      }
    }}
    onPointerDown={sheetStart} onPointerMove={resize} onPointerUp={finishDrag}
    onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}
    data-peek={peek || undefined} data-browse-idle={browseIdle || undefined}
    data-map-only={share === MAX_MAP || undefined}
    style={{ '--map-row': share + 'fr', '--guide-row': (100 - share) + 'fr' }}>
    {children}
    <div className="sheet-bar">
      <button type="button" onClick={() => setManualShare(MIN_MAP)} disabled={share === MIN_MAP}>
        <span aria-hidden="true">↑</span> {t('expandGuide')}
      </button>
      <div className="sheet-grip" role="separator" tabIndex={0} aria-orientation="horizontal"
        aria-label={t('resizeSheet')} title={t('resizeSheet')}
        aria-controls="city-map route-sheet" aria-valuemin={MIN_MAP} aria-valuemax={MAX_MAP}
        aria-valuenow={share} aria-valuetext={t('mapLabel') + ' ' + share + '%'}
        onPointerDown={startDrag} onKeyDown={useKeyboard}>
        <span aria-hidden="true" />
      </div>
      <button type="button" onClick={() => setManualShare(MAX_MAP)} disabled={share === MAX_MAP}>
        <span aria-hidden="true">↓</span> {t('expandMap')}
      </button>
    </div>
  </div>;
});
