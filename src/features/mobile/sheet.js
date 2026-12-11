export function sheetBounds(height, mapMinimum = 248) {
  // Leave room for the floating search, 90px zoom controls and attribution.
  const max = Math.max(180, height - mapMinimum);
  const min = Math.min(116, max);
  const base = Math.min(max, Math.max(304, Math.min(360, height * .4)));
  return { min, base, max };
}
export function clampSheet(value, height, mapMinimum = 248) {
  const { min, max } = sheetBounds(height,mapMinimum);
  return Math.max(min, Math.min(max, value));
}
export function mountSheet(screen, view) {
  if (!screen) return () => {};
  const mapMinimum=screen.classList.contains('guidance-mode')?300:248;
  const sheet = screen.querySelector('.route-sheet'), handle = screen.querySelector('.sheet-handle');
  let drag = null, moved = false, height = screen.clientHeight, frame;
  const update = value => {
    view.sheetHeight = clampSheet(value, height,mapMinimum);
    // CSSOM property updates are compatible with the application's strict CSP.
    screen.style.setProperty('--sheet-height', `${view.sheetHeight}px`);
    const { min, max } = sheetBounds(height,mapMinimum);
    handle.setAttribute('aria-valuenow', Math.round(view.sheetHeight));
    handle.setAttribute('aria-valuemin', Math.round(min)); handle.setAttribute('aria-valuemax', Math.round(max));
    screen.classList.toggle('sheet-collapsed', view.sheetHeight < 210);
    screen.classList.toggle('sheet-expanded', view.sheetHeight > sheetBounds(height,mapMinimum).base + 40);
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
    const bounds = sheetBounds(height,mapMinimum), snaps = [bounds.min,bounds.base,bounds.max];
    update(snaps.reduce((a,b) => Math.abs(b-view.sheetHeight) < Math.abs(a-view.sheetHeight) ? b : a));
  };
  const click = () => {
    if (moved) { moved = false; return; }
    update(view.sheetHeight > sheetBounds(height,mapMinimum).base + 40 ? sheetBounds(height,mapMinimum).base : sheetBounds(height,mapMinimum).max);
  };
  const keydown = event => {
    const b = sheetBounds(height,mapMinimum), actions = { ArrowUp: view.sheetHeight + 50, ArrowDown: view.sheetHeight - 50, Home: b.min, End: b.max };
    if (event.key in actions) { event.preventDefault(); update(actions[event.key]); }
  };
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const old = height; height = screen.clientHeight;
      update(!view.sheetHeight || Math.abs(view.sheetHeight-sheetBounds(old,mapMinimum).base) < 2 ? sheetBounds(height,mapMinimum).base : view.sheetHeight);
    });
  });
  update(view.sheetHeight || sheetBounds(height,mapMinimum).base);
  handle.addEventListener('pointerdown',down); handle.addEventListener('pointermove',move); handle.addEventListener('pointerup',up); handle.addEventListener('pointercancel',up); handle.addEventListener('click',click); handle.addEventListener('keydown',keydown); resize.observe(screen);
  return () => { resize.disconnect(); cancelAnimationFrame(frame); handle.removeEventListener('pointerdown',down); handle.removeEventListener('pointermove',move); handle.removeEventListener('pointerup',up); handle.removeEventListener('pointercancel',up); handle.removeEventListener('click',click); handle.removeEventListener('keydown',keydown); };
}
