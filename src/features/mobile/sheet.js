// Safari can pan and shrink just the visual viewport while an input has focus.
export function trackSearchKeyboard(root) {
  const viewport = window.visualViewport;
  if (!viewport) return;
  let frame;
  function sync() {
    const id = document.activeElement?.id;
    const editing = ['origin','destination','place-query'].includes(id);
    if (!editing || Math.abs(viewport.scale - 1) > .01 || window.innerHeight - viewport.height < 80) {
      delete root.dataset.keyboard;
      root.style.removeProperty('--visible-height');
      root.style.removeProperty('--visible-top');
      return;
    }
    root.dataset.keyboard = id === 'place-query' ? 'map' : 'route';
    root.style.setProperty('--visible-height', viewport.height + 'px');
    root.style.setProperty('--visible-top', viewport.offsetTop + 'px');
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(sync);
  }
  viewport.addEventListener('resize',schedule);
  viewport.addEventListener('scroll',schedule);
  root.addEventListener('focusin',schedule);
  root.addEventListener('focusout',schedule);
}

export function sheetBounds(height, mapMinimum = 248) {
  // On short viewports keep the form open even with the browser bars visible.
  const max = Math.min(height, Math.max(216, height - mapMinimum));
  const min = Math.min(116, max);
  const base = Math.min(max, Math.max(260, Math.min(310, height * .35)));
  return { min, base, max };
}
export function clampSheet(value, height, mapMinimum = 248) {
  const { min, max } = sheetBounds(height,mapMinimum);
  return Math.max(min, Math.min(max, value));
}
export function guidanceSheetBounds(height) {
  const max=Math.min(height,Math.max(216,height-220)),min=Math.min(184,max);
  return {min,max,base:Math.min(max,Math.max(348,Math.min(360,height*.40)))};
}
export function mountSheet(screen, view) {
  if (!screen) return () => {};
  const bounds=screen.classList.contains('guidance-mode')?guidanceSheetBounds:sheetBounds;
  let plannerResults;
  const sheet = screen.querySelector('.route-sheet'), handle = screen.querySelector('.sheet-handle');
  const topBar = screen.querySelector('.map-topbar');
  const mapControlsHeight = () => topBar.offsetTop + topBar.offsetHeight + 70;
  let drag = null, moved = false, height = screen.clientHeight, frame, contentMax = 0, disposed = false;
  const update = value => {
    // A landscape side panel or an open software keyboard owns the entire pane.
    // Keep the user's portrait drag position for when they return.
    if (!handle.offsetHeight) {
      screen.classList.remove('sheet-collapsed','sheet-expanded');
      return;
    }
    const limits = bounds(height);
    const max = Math.max(limits.max,contentMax,plannerResults ? height - mapControlsHeight() : 0);
    view.sheetHeight = Math.max(limits.min,Math.min(max,value));
    // CSSOM property updates are compatible with the application's strict CSP.
    screen.style.setProperty('--sheet-height', `${view.sheetHeight}px`);
    const { min } = limits;
    handle.setAttribute('aria-valuenow', Math.round(view.sheetHeight));
    handle.setAttribute('aria-valuemin', Math.round(min)); handle.setAttribute('aria-valuemax', Math.round(max));
    screen.classList.toggle('sheet-collapsed', view.sheetHeight < 210);
    screen.classList.toggle('sheet-expanded', view.sheetHeight > bounds(height).base + 40);
  };
  const fitContent = () => {
    if(disposed || drag || !handle.offsetHeight || !screen.classList.contains('guidance-mode') || view.sheetHeight<210)return;
    const content=screen.querySelector('.sheet-content');
    if(!content?.querySelector('.active-guidance'))return;
    const overflow=Math.max(0,content.scrollHeight-content.clientHeight);
    if(overflow<2)return;
    const needed=Math.ceil(view.sheetHeight+overflow+2);
    contentMax=Math.max(bounds(height).max,Math.min(height-mapControlsHeight(),needed));
    if(view.sheetHeight>=contentMax)return;
    screen.classList.add('sheet-dragging');update(Math.min(needed,contentMax));
    sheet.getBoundingClientRect();screen.classList.remove('sheet-dragging');
  };
  const down = event => {
    drag = { y: event.clientY, start: sheet.getBoundingClientRect().height };
    moved = false; handle.setPointerCapture(event.pointerId); screen.classList.add('sheet-dragging');
  };
  const move = event => {
    if (!drag) return;
    const delta = drag.y - event.clientY;
    if (Math.abs(delta) > 4) moved = true;
    update(drag.start + delta);
  };
  const up = () => {
    if (!drag) return;
    drag = null; screen.classList.remove('sheet-dragging');
    const limits = bounds(height), snaps = [limits.min,limits.base,limits.max];
    update(snaps.reduce((a,b) => Math.abs(b-view.sheetHeight) < Math.abs(a-view.sheetHeight) ? b : a));fitContent();
  };
  const click = () => {
    if (moved) { moved = false; return; }
    update(view.sheetHeight > bounds(height).base + 40 ? bounds(height).base : bounds(height).max);
  };
  const keydown = event => {
    const b = bounds(height), actions = { ArrowUp: view.sheetHeight + 50, ArrowDown: view.sheetHeight - 50, Home: b.min, End: b.max };
    if (event.key in actions) { event.preventDefault(); update(actions[event.key]); }
  };
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const old = height; height = screen.clientHeight;contentMax=0;
      // Measure wrapped station names at the new viewport size, after the sheet reaches its new height.
      screen.classList.add('sheet-dragging');
      update(!view.sheetHeight || Math.abs(view.sheetHeight-bounds(old).base) < 2 ? bounds(height).base : view.sheetHeight);
      sheet.getBoundingClientRect();
      if (plannerResults) fitPlanner();
      fitContent();
      if (!drag) screen.classList.remove('sheet-dragging');
    });
  });
  // Mount directly at the saved height; language changes must not animate from CSS defaults.
  screen.classList.add('sheet-dragging');
  update(view.sheetHeight || bounds(height).base);
  const fitPlanner = () => {
    const wasOpen = Boolean(plannerResults);
    plannerResults=screen.querySelector('.inline-results:not([hidden]),.planner-recommendations');
    if(plannerResults) {
      const content=screen.querySelector('.sheet-content');
      const cards=plannerResults.querySelector('.planner-candidates');
      const innerOverflow=cards ? cards.scrollHeight-cards.clientHeight :
        Math.max(0,Math.min(plannerResults.scrollHeight,154)-plannerResults.clientHeight);
      const needed=Math.ceil(content.scrollHeight+innerOverflow+handle.offsetHeight);
      update(Math.max(bounds(height).base,needed));
    } else if(wasOpen) update(bounds(height).base);
  };
  fitPlanner();
  sheet.getBoundingClientRect();fitContent();
  screen.classList.remove('sheet-dragging');
  handle.addEventListener('pointerdown',down); handle.addEventListener('pointermove',move); handle.addEventListener('pointerup',up); handle.addEventListener('pointercancel',up); handle.addEventListener('click',click); handle.addEventListener('keydown',keydown); resize.observe(screen);
  const contentResize=new ResizeObserver(fitContent);
  const measured=screen.querySelector('.active-guidance');if(measured)contentResize.observe(measured);
  screen.querySelectorAll('.guidance-locations,.color-route-launcher').forEach(node=>contentResize.observe(node));
  document.fonts?.ready.then(()=>{if(!disposed)fitContent();});
  const cleanup = () => { disposed=true;contentResize.disconnect();resize.disconnect(); cancelAnimationFrame(frame); handle.removeEventListener('pointerdown',down); handle.removeEventListener('pointermove',move); handle.removeEventListener('pointerup',up); handle.removeEventListener('pointercancel',up); handle.removeEventListener('click',click); handle.removeEventListener('keydown',keydown); };
  cleanup.fitPlanner = fitPlanner;
  return cleanup;
}
