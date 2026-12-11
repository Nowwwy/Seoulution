import {guidanceLocations} from '../../shared/guidance.js';
import {routeDiagram,miniText} from './mini-route.js';
import {escapeHTML as e,icon} from './html.js';
import {placeName} from './guidance-ui.js';
import {renderMenu} from './menu.js';
import {t} from './i18n.js';
const rows={
 pan:['좌우로 밀어 노선 보기','Swipe sideways to explore','左右にスワイプして路線を表示','左右滑动查看线路'], diagram:['노선도','Route map','路線図','线路图'],guide:['길안내','Directions','移動案内','路线指引'],past:['지나간 역','Passed stations','通過した駅','已过站点'],ahead:['앞으로 갈 역','Upcoming stations','これからの駅','后续站点'],unknown:['현재 역을 확인해주세요','Confirm your current station','現在の駅を確認してください','请确认当前站'],empty:['이 여정에는 표시할 대중교통 노선이 없어요.','No transit line is available for this journey.','この行程には表示できる交通路線がありません。','此行程暂无可显示的公共交通线路。'],basis:['현재 위치는 안내 진행 또는 표지 확인을 기준으로 합니다.','Location follows confirmed guidance progress or a sign check.','現在地は案内の進行または表示の確認に基づきます。','当前位置以导航进度或标志确认为依据。']
};
export const diagramText=(language,key)=>rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key;
function sameEndpoint(station,place) {
 if(station.id===place.id) return true;
 const name=p=>p.name?.ko?.trim().replace(/역$/,'');
 if(!name(station) || name(station)!==name(place)) return false;
 const [x,y]=station.coordinates || [],[dx,dy]=place.coordinates || [];
 return Math.hypot((dx-x)*111320*Math.cos(y*Math.PI/180),(dy-y)*111320)<150;
}
export function diagramStates(state) {
 const diagram=routeDiagram(state);
 const nodes=diagram.nodes.map(node=>({...node}));
 if(!nodes.length) return diagram;
 const steps=state.route.steps,origin=steps[0].from,destination=steps.at(-1).to;
 let currentIndex=diagram.currentIndex;
 if(!sameEndpoint(nodes[0].place,origin)) {
   nodes[0].gapBefore=true;
   nodes.unshift({place:origin,refs:[{stepIndex:0}],outgoing:'#687582'});
   if(currentIndex>=0) currentIndex++;
   else if(state.stepIndex===0 && guidanceLocations(state).current?.id===origin.id) currentIndex=0;
 }
 nodes[0].origin=true;
 if(!sameEndpoint(nodes.at(-1).place,destination)) {
   nodes.at(-1).outgoing='#687582';
   nodes.push({place:destination,refs:[{stepIndex:steps.length-1}],gapBefore:true});
 }
 nodes.at(-1).destination=true;
 if(state.journeyComplete) currentIndex=nodes.length-1;
 return {...diagram,currentIndex,nodes:nodes.map((node,index)=>({...node,current:index===currentIndex,past:currentIndex>=0?index<currentIndex:node.refs.every(ref=>ref.stepIndex<state.stepIndex)}))};
}
function renderStation(node,index,nodes,language) {
 const flags = [
   node.current && `<strong>${e(miniText(language,'current'))}</strong>`,
   node.origin && `<span>${e(t(language,'origin'))}</span>`,
   node.destination && `<span class="destination-flag">${e(t(language,'destination'))}</span>`,
   node.transfer && `<span>${e(miniText(language,'transfer'))}</span>`
 ].filter(Boolean).join('');
 const classes = [node.current && 'is-current',node.destination && 'is-destination',node.past && 'is-past',node.transfer && 'is-transfer'].filter(Boolean).join(' ');
 return `<li class="diagram-station ${classes}" data-diagram-index="${index}" ${node.current?'aria-current="location"':''}>
   <span class="station-rail" aria-hidden="true"><svg width="100%" height="6" preserveAspectRatio="none"><line x1="0" y1="3" x2="100%" y2="3" stroke="${node.outgoing || 'none'}" stroke-width="4" ${nodes[index+1]?.gapBefore?'stroke-dasharray="4 4"':''}/></svg></span>
   <span class="diagram-station-point" aria-hidden="true"></span>
   <span class="diagram-station-copy">${placeName(node.place,language)}<span class="diagram-station-flags">${flags}</span></span>
 </li>`;
}

