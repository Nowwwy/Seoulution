import {routeDiagram,miniText,renderRouteStrip} from './mini-route.js';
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
 return {...diagram,nodes:diagram.nodes.map((node,index)=>({...node,current:index===diagram.currentIndex,past:diagram.currentIndex>=0?index<diagram.currentIndex:node.refs.every(ref=>ref.stepIndex<state.stepIndex)}))};
}
export function renderRouteDiagram(state) {
 const copy=key=>e(diagramText(state.language,key)),tr=key=>e(t(state.language,key));
 const {nodes,currentIndex,missing}=diagramStates(state);
 return `<header class="dedicated-header"><button data-action="back-guidance" aria-label="${tr('backGuidance')}">${icon('chevron-left',25)}</button><h1>${copy('diagram')}</h1>${renderMenu(state.language)}</header><nav class="route-view-tabs" aria-label="${tr('navigation')}"><button data-action="back-guidance" aria-pressed="false">${icon('route',17)}${copy('guide')}</button><button aria-pressed="true" type="button">${icon('train',17)}${copy('diagram')}</button></nav><main id="main-content" class="dedicated-main snake-screen"><div class="diagram-legend"><span class="legend-current">${miniText(state.language,'current')}</span><span class="legend-past">${copy('past')}</span></div>${!nodes.length?`<p class="diagram-note">${copy('empty')}</p>`:`${currentIndex<0?`<p class="diagram-note" role="status">${copy('unknown')}</p>`:''}<div class="snake-diagram"><svg class="snake-rails" aria-hidden="true"></svg><ol class="snake-stations" aria-label="${e(miniText(state.language,'route'))}">${nodes.map((node,index)=>`<li class="snake-stop ${node.current?'is-current':''} ${node.past?'is-past':''} ${node.transfer?'is-transfer':''}" data-diagram-index="${index}" ${node.current?'aria-current="location"':''}><span class="snake-point" aria-hidden="true"></span>${placeName(node.place,state.language)}${node.transfer?`<span class="snake-transfer">${e(miniText(state.language,'transfer'))}</span>`:''}</li>`).join('')}</ol>${currentIndex>=0?`<span class="route-position-marker" aria-hidden="true">${icon('train',14)}</span>`:''}</div>${missing?`<p class="diagram-note">${e(miniText(state.language,'missing'))}</p>`:''}`}<p class="diagram-note">${copy('basis')}</p></main>`;
}
export function snakePosition(index,columns) {
 const row=Math.floor(index/columns),offset=index%columns;
 return {row,column:row%2?columns-1-offset:offset};
}
export function mountRouteDiagram(root,state,view) {
 const host=root.querySelector('.snake-diagram');if(!host)return ()=>{};
 const list=host.querySelector('ol'),svg=host.querySelector('.snake-rails'),stops=[...list.children],marker=host.querySelector('.route-position-marker');
 const {nodes,currentIndex}=diagramStates(state);
 const layout=()=>{
  const columns=host.clientWidth<350?3:4;list.style.gridTemplateColumns=`repeat(${columns},minmax(0,1fr))`;
  stops.forEach((stop,i)=>{const pos=snakePosition(i,columns);stop.style.gridColumn=pos.column+1;stop.style.gridRow=pos.row+1;});
  const box=host.getBoundingClientRect(),points=stops.map(stop=>{const r=stop.querySelector('.snake-point').getBoundingClientRect();return {x:r.left-box.left+r.width/2,y:r.top-box.top+r.height/2};});
  svg.setAttribute('width',host.clientWidth);svg.setAttribute('height',host.clientHeight);svg.replaceChildren();
  points.slice(0,-1).forEach((point,i)=>{const end=points[i+1],path=document.createElementNS('http://www.w3.org/2000/svg','path');const edge=snakePosition(i,columns).row%2?1:host.clientWidth-1;path.setAttribute('d',point.y===end.y?`M${point.x} ${point.y} L${end.x} ${end.y}`:`M${point.x} ${point.y} H${edge} V${end.y} H${end.x}`);path.setAttribute('stroke-linejoin','round');path.setAttribute('stroke',nodes[i].outgoing);path.setAttribute('stroke-width','4');path.setAttribute('fill','none');if(nodes[i+1].gapBefore)path.setAttribute('stroke-dasharray','3 5');if(nodes[i].past)path.setAttribute('opacity','.3');svg.append(path);});
  if(marker && points[currentIndex]){const point=points[currentIndex],old=view.route===state.route?.id?points[view.index]:null;marker.style.transition='none';const place=p=>{marker.style.setProperty('--marker-x',`${p.x-15}px`);marker.style.setProperty('--marker-y',`${p.y-15}px`);};place(old || point);marker.getBoundingClientRect();marker.style.transition='';place(point);}
  view.route=state.route?.id;view.index=currentIndex;
 };
 const observer=new ResizeObserver(layout);observer.observe(host);layout();return ()=>observer.disconnect();
}
