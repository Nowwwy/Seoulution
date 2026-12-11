import {routeDiagram,miniText} from './mini-route.js';
import {escapeHTML as e,icon} from './html.js';
import {placeName} from './guidance-ui.js';
import {renderMenu} from './menu.js';
import {t} from './i18n.js';
const rows={
 diagram:['노선도','Route map','路線図','线路图'],guide:['길안내','Directions','移動案内','路线指引'],past:['지나간 역','Passed stations','通過した駅','已过站点'],ahead:['앞으로 갈 역','Upcoming stations','これからの駅','后续站点'],unknown:['현재 역을 확인해주세요','Confirm your current station','現在の駅を確認してください','请确认当前站'],empty:['이 여정에는 표시할 대중교통 노선이 없어요.','No transit line is available for this journey.','この行程には表示できる交通路線がありません。','此行程暂无可显示的公共交通线路。'],basis:['현재 위치는 안내 진행 또는 표지 확인을 기준으로 합니다.','Location follows confirmed guidance progress or a sign check.','現在地は案内の進行または表示の確認に基づきます。','当前位置以导航进度或标志确认为依据。']
};
export const diagramText=(language,key)=>rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key;
export function diagramStates(state) {
 const diagram=routeDiagram(state);
 return {...diagram,nodes:diagram.nodes.map((node,index)=>({...node,current:index===diagram.currentIndex,past:diagram.currentIndex>=0?index<diagram.currentIndex:node.refs.every(ref=>ref.stepIndex<state.stepIndex)}))};
}
export function renderRouteDiagram(state) {
 const copy=key=>e(diagramText(state.language,key)),tr=key=>e(t(state.language,key));
 const {nodes,currentIndex,missing}=diagramStates(state);
 return `<header class="dedicated-header"><button data-action="back-guidance" aria-label="${tr('backGuidance')}">${icon('chevron-left',25)}</button><h1>${copy('diagram')}</h1>${renderMenu(state.language)}</header><nav class="route-view-tabs" aria-label="${tr('navigation')}"><button data-action="back-guidance" aria-pressed="false">${icon('route',17)}${copy('guide')}</button><button aria-pressed="true" type="button">${icon('train',17)}${copy('diagram')}</button></nav><main id="main-content" class="dedicated-main route-diagram-screen"><div class="diagram-legend"><span class="legend-current">${miniText(state.language,'current')}</span><span class="legend-past">${copy('past')}</span></div>${!nodes.length?`<p class="diagram-note">${copy('empty')}</p>`:`${currentIndex<0?`<p class="diagram-note" role="status">${copy('unknown')}</p>`:''}<div class="route-diagram-track"><ol class="diagram-stations" aria-label="${e(miniText(state.language,'route'))}">${nodes.map((node,index)=>`<li class="diagram-station ${node.current?'is-current':''} ${node.past?'is-past':''} ${node.transfer?'is-transfer':''} ${node.gapBefore?'has-gap':''}" data-diagram-index="${index}" ${node.current?'aria-current="location"':''}><span class="station-rail" aria-hidden="true"><svg width="6" height="100%" preserveAspectRatio="none"><line x1="3" y1="0" x2="3" y2="100%" stroke="${node.outgoing}" stroke-width="4" ${nodes[index+1]?.gapBefore?'stroke-dasharray="4 4"':''}/></svg></span><span class="diagram-station-point" aria-hidden="true"></span><span class="diagram-station-copy">${placeName(node.place,state.language)}<span class="diagram-station-flags">${node.current?`<strong>${e(miniText(state.language,'current'))}</strong>`:''}${node.transfer?`<span>${e(miniText(state.language,'transfer'))}</span>`:''}</span></span></li>`).join('')}</ol>${currentIndex>=0?`<span class="route-position-marker" aria-hidden="true">${icon('train',16)}</span>`:''}</div>${missing?`<p class="diagram-note">${e(miniText(state.language,'missing'))}</p>`:''}`}<p class="diagram-note">${copy('basis')}</p></main>`;
}
/** Keep the indicator separate from rows so it can glide between confirmed positions. */
export function mountRouteDiagram(root,state,view) {
 const data=routeDiagram(state);
 if(view.route!==state.route){view.route=state.route;view.index=data.currentIndex;view.language=null;view.scrollTop=null;}
 const host=root.querySelector('.route-diagram-screen'),track=host?.querySelector('.route-diagram-track'),marker=track?.querySelector('.route-position-marker');
 if(!host || !track || !marker)return ()=>{};
 const rows=[...track.querySelectorAll('[data-diagram-index]')],current=rows[data.currentIndex],previous=rows[view.index] || current;
 if(!current)return ()=>{};
 const point=row=>{const a=row.querySelector('.diagram-station-point').getBoundingClientRect(),b=track.getBoundingClientRect();return {x:a.left-b.left+a.width/2-15,y:a.top-b.top+a.height/2-15};};
 const set=position=>{marker.style.setProperty('--marker-x',`${position.x}px`);marker.style.setProperty('--marker-y',`${position.y}px`);};
 const restore=view.index===data.currentIndex && view.language===state.language && Number.isFinite(view.scrollTop);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,from=point(previous),target=point(current);
 set(reduced?target:from);marker.getBoundingClientRect();
 let frame=requestAnimationFrame(()=>{set(target);});
 const rowBounds=current.getBoundingClientRect(),viewport=host.getBoundingClientRect();
 const visible=rowBounds.top>=viewport.top+12 && rowBounds.bottom<=viewport.bottom-12;
 const targetScroll=visible?0:Math.max(0,host.scrollTop+rowBounds.top-viewport.top-host.clientHeight*.25);
 if(restore)host.scrollTop=view.scrollTop;
 else host.scrollTo({top:targetScroll,behavior:reduced?'auto':'smooth'});
 view.index=data.currentIndex;view.language=state.language;
 const saveScroll=()=>{view.scrollTop=host.scrollTop;};host.addEventListener('scroll',saveScroll,{passive:true});
 let width=track.clientWidth;
 const resize=new ResizeObserver(()=>{if(track.clientWidth!==width){width=track.clientWidth;set(point(current));}});resize.observe(track);
 return ()=>{saveScroll();host.removeEventListener('scroll',saveScroll);cancelAnimationFrame(frame);resize.disconnect();};
}