export function renderRouteDiagram(state) {
 const {language}=state;
 const copy=key=>e(diagramText(language,key)),tr=key=>e(t(language,key));
 const {nodes,currentIndex,missing}=diagramStates(state);
 const header=`<header class="dedicated-header"><button data-action="back-guidance" aria-label="${tr('backGuidance')}">${icon('chevron-left',25)}</button><h1>${copy('diagram')}</h1>${renderMenu(language)}</header>
   <nav class="route-view-tabs" aria-label="${tr('navigation')}"><button data-action="back-guidance" aria-pressed="false">${icon('route',17)}${copy('guide')}</button><button aria-pressed="true" type="button">${icon('train',17)}${copy('diagram')}</button></nav>`;
 if(!nodes.length) return `${header}<main id="main-content" class="dedicated-main route-diagram-screen"><p class="diagram-note">${copy('empty')}</p></main>`;
 const zoomButton=(name,label)=>`<button type="button" data-diagram-control="${name}" title="${label}" aria-label="${label}">${icon(name,20)}</button>`;
 return `${header}<main id="main-content" class="dedicated-main route-diagram-screen">
   <div class="diagram-toolbar"><div class="diagram-controls">${zoomButton('minus',tr('zoomOut'))}${zoomButton('locate',e(miniText(language,'current')))}${zoomButton('plus',tr('zoomIn'))}<output aria-live="polite"></output></div>
   <div class="diagram-legend"><span class="legend-current">${e(miniText(language,'current'))}</span><span class="legend-past">${copy('past')}</span>
     <button type="button" class="diagram-destination-link" data-diagram-destination>${icon('pin',16)}${tr('destination')} · ${placeName(nodes.at(-1).place,language)}</button>
   </div></div>
   ${currentIndex<0?`<p class="diagram-note" role="status">${copy('unknown')}</p>`:''}
   <div class="diagram-viewport" role="region" tabindex="0" aria-label="${copy('pan')}"><div class="route-diagram-track">
     <ol class="diagram-stations" aria-label="${e(miniText(language,'route'))}">${nodes.map((n,i)=>renderStation(n,i,nodes,language)).join('')}</ol>
     ${currentIndex>=0?`<span class="route-position-marker" aria-hidden="true">${icon('train',16)}</span>`:''}
   </div></div>
   ${missing?`<p class="diagram-note">${e(miniText(language,'missing'))}</p>`:''}<p class="diagram-note">${copy('basis')}</p>
 </main>`;
}

// At each scale a station occupies one equal column. The outer gutters protect
// the end markers even on routes with more stops than there are pixels to label.
const gutter = 18;
export function diagramZoomStops(count) {
 const levels=[count];
 while(levels.at(-1)>2) levels.push(Math.max(2,Math.ceil(levels.at(-1)/1.6)));
 return levels;
}

export function diagramDimensions(width,count,visible) {
 const available=Math.max(1,width-2*gutter);
 const spacing=available/visible;
 const labelWidth=Math.max(1,Math.min(190,available/2,Math.max(spacing,94))-8);
 return {spacing,labelWidth,trackWidth:2*gutter+count*spacing};
}

function markVisibleLabels(stations,spacing,labelWidth) {
 // Both endpoints have an inward-aligned caption. Thin intermediate captions
 // until they fit, leaving every stop and accessible name in the ordered list.
 const last=stations.length-1, lastStart=stations.length*spacing-labelWidth;
 let right=labelWidth;
 stations.forEach((station,index)=>{
   const start=(index+.5)*spacing-labelWidth/2;
   const show=index===0 || index===last || (start>=right+4 && start+labelWidth+4<=lastStart);
   station.classList.toggle('diagram-label-hidden',!show);
   if(show && index>0) right=start+labelWidth;
 });
}

