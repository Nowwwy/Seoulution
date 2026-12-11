export function completedSwipe({dx,dy,width,duration}) {
 return Number.isFinite(width) && width>0 && duration>=60 && duration<=2200 && dx<=-Math.max(90,width*.32) && Math.abs(dx)>Math.abs(dy)*1.5;
}
export function mountSectorSwipe(card,onComplete) {
 if(!card || card.dataset.swipeEnabled!=='true') return ()=>{};
 let drag=null;
 const reset=()=>{drag=null;card.style.removeProperty('--sector-drag');card.classList.remove('is-swiping');};
 const down=event=>{if(event.button!==0 || event.target.closest('button,a,summary,input,[data-swipe-ignore]'))return;drag={x:event.clientX,y:event.clientY,time:performance.now(),pointer:event.pointerId};};
 const move=event=>{if(!drag || event.pointerId!==drag.pointer)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(Math.abs(dy)>Math.abs(dx) && Math.abs(dy)>12)return reset();if(dx<-12){card.setPointerCapture(event.pointerId);card.classList.add('is-swiping');card.style.setProperty('--sector-drag',`${Math.max(-130,dx*.55)}px`);}};
 const up=event=>{if(!drag || event.pointerId!==drag.pointer)return;const gesture={dx:event.clientX-drag.x,dy:event.clientY-drag.y,width:card.clientWidth,duration:performance.now()-drag.time};const done=completedSwipe(gesture);reset();if(done){event.preventDefault();onComplete();}};
 card.addEventListener('pointerdown',down);card.addEventListener('pointermove',move);card.addEventListener('pointerup',up);card.addEventListener('pointercancel',reset);
 return ()=>{reset();card.removeEventListener('pointerdown',down);card.removeEventListener('pointermove',move);card.removeEventListener('pointerup',up);card.removeEventListener('pointercancel',reset);};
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
