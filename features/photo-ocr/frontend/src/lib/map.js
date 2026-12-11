const size = 256;
const minZoom = 10;
const maxZoom = 18;
const seoul = { lat:37.556, lon:126.992 };
const clamp = (value,min,max) => Math.max(min, Math.min(max,value));
const positioned = place => Number.isFinite(place?.lat) && Number.isFinite(place?.lon);

export function project({ lat,lon }, zoom) {
  const width = size * 2 ** zoom;
  const angle = clamp(lat,-85.0511,85.0511) * Math.PI / 180;
  return [(lon+180)/360*width, (1-Math.asinh(Math.tan(angle))/Math.PI)/2*width];
}
function unproject(x,y,zoom) {
  const width = size * 2 ** zoom;
  return { lon:x/width*360-180, lat:Math.atan(Math.sinh(Math.PI*(1-2*y/width)))*180/Math.PI };
}
export function mountMap(canvas, onTiles) {
  const events = new AbortController();
  const listen = (type, fn, options = {}) => canvas.addEventListener(type, fn, { ...options, signal: events.signal });
  const ctx = canvas.getContext('2d');
  const tiles = new Map();
  const pointers = new Map();
  let width = 0, height = 0, zoom = 15, center = seoul, frame, template;
  let markers = [], lines = [], stations = [], hitAreas = [];
  let pixelRatio, fitOnResize;
  let reported, tapStart, doubleStart=false, pickOnTap=false, selectPoint, pendingTap;
  function clearPendingTap() {
    if (pendingTap) clearTimeout(pendingTap.timer);
    pendingTap = null;
  }
  function schedule() {
    if (!events.signal.aborted && frame === undefined) frame = requestAnimationFrame(paint);
  }
  function imageAt(x,y,z) {
    const key = z + '/' + x + '/' + y;
    if (tiles.has(key)) return tiles.get(key);
    const img = new Image();
    const entry = { img, status:'loading' };
    tiles.set(key,entry);
    img.onload = () => { entry.status='ready'; schedule(); };
    img.onerror = () => { entry.status='failed'; schedule(); };
    img.src = template.replace('{z}',z).replace('{x}',x).replace('{y}',y);
    return entry;
  }
  function paint() {
    frame = undefined;
    if (!width || !height) return;
    canvas.dataset.zoom = zoom.toFixed(3);
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    ctx.fillStyle = '#edf1ee';
    ctx.fillRect(0,0,width,height);
    const [cx,cy] = project(center,zoom);
    const left = cx-width/2, top = cy-height/2;
    ctx.strokeStyle = '#dfe6e0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -((left % 44 + 44) % 44); x < width; x += 44) { ctx.moveTo(x,0); ctx.lineTo(x,height); }
    for (let y = -((top % 44 + 44) % 44); y < height; y += 44) { ctx.moveTo(0,y); ctx.lineTo(width,y); }
    ctx.stroke();
    let loaded = 0, pending = 0;
    if (template) {
      const tileZoom = Math.round(zoom);
      const count = 2 ** tileZoom;
      const span = size * 2 ** (zoom-tileZoom);
      for (let y = Math.max(0,Math.floor(top/span)); y < count && y*span < top+height; y++) {
        for (let x = Math.max(0,Math.floor(left/span)); x < count && x*span < left+width; x++) {
          const entry = imageAt(x,y,tileZoom);
          if (entry.status === 'loading') pending++;
          if (entry.status === 'ready') {
            const x0 = Math.round(x*span-left), y0 = Math.round(y*span-top);
            ctx.drawImage(entry.img,x0,y0,Math.round((x+1)*span-left)-x0,Math.round((y+1)*span-top)-y0);
            loaded++;
          }
        }
      }
      while (tiles.size > 128) tiles.delete(tiles.keys().next().value);
    }
    const state = loaded ? 'ready' : pending || !template ? 'loading' : 'failed';
    if (state !== reported) { reported=state; onTiles(state); }
    for (const line of lines) {
      ctx.beginPath();
      line.points.forEach(([lat,lon],index) => {
        const [x,y] = project({ lat,lon },zoom);
        if (index) ctx.lineTo(x-left,y-top);
        else ctx.moveTo(x-left,y-top);
      });
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 8;
      ctx.setLineDash([]);
      ctx.stroke();
      // Dashed segments distinguish a pedestrian route from a transit line.
      ctx.setLineDash(line.type === 'walk' ? [7,7] : []);
      ctx.strokeStyle = line.color || (line.type === 'walk' ? '#c2410c' : '#603dc6');
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const labels = [];
    hitAreas = [];
    // Route and search labels take precedence over the station layer.
    for (const marker of [...markers,...(zoom>=15?stations:[])]) {
      const [px,py] = project(marker,zoom);
      const x = px-left, y = py-top;
      if (x < -20 || x > width+20 || y < -20 || y > height+20) continue;
      const station=marker.type==='station';
      if (station && hitAreas.some(a=>Math.hypot(a.x-x,a.y-y)<20)) continue;
      const color = { station:'#326690', pin:'#c2410c', origin:'#126a59', destination:'#613dc8', stop:'#36576b', transfer:'#89551e', location:'#1467be', facility:'#bb4a32', target:'#c2410c' }[marker.type];
      ctx.beginPath();
      ctx.arc(x,y,station ? 6 : marker.type === 'stop' ? 5 : marker.type === 'target' ? 11 : 9,0,Math.PI*2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
      const hit={x,y,marker};
      hitAreas.push(hit);
      if (marker.name && marker.type !== 'facility' && (!station || zoom>=15.5)) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 12px system-ui,sans-serif';
        const label = marker.name.slice(0,36);
        const half = ctx.measureText(label).width/2 + 5;
        const tx = clamp(x,half,width-half);
        if (labels.some(r => Math.abs(r.x-tx) < r.half + half && Math.abs(r.y-y) < 16)) continue;
        labels.push({x:tx, y, half});
        hit.label={left:tx-half,right:tx+half,top:y-30,bottom:y-12};
        ctx.lineWidth = 4;
        ctx.strokeText(label,tx,y-16);
        ctx.fillStyle = '#182d28';
        ctx.fillText(label,tx,y-16);
      }
    }
    const pin=markers.find(marker=>marker.type==='pin');
    if (pin) {
      const [px,py]=project(pin,zoom);
      ctx.beginPath(); ctx.arc(px-left,py-top,13,0,Math.PI*2);
      ctx.lineWidth=4; ctx.strokeStyle='#fff'; ctx.stroke();
      ctx.lineWidth=2; ctx.strokeStyle='#b83d13'; ctx.stroke();
    }
  }
  function move(dx,dy) {
    const [x,y] = project(center,zoom);
    setCenter(unproject(x+dx,y+dy,zoom));
    schedule();
  }
  function setCenter(location) {
    center = { lat:clamp(location.lat,37.27,37.87),lon:clamp(location.lon,126.42,127.53) };
  }
  function changeZoom(amount, x=width/2,y=height/2, targetX=x,targetY=y) {
    const next = clamp(zoom+amount,minZoom,maxZoom);

    const [cx,cy] = project(center,zoom);
    const scale = 2 ** (next-zoom);
    setCenter(unproject((cx+x-width/2)*scale-targetX+width/2,(cy+y-height/2)*scale-targetY+height/2,next));
    zoom = next;
    schedule();
  }
  function fit() {
    if (width < 100 || height < 100) { fitOnResize=true; return; }
    fitOnResize=false;
    const points = [...markers.filter(marker => marker.type !== 'location'),
      ...lines.flatMap(line=>line.points.map(([lat,lon])=>({lat,lon})))];
    if (!points.length) { center=markers.find(marker=>marker.type==='location') || seoul; zoom=15; schedule(); return; }
    if (points.length === 1) { setCenter(points[0]); zoom=15; schedule(); return; }
    const box = points.reduce(([west,east,south,north],p)=>
      [Math.min(west,p.lon),Math.max(east,p.lon),Math.min(south,p.lat),Math.max(north,p.lat)],
      [Infinity,-Infinity,Infinity,-Infinity]);
    const [west,east,south,north] = box;
    for (zoom=16; zoom>minZoom; zoom--) {
      const a=project({ lat:north,lon:west },zoom), b=project({ lat:south,lon:east },zoom);
      if (b[0]-a[0] <= width-86 && b[1]-a[1] <= height-92) break;
    }
    const a=project({ lat:north,lon:west },zoom), b=project({ lat:south,lon:east },zoom);
    setCenter(unproject((a[0]+b[0])/2,(a[1]+b[1])/2,zoom));
    schedule();
  }
  const observer = new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    pixelRatio = Math.min(devicePixelRatio || 1,2);
    canvas.width = Math.max(1,Math.round(width*pixelRatio));
    canvas.height = Math.max(1,Math.round(height*pixelRatio));
    if (fitOnResize) fit();
    schedule();
  });
  observer.observe(canvas);
  function pointerPosition(event) {
    const box = canvas.getBoundingClientRect();
    return [event.clientX-box.left,event.clientY-box.top];
  }
  function pinchGeometry() {
    const [a,b] = pointers.values();
    return {x:(a[0]+b[0])/2, y:(a[1]+b[1])/2, distance:Math.hypot(a[0]-b[0],a[1]-b[1])};
  }
  function placeAt(x,y) {
    let nearest=null, best=15;
    for (const hit of hitAreas) {
      const distance=Math.hypot(x-hit.x,y-hit.y);
      if (distance<best) { nearest=hit.marker; best=distance; }
    }
    if (!nearest) {
      nearest=hitAreas.find(({label})=>label && x>=label.left && x<=label.right && y>=label.top && y<=label.bottom)?.marker;
    }
    if (nearest) {
      const {lat,lon,name,address}=nearest;
      return {lat,lon,name,address};
    }
    const [cx,cy]=project(center,zoom);
    return unproject(cx+x-width/2,cy+y-height/2,zoom);
  }
  function tap(x,y) {
    if (!selectPoint) { if (pickOnTap) move(x-width/2,y-height/2); return; }
    if (doubleStart) { changeZoom(1,x,y); return; }
    const place=placeAt(x,y);
    pendingTap={x,y,timer:setTimeout(()=>{
      pendingTap=null;
      selectPoint?.(place);
    },280)};
  }
  listen('pointerdown',event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    const point = pointerPosition(event);
    pointers.set(event.pointerId,point);
    canvas.setPointerCapture(event.pointerId);
    doubleStart=pointers.size===1 && pendingTap && Math.hypot(point[0]-pendingTap.x,point[1]-pendingTap.y)<30;
    clearPendingTap();
    tapStart = (selectPoint || pickOnTap) && pointers.size===1 ? point : null;
  });
  listen('pointermove',event => {
    const old = pointers.get(event.pointerId);
    if (!old) return;
    const point = pointerPosition(event);
    const before = pointers.size === 2 ? pinchGeometry() : null;
    if (tapStart) {
      if (Math.hypot(tapStart[0]-point[0],tapStart[1]-point[1])<=7) return;
      tapStart=null;
      clearPendingTap();
    }
    pointers.set(event.pointerId,point);
    if (!before) { move(old[0]-point[0],old[1]-point[1]); return; }
    const after = pinchGeometry();
    if (before.distance && after.distance)
      changeZoom(Math.log2(after.distance/before.distance),before.x,before.y,after.x,after.y);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    listen(type,event => {
      if (!pointers.has(event.pointerId)) return;
      if (type === 'pointerup' && tapStart) {
        const [x,y] = pointerPosition(event);
        if (Math.hypot(tapStart[0]-x,tapStart[1]-y)<=7) tap(x,y);
      }
      pointers.delete(event.pointerId); tapStart=null;
    });
  }
  listen('dblclick',event => { if (!selectPoint) changeZoom(1,...pointerPosition(event)); });
  listen('wheel',event => {
    if ((!event.ctrlKey && document.activeElement !== canvas) || !event.deltaY) return;
    event.preventDefault();
    const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?height:1);
    changeZoom(event.ctrlKey ? clamp(-delta/120,-1,1) : -Math.sign(delta),...pointerPosition(event));
  },{ passive:false });
  listen('keydown',event => {
    if (event.key==='Enter' && selectPoint) {
      event.preventDefault(); clearPendingTap(); selectPoint(placeAt(width/2,height/2)); return;
    }
    const actions = { ArrowLeft:()=>move(-55,0),ArrowRight:()=>move(55,0),ArrowUp:()=>move(0,-55),
      ArrowDown:()=>move(0,55),'+':()=>changeZoom(1),'-':()=>changeZoom(-1),Home:fit };
    if (!Object.hasOwn(actions,event.key)) return;
    event.preventDefault();
    actions[event.key]();
  });
  return {
    configure(url) { template=url; schedule(); },
    data(newMarkers,newLines) { markers=newMarkers.filter(positioned); lines=newLines; schedule(); },
    fit, zoom:changeZoom,
    centerOn(point) { setCenter(point); schedule(); },
    setStations(points) { stations=points; schedule(); },
    setSelection(handler) { clearPendingTap(); selectPoint=handler; tapStart=null; },
    setPointPicking(value) { pickOnTap=value; tapStart=null; },
    centerPoint() { return { ...center }; },
    destroy() {
      clearPendingTap();
      observer.disconnect();
      events.abort();
      cancelAnimationFrame(frame);
      for (const { img } of tiles.values()) { img.onload = null; img.onerror = null; }
      tiles.clear();
    },
    focus(point) {
      if (!positioned(point)) return;
      if (width < 100 || height < 100) { fitOnResize=true; return; }
      setCenter(point); zoom=Math.max(zoom,16); schedule();
    },
  };
}