export function mountRouteDiagram(root,state,view) {
 const viewport=root.querySelector('.diagram-viewport');
 if(!viewport) return ()=>{};
 const track=viewport.querySelector('.route-diagram-track');
 const stations=[...track.querySelectorAll('.diagram-station')];
 const current=stations.findIndex(station=>station.classList.contains('is-current'));
 const marker=track.querySelector('.route-position-marker');
 const controls=root.querySelector('.diagram-controls');
 const [minus,locate,plus]=controls.querySelectorAll('button');
 const amount=controls.querySelector('output');
 const destination=root.querySelector('[data-diagram-destination]');
 const levels=diagramZoomStops(stations.length);
 const key=state.route.id || JSON.stringify(state.route.steps.map(step=>step.id));
 const sameRoute=view.key===key;
 const previous=sameRoute?view.current:-1;
 let level=sameRoute?Math.min(view.level,levels.length-1):0;
 let width,spacing,drag;
 if(!sameRoute || current!==previous) view.anchor=current>=0?current:0;
 const middle=()=>Math.round((viewport.scrollLeft+width/2-gutter)/spacing-.5);
 const focus=(index,animate=false)=>{
   const visible=levels[level];
   view.anchor=index;
   const start=index-Math.floor((visible-1)/2);
   const behavior=animate && !matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant';
   viewport.scrollTo({left:Math.max(0,start)*spacing,behavior});
 };
 const markerPosition=index=>`${gutter+(index+.5)*spacing}px`;
 const layout=()=>{
   width=viewport.clientWidth;
   if(!width) return;
   const dimensions=diagramDimensions(width,stations.length,levels[level]);
   spacing=dimensions.spacing;
   const {labelWidth,trackWidth}=dimensions;
   track.style.width=`${trackWidth}px`;
   track.classList.toggle('diagram-dense',labelWidth>spacing);
   track.style.paddingInline=`${gutter}px`;
   track.style.setProperty('--diagram-label-width',`${labelWidth}px`);
   track.style.setProperty('--diagram-point-size',`${Math.min(14,Math.max(3,spacing*.75))}px`);
   markVisibleLabels(stations,spacing,labelWidth);
   if(marker) marker.style.setProperty('--marker-x',markerPosition(current));
   amount.textContent=`${Math.round(stations.length/levels[level]*100)}%`;
   minus.disabled=level===0;
   plus.disabled=level===levels.length-1;
   locate.disabled=current<0;
   view.level=level;
 };
 const zoom=delta=>{
   const index=view.anchor ?? middle();
   level+=delta;
   layout();
   focus(index);
 };
 const jump=index=>{
   if(index<0) return;
   if(!level) {level=levels.length-1;layout();}
   focus(index,true);
 };
 minus.onclick=()=>zoom(-1);
 plus.onclick=()=>zoom(1);
 locate.onclick=()=>jump(current);
 destination.onclick=()=>jump(stations.length-1);
 const scroll=()=>{view.left=viewport.scrollLeft;};
 const keyboard=event=>{
   if(event.key!=='ArrowLeft' && event.key!=='ArrowRight') return;
   event.preventDefault();
   view.anchor=null;
   viewport.scrollLeft+=(event.key==='ArrowLeft'?-1:1)*spacing;
 };
 const forgetAnchor=()=>{view.anchor=null;};
 const down=event=>{
   forgetAnchor();
   // Touch uses the browser's native scrolling, including vertical page scroll.
   if(event.pointerType!=='mouse' || event.button!==0 || !level) return;
   drag={x:event.clientX,left:viewport.scrollLeft};
   viewport.setPointerCapture(event.pointerId);
 };
 const move=event=>{
   if(drag) viewport.scrollLeft=drag.left+drag.x-event.clientX;
 };
 const up=()=>{drag=null;};
 layout();
 if(current!==previous && current>=0) focus(current);
 else viewport.scrollLeft=sameRoute?view.left || 0:0;
 view.key=key;
 view.current=current;
 if(marker && previous>=0 && previous<stations.length && previous!==current && level) {
   marker.animate([{left:markerPosition(previous)},{left:markerPosition(current)}],
     {duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:450,easing:'ease-out'});
 }
 const resize=new ResizeObserver(()=>{
   if(width===viewport.clientWidth) return;
   const anchor=view.anchor ?? (width?middle():0);
   layout();
   focus(anchor);
 });
 resize.observe(viewport);
 viewport.addEventListener('wheel',forgetAnchor,{passive:true});
 viewport.addEventListener('scroll',scroll);
 viewport.addEventListener('keydown',keyboard);
 viewport.addEventListener('pointerdown',down);
 viewport.addEventListener('pointermove',move);
 viewport.addEventListener('pointerup',up);
 viewport.addEventListener('pointercancel',up);
 return ()=>{
   resize.disconnect();
   minus.onclick=plus.onclick=locate.onclick=destination.onclick=null;
   viewport.removeEventListener('wheel',forgetAnchor);
   viewport.removeEventListener('scroll',scroll);
   viewport.removeEventListener('keydown',keyboard);
   viewport.removeEventListener('pointerdown',down);
   viewport.removeEventListener('pointermove',move);
   viewport.removeEventListener('pointerup',up);
   viewport.removeEventListener('pointercancel',up);
 };
}
