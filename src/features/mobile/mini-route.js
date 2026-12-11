import {localized} from '../../shared/contracts.js';
import {guidanceLocations,bilingualName} from '../../shared/guidance.js';
import {escapeHTML as e,icon} from './html.js';
const rows={progress:['전체 여정 진행','Journey progress','行程の進み具合','整体行程进度'],route:['전체 노선도','Route overview','全体の路線図','完整线路图'],details:['전체 노선도 자세히 보기','Open full route details','路線図を詳しく見る','查看完整线路详情'],missing:['일부 정차역 정보 없음','Some stop details unavailable','一部の停車駅情報なし','部分停靠站信息缺失'],current:['현재 안내 위치','Guidance location','案内上の現在地','导航位置'],transfer:['환승','Transfer','乗り換え','换乘']};
export const miniText=(language,key)=>rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key;
const color=value=>/^#[0-9a-f]{6}$/i.test(value || '')?value:'#11151C';
export function journeyProgress(state) {
 const total=state.route?.steps.length || 0;
 const done=state.journeyComplete?total:Math.max(0,Math.min(state.stepIndex || 0,total));
 return {total,done,percent:total?Math.round(done/total*100):0};
}
export function renderJourneyProgress(state) {
 const {total,done,percent}=journeyProgress(state),x=8+percent*.48;
 return `<span class="destination-progress" role="progressbar" aria-label="${e(miniText(state.language,'progress'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-valuetext="${done} / ${total}" title="${done} / ${total}"><svg width="66" height="20" viewBox="0 0 66 20" fill="none" aria-hidden="true"><path d="M8 12h48" stroke="#DDE1E6" stroke-width="3" stroke-linecap="round"/><path d="M8 12h${percent*.48}" stroke="#11151C" stroke-width="3" stroke-linecap="round"/>${[0,1,2,3].map(i=>`<circle cx="${8+i*16}" cy="12" r="2.5" fill="${percent>=i/3*100?'#11151C':'#DDE1E6'}"/>`).join('')}<g class="journey-buddy" transform="translate(${x-7},1)"><rect x="0" y="0" width="14" height="15" rx="5" fill="#11151C"/><circle cx="4.5" cy="6" r="1" fill="#fff"/><circle cx="9.5" cy="6" r="1" fill="#fff"/><path d="M4.5 9q2.5 3 5 0" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/><circle cx="2.5" cy="9" r="1" fill="#DDB46D"/><circle cx="11.5" cy="9" r="1" fill="#DDB46D"/><path d="M3 16h1m6 0h1" stroke="#11151C" stroke-width="2" stroke-linecap="round"/></g></svg><b>${percent}%</b></span>`;
}
export function routeDiagram(state) {
 const nodes=[];let missing=false;
 state.route?.steps.forEach((step,stepIndex)=>{
  if(step.kind!=='ride')return;
  const supplied=Array.isArray(step.stops) && step.stops.length>=2;
  const stops=supplied?step.stops:[step.from,step.to];if(!supplied)missing=true;
  stops.forEach((place,stopIndex)=>{
   const previous=nodes.at(-1),ref={stepIndex,stopIndex};
   if(stopIndex===0 && previous?.place.id===place.id) {previous.refs.push(ref);previous.transfer=true;previous.outgoing=color(step.color);return;}
   nodes.push({place,refs:[ref],outgoing:color(step.color),transfer:false,gapBefore:stopIndex===0 && nodes.length>0});
  });
 });
 const current=guidanceLocations(state).current;
 let index=state.journeyComplete?nodes.length-1:nodes.findIndex(n=>n.place.id===current?.id && n.refs.some(ref=>ref.stepIndex===state.stepIndex && ref.stopIndex===(state.stopIndex || 0)));
 if(index<0 && current) {const choices=nodes.map((n,i)=>({n,i})).filter(({n})=>n.place.id===current.id);choices.sort((a,b)=>Math.min(...a.n.refs.map(r=>Math.abs(r.stepIndex-state.stepIndex)))-Math.min(...b.n.refs.map(r=>Math.abs(r.stepIndex-state.stepIndex))));index=choices[0]?.i ?? -1;}
 return {nodes,currentIndex:index,missing};
}
export function renderRouteStrip(state) {
 const {nodes,currentIndex}=routeDiagram(state);
 if(!nodes.length)return '';
 const x=i=>12+i*276/Math.max(1,nodes.length-1);
 return `<svg class="route-color-strip" viewBox="0 0 300 28" preserveAspectRatio="none" aria-hidden="true">${nodes.slice(0,-1).map((node,i)=>`<line x1="${x(i)}" y1="14" x2="${x(i+1)}" y2="14" stroke="${node.outgoing}" stroke-width="5" stroke-linecap="round" ${nodes[i+1].gapBefore?'stroke-dasharray="3 4"':''} opacity="${currentIndex>i?.3:1}"/>`).join('')}${nodes.map((node,i)=>`<circle cx="${x(i)}" cy="14" r="${i===currentIndex?6:node.transfer?5:3}" fill="${i===currentIndex?'#11151C':'#fff'}" stroke="${node.outgoing}" stroke-width="${node.transfer?3:2}" opacity="${currentIndex>i?.35:1}"/>`).join('')}</svg>`;
}
export function renderMiniRoute(state) {
 if(!routeDiagram(state).nodes.length)return '';
 return `<button class="route-diagram-launcher color-route-launcher" data-swipe-ignore data-action="route-diagram" aria-label="${e(miniText(state.language,'details'))}" title="${e(miniText(state.language,'route'))}">${renderRouteStrip(state)}${icon('chevron-right',15)}</button>`;
}
