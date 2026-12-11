export function swipeDirection(dx,dy,width) {
 if(!Number.isFinite(width) || width<=0 || !Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
 const threshold=Math.min(76,Math.max(44,width*.2));
 return Math.abs(dx)>=threshold && Math.abs(dx)>Math.abs(dy)*1.4 ? -Math.sign(dx) : 0;
}

export function mountSectorSwipe(card,onBrowse) {
 if(!card || card.dataset.swipeEnabled!=='true') return ()=>{};
 const index=Number(card.dataset.sectorIndex),last=Number(card.dataset.sectorCount)-1;
 const canBrowse=direction=>direction>0?index<last:index>0;
 let drag=null, frame=0;
 const nativeTouch='ontouchstart' in card;
 const interactive='button,a,summary,input,select,textarea,[data-swipe-ignore]';
 const reset=()=>{
   drag=null;
   card.style.removeProperty('--sector-drag');
   card.classList.remove('is-swiping');
 };
 const start=(x,y,id)=>{drag={x,y,id};};
 const move=(x,y)=>{
   const dx=x-drag.x,dy=y-drag.y;
   if(Math.abs(dy)>12 && Math.abs(dy)>Math.abs(dx)) {reset();return;}
   if(!canBrowse(-Math.sign(dx))) {
     card.style.removeProperty('--sector-drag');
     return;
   }
   if(Math.abs(dx)>8 && Math.abs(dx)>Math.abs(dy)*1.4) {
     card.classList.add('is-swiping');
     card.style.setProperty('--sector-drag',Math.max(-96,Math.min(96,dx*.45))+'px');
   }
 };
 const end=(x,y,event)=>{
   const direction=swipeDirection(x-drag.x,y-drag.y,card.clientWidth);
   reset();
   if(!direction || !canBrowse(direction)) return;
   if(event.cancelable) event.preventDefault();
   // The next card replaces this element. Finish dispatching the full native
   // gesture first, so the browser can recognize the user's very next tap.
   frame=requestAnimationFrame(()=>{frame=0;onBrowse(direction);});
 };
 const usePointer=event=>event.pointerType!=='touch' || !nativeTouch;
 const down=event=>{
   if(!usePointer(event) || !event.isPrimary || event.button!==0 || event.target.closest(interactive)) return;
   if(event.pointerType==='mouse') {
     event.preventDefault();
     card.focus({preventScroll:true});
   }
   start(event.clientX,event.clientY,event.pointerId);
   card.setPointerCapture(event.pointerId);
 };
 const pointerMove=event=>{if(usePointer(event) && drag?.id===event.pointerId) move(event.clientX,event.clientY);};
 const up=event=>{if(usePointer(event) && drag?.id===event.pointerId) end(event.clientX,event.clientY,event);};
 const cancelPointer=event=>{if(usePointer(event) && drag?.id===event.pointerId) reset();};
 const touchStart=event=>{
   if(event.touches.length!==1) {reset();return;}
   if(event.target.closest(interactive)) return;
   const touch=event.touches[0];
   start(touch.clientX,touch.clientY,touch.identifier);
 };
 const touchMove=event=>{
   const touch=event.touches[0];
   if(touch && drag?.id===touch.identifier) move(touch.clientX,touch.clientY);
 };
 const touchEnd=event=>{
   const touch=event.changedTouches[0];
   if(touch && drag?.id===touch.identifier) end(touch.clientX,touch.clientY,event);
 };
 const key=event=>{
   if(event.target!==card || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
   event.preventDefault();
   onBrowse(event.key==='ArrowRight'?1:-1);
 };
 card.addEventListener('pointerdown',down);
 card.addEventListener('pointermove',pointerMove);
 card.addEventListener('pointerup',up);
 card.addEventListener('pointercancel',cancelPointer);
 card.addEventListener('lostpointercapture',cancelPointer);
 if(nativeTouch) {
   card.addEventListener('touchstart',touchStart,{passive:true});
   card.addEventListener('touchmove',touchMove,{passive:true});
   card.addEventListener('touchend',touchEnd,{passive:false});
   card.addEventListener('touchcancel',reset);
 }
 card.addEventListener('keydown',key);
 return ()=>{
   reset();
   cancelAnimationFrame(frame);
   card.removeEventListener('pointerdown',down);
   card.removeEventListener('pointermove',pointerMove);
   card.removeEventListener('pointerup',up);
   card.removeEventListener('pointercancel',cancelPointer);
   card.removeEventListener('lostpointercapture',cancelPointer);
   card.removeEventListener('touchstart',touchStart);
   card.removeEventListener('touchmove',touchMove);
   card.removeEventListener('touchend',touchEnd);
   card.removeEventListener('touchcancel',reset);
   card.removeEventListener('keydown',key);
 };
}
// Some mobile browsers deliver the tap after a swipe but omit its click.
// Only read-only step navigation is eligible for this touch activation path.
export function enableSectorNavigationTaps(root) {
 const selector='.sector-actions button:is([data-action="browse-prev"],[data-action="browse-next"],[data-action="focus-current"])';
 let tap=null,handled=null;
 const near=(point,other)=>Math.hypot(point.clientX-other.clientX,point.clientY-other.clientY)<=10;
 const clear=()=>{tap=null;};
 root.addEventListener('touchstart',event=>{
   handled=null;
   const button=event.target.closest(selector);
   if(event.touches.length!==1 || !button || button.disabled) {clear();return;}
   const {identifier,clientX,clientY}=event.touches[0];
   tap={button,identifier,clientX,clientY};
 },{passive:true});
 root.addEventListener('touchmove',event=>{
   if(tap && (event.touches.length!==1 || !near(event.touches[0],tap))) clear();
 },{passive:true});
 root.addEventListener('touchcancel',clear);
 root.addEventListener('touchend',event=>{
   const start=tap;
   clear();
   const point=event.changedTouches[0];
   if(!start || !point || event.touches.length || !event.cancelable || point.identifier!==start.identifier || !near(point,start)) return;
   const button=start.button,hit=root.ownerDocument.elementFromPoint(point.clientX,point.clientY);
   if(button.disabled || !root.contains(button) || !button.contains(hit)) return;
   event.preventDefault();
   handled={clientX:point.clientX,clientY:point.clientY,time:performance.now()};
   button.click();
 },{passive:false});
 // A delayed compatibility click at the same point can otherwise reach the
 // newly rendered boarding/arrival button. A new real contact starts a new tap.
 root.addEventListener('pointerdown',event=>{
   if(event.pointerType!=='touch') handled=null;
 },{capture:true,passive:true});
 root.addEventListener('click',event=>{
   if(!handled || !event.isTrusted || event.detail===0 || performance.now()-handled.time>750 || !near(event,handled)) return;
   handled=null;
   event.preventDefault();
   event.stopImmediatePropagation();
 },true);
}

export function celebrate(root,kind) {
 if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
 try{navigator.vibrate?.(kind==='arrival'?[45,55,90]:[30,45,60]);}catch{/* Vibration support depends on the device. */}
 const card=root.querySelector('.sector-card');card?.classList.add('sector-pop');
 setTimeout(()=>card?.classList.remove('sector-pop'),500);
 if(kind!=='arrival')return;
 const layer=document.createElement('div');layer.className='journey-confetti';layer.setAttribute('aria-hidden','true');
 for(let i=0;i<24;i++){const piece=document.createElement('i');piece.style.setProperty('--confetti-x',`${(i*41)%100}%`);piece.style.setProperty('--confetti-delay',`${(i%6)*.06}s`);piece.className=`confetti-${i%4}`;layer.append(piece);}
 root.querySelector('.phone-shell')?.append(layer);setTimeout(()=>layer.remove(),2200);
}
