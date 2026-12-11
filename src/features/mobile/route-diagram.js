import {routeDiagram,miniText} from './mini-route.js';
import {escapeHTML as e,icon} from './html.js';
import {placeName} from './guidance-ui.js';
import {renderMenu} from './menu.js';
import {t} from './i18n.js';
const rows={
 pan:['좌우로 밀어 노선 보기','Swipe sideways to explore','左右にスワイプして路線を表示','左右滑动查看线路'], diagram:['노선도','Route map','路線図','线路图'],guide:['길안내','Directions','移動案内','路线指引'],past:['지나간 역','Passed stations','通過した駅','已过站点'],ahead:['앞으로 갈 역','Upcoming stations','これからの駅','后续站点'],unknown:['현재 역을 확인해주세요','Confirm your current station','現在の駅を確認してください','请确认当前站'],empty:['이 여정에는 표시할 대중교통 노선이 없어요.','No transit line is available for this journey.','この行程には表示できる交通路線がありません。','此行程暂无可显示的公共交通线路。'],basis:['현재 위치는 안내 진행 또는 표지 확인을 기준으로 합니다.','Location follows confirmed guidance progress or a sign check.','現在地は案内の進行または表示の確認に基づきます。','当前位置以导航进度或标志确认为依据。']
};
export const diagramText=(language,key)=>rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key;
export function diagramStates(state) {
 const diagram=routeDiagram(state);
 const nodes=diagram.nodes.map(node=>({...node}));
 const last=nodes.at(-1),destination=state.route?.steps.at(-1)?.to;
 let currentIndex=diagram.currentIndex;
 if(destination && last) {
   const name=p=>p.name?.ko?.trim().replace(/역$/,'');
   const [x,y]=last.place.coordinates || [],[dx,dy]=destination.coordinates || [];
   const distance=Math.hypot((dx-x)*111320*Math.cos(y*Math.PI/180),(dy-y)*111320);
   if(last.place.id===destination.id || (name(last.place) && name(last.place)===name(destination) && distance<150)){
     last.destination=true;
   }else{
     last.outgoing='#687582';
     nodes.push({place:destination,refs:[{stepIndex:state.route.steps.length-1}],gapBefore:true,destination:true});
   }
   if(state.journeyComplete)currentIndex=nodes.length-1;
 }
 return {...diagram,currentIndex,nodes:nodes.map((node,index)=>({...node,current:index===currentIndex,past:currentIndex>=0?index<currentIndex:node.refs.every(ref=>ref.stepIndex<state.stepIndex)}))};
}
export function renderRouteDiagram(state) {
 const copy=key=>e(diagramText(state.language,key)),tr=key=>e(t(state.language,key));
 const {nodes,currentIndex,missing}=diagramStates(state);
 return `<header class="dedicated-header"><button data-action="back-guidance" aria-label="${tr('backGuidance')}">${icon('chevron-left',25)}</button><h1>${copy('diagram')}</h1>${renderMenu(state.language)}</header><nav class="route-view-tabs" aria-label="${tr('navigation')}"><button data-action="back-guidance" aria-pressed="false">${icon('route',17)}${copy('guide')}</button><button aria-pressed="true" type="button">${icon('train',17)}${copy('diagram')}</button></nav><div class="diagram-legend"><span class="legend-current">${miniText(state.language,'current')}</span><span class="legend-past">${copy('past')}</span>${nodes.length?`<button type="button" class="diagram-destination-link" data-diagram-destination>${icon('pin',16)}${tr('destination')} · ${placeName(state.route.steps.at(-1).to,state.language)}</button>`:''}</div><main id="main-content" class="dedicated-main route-diagram-screen" tabindex="0" aria-label="${copy('pan')}">${!nodes.length?`<p class="diagram-note">${copy('empty')}</p>`:`${currentIndex<0?`<p class="diagram-note" role="status">${copy('unknown')}</p>`:''}<div class="route-diagram-track"><ol class="diagram-stations" aria-label="${e(miniText(state.language,'route'))}">${nodes.map((node,index)=>`<li class="diagram-station ${node.destination?'is-destination':''} ${node.current?'is-current':''} ${node.past?'is-past':''} ${node.transfer?'is-transfer':''} ${node.gapBefore?'has-gap':''}" data-diagram-index="${index}" ${node.current?'aria-current="location"':''}><span class="station-rail" aria-hidden="true"><svg width="100%" height="6" preserveAspectRatio="none"><line x1="0" y1="3" x2="100%" y2="3" stroke="${node.outgoing}" stroke-width="4" ${nodes[index+1]?.gapBefore?'stroke-dasharray="4 4"':''}/></svg></span><span class="diagram-station-point" aria-hidden="true"></span><span class="diagram-station-copy">${placeName(node.place,state.language)}<span class="diagram-station-flags">${node.current?`<strong>${e(miniText(state.language,'current'))}</strong>`:''}${node.destination?`<span class="destination-flag">${tr('destination')}</span>`:''}${node.transfer?`<span>${e(miniText(state.language,'transfer'))}</span>`:''}</span></span></li>`).join('')}</ol>${currentIndex>=0?`<span class="route-position-marker" aria-hidden="true">${icon('train',16)}</span>`:''}</div>${missing?`<p class="diagram-note">${e(miniText(state.language,'missing'))}</p>`:''}`}<p class="diagram-note">${copy('basis')}</p></main>`;
}
export function mountRouteDiagram(root,state,view) {
 const host=root.querySelector('.route-diagram-screen'),track=host?.querySelector('.route-diagram-track');
 if(!track)return ()=>{};
 const current=track.querySelector('.is-current'),marker=track.querySelector('.route-position-marker');
 let zoom=view.zoom || 1,drag=null;
 const key=state.route?.id || JSON.stringify(state.route?.steps?.map(step=>step.id));
 const index=current?.dataset.diagramIndex,previousIndex=view.key===key?view.index:null;
 const shouldCenter=view.key!==key || view.index!==index || view.language!==state.language;
 view.key=key;view.index=index;view.language=state.language;
 const center=(node=current)=>{if(node)host.scrollTo({left:node.getBoundingClientRect().left-host.getBoundingClientRect().left+host.scrollLeft+node.offsetWidth/2-host.clientWidth/2,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});};
 const layout=(focus=true)=>{track.style.setProperty('--station-width',`${150*zoom}px`);track.style.paddingInline=`${Math.max(0,host.clientWidth/2-75*zoom)}px`;track.style.setProperty('--diagram-zoom',zoom);view.zoom=zoom;amount.textContent=`${Math.round(zoom*100)}%`;const buttons=controls.querySelectorAll('button');buttons[0].disabled=zoom<=.65;buttons[2].disabled=zoom>=2;if(current && marker){marker.style.transition='none';marker.style.setProperty('--marker-x',`${current.offsetLeft+current.offsetWidth/2-15}px`);marker.style.setProperty('--marker-y','165px');marker.getBoundingClientRect();marker.style.transition='';}if(focus)center();else host.scrollLeft=view.left || 0;};
 const controls=document.createElement('div');controls.className='diagram-controls';
 const amount=document.createElement('output');amount.setAttribute('aria-live','polite');
 for(const [symbol,label,action] of [['minus',t(state.language,'zoomOut'),()=>zoom=Math.max(.65,zoom-.2)],['locate',miniText(state.language,'current'),()=>{}],['plus',t(state.language,'zoomIn'),()=>zoom=Math.min(2,zoom+.2)]]){const b=document.createElement('button');b.innerHTML=icon(symbol,20);b.setAttribute('aria-label',label);b.title=label;b.onclick=()=>{action();layout();};controls.append(b);}
 controls.append(amount);root.querySelector('.diagram-legend').before(controls);
 const destinationLink=root.querySelector('[data-diagram-destination]');
 const jump=()=>center(track.querySelector('.is-destination'));
 destinationLink?.addEventListener('click',jump);
 const down=e=>{if(e.button===0){drag={x:e.clientX,left:host.scrollLeft};host.setPointerCapture(e.pointerId);}};
 const move=e=>{if(drag){host.scrollLeft=drag.left+drag.x-e.clientX;view.left=host.scrollLeft;}};const up=()=>drag=null;
 host.addEventListener('pointerdown',down);host.addEventListener('pointermove',move);host.addEventListener('pointerup',up);host.addEventListener('pointercancel',up);
 const frame=requestAnimationFrame(()=>{layout(shouldCenter);if(marker && previousIndex!=null && previousIndex!==index){const previous=track.querySelector(`[data-diagram-index="${previousIndex}"]`);if(previous){marker.style.transition='none';marker.style.setProperty('--marker-x',`${previous.offsetLeft+previous.offsetWidth/2-15}px`);marker.getBoundingClientRect();marker.style.transition='';marker.style.setProperty('--marker-x',`${current.offsetLeft+current.offsetWidth/2-15}px`);}}});let width=host.clientWidth;const resize=new ResizeObserver(()=>{if(width!==host.clientWidth){width=host.clientWidth;layout();}});resize.observe(host);
 const scroll=()=>view.left=host.scrollLeft;host.addEventListener('scroll',scroll);
 const keyboard=event=>{if(event.key==='ArrowLeft' || event.key==='ArrowRight'){event.preventDefault();host.scrollLeft+=(event.key==='ArrowLeft'?-1:1)*150*zoom;}};host.addEventListener('keydown',keyboard);
 return ()=>{destinationLink?.removeEventListener('click',jump);host.removeEventListener('keydown',keyboard);host.removeEventListener('scroll',scroll);cancelAnimationFrame(frame);resize.disconnect();controls.remove();host.removeEventListener('pointerdown',down);host.removeEventListener('pointermove',move);host.removeEventListener('pointerup',up);host.removeEventListener('pointercancel',up);};
}
