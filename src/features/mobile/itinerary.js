import {railLineLabel} from '../../shared/rail-lines.js';
import {localized} from '../../shared/contracts.js';
import {guidanceLocations} from '../../shared/guidance.js';
import {escapeHTML as e,icon} from './html.js';
import {placeName} from './guidance-ui.js';
const rows={
 journey:['가는 여정','Your journey','移動の行程','我的行程'],board:['탑승','Board','乗車','上车'],transfer:['환승','Transfer','乗り換え','换乘'],alight:['하차','Get off','降車','下车'],arrive:['도착','Arrive','到着','到达'],walk:['도보 이동','Walk','徒歩移動','步行'],
 stops:['정차역 보기','Show stations','停車駅を見る','查看停靠站'],noStops:['정차 순서 정보가 없어요.','Station order is unavailable.','停車順の情報がありません。','暂无停靠顺序信息。'],
 current:['현재 위치','Current location','現在地','当前位置'],next:['다음 역','Next station','次の駅','下一站'],route:['안내 경로 기준','Based on route progress','案内経路に基づく位置','根据导航进度'],sign:['표지에서 확인','Confirmed from a sign','案内表示で確認','已通过标志确认'],
 count:['{count}개 역 이동','{count} stops','{count}駅移動','乘坐{count}站'],direction:['이동 방향','Travel direction','進行方向','行驶方向'],subway:['{line}호선','Line {line}','{line}号線','{line}号线'],bus:['{line}번 버스','Bus {line}','{line}番バス','{line}路公交车']
};
export const itineraryText=(language,key,values={})=>key==='subway' && values.line ? railLineLabel(values.line,language) : (rows[key]?.[['ko','en','ja','zh'].indexOf(language)] || rows[key]?.[0] || key).replace(/\{(\w+)\}/g,(_,key)=>values[key] ?? '');
export function guidanceMilestone(state) {
 const step=state.route?.steps[state.stepIndex];
 if(!step) return {place:null,label:'nextPosition'};
 if(step.kind==='ride') return {place:step.to,label:state.route.steps[state.stepIndex+1]?.kind==='transfer'?'nextTransfer':'alightPosition'};
 return {place:step.to,label:step.kind==='transfer'?'nextTransfer':step.kind==='walk'?'nextWalk':'nextPosition'};
}
export function renderItinerary(state,ui={}) {
 const tr=(key,values)=>e(itineraryText(state.language,key,values));
 const locations=guidanceLocations(state);
 return `<ol class="journey-segments">${state.route.steps.map((step,index)=>{
 const active=index===state.stepIndex,past=index<state.stepIndex,transfer=state.route.steps[index+1]?.kind==='transfer';
 const phase=step.kind==='ride'?'board':step.kind==='transfer'?'transfer':step.kind==='arrive'?'arrive':'walk';
 const stationList=step.kind==='ride' && step.stops?.length>=2?step.stops:null;
 const line=step.line?itineraryText(state.language,step.transport==='bus'?'bus':'subway',{line:step.line}):localized(step.title,state.language);
 const content=`<span class="journey-kind">${icon(step.kind==='ride'?'train':step.kind==='transfer'?'swap':step.kind==='arrive'?'check':'walk',17)}${tr(phase)}</span><span class="journey-leg-copy"><strong>${e(step.kind==='ride'?line:localized(step.title,state.language))}</strong><span class="journey-endpoints">${placeName(step.from,state.language)}${step.from.id===step.to.id?'':`<span aria-hidden="true">→</span>${placeName(step.to,state.language)}`}</span>${step.kind==='ride'?`<small>${stationList?tr('count',{count:stationList.length-1}):tr('noStops')} · ${tr(transfer?'transfer':'alight')}</small>`:''}</span>`;
 const rail=stationList?`<div class="journey-line" role="region" aria-label="${e(line)} · ${tr('stops')}"><p class="journey-line-direction">${icon('chevron-down',16)}${tr('direction')} · ${placeName(step.to,state.language)}</p><ol class="journey-stations">${stationList.map((station,i)=>{
 const current=active && locations.current?.id===station.id;
 const next=active && !state.recoveryRequired && state.direction?.status!=='wrong' && locations.next?.id===station.id && !current;
 const end=i===stationList.length-1;
 return `<li class="journey-station ${current?'is-current':''} ${active && i<(state.stopIndex || 0) || past?'is-passed':''}" ${current?'aria-current="location"':''}><span class="station-node" aria-hidden="true"></span><span class="station-copy">${placeName(station,state.language)}${current?`<span class="station-state">${tr('current')} · ${tr(locations.currentSource==='sign'?'sign':'route')}</span>`:next?`<span class="station-state next">${tr('next')}</span>`:''}</span>${i===0 || end?`<span class="station-event">${tr(i===0?'board':transfer?'transfer':'alight')}</span>`:''}</li>`;
 }).join('')}</ol></div>`:'';
 const expanded=ui.expandedLegs?.[index] ?? active;
 return `<li class="journey-segment ${active?'is-active':''}" ${active?'aria-current="step"':''}>${step.kind==='ride'?`<details class="journey-leg" data-route-leg="${index}" ${expanded?'open':''}><summary aria-label="${e(line)} · ${tr('stops')}">${content}${icon('chevron-down',18)}</summary>${rail || `<p class="journey-no-stops">${tr('noStops')}</p>`}</details>`:`<div class="journey-milestone">${content}</div>`}</li>`;
 }).join('')}</ol>`;
}
