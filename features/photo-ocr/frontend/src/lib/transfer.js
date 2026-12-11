import doors from './transfer-doors.json';
import { both } from '../i18n.js';
import { stopsFor } from './journey.js';

export const doorSource = 'https://data.seoul.go.kr/dataList/OA-22521/L/1/datasetView.do';
const station = name => (name || '').replace(/\(.*?\)|\s+/g,'').replace(/역$/,'');
const line = ride => (ride.linesKo?.[0] || ride.lines?.[0] || '').replace(/^수도권\s*/,'').trim();
export function transferAt(steps,index) {
  const prev = steps[index-1];
  const walk = steps[index]?.type === 'walk';
  const next = steps[index+(walk?1:0)];
  if (prev?.type!=='subway' || next?.type!=='subway') return null;
  const at=station(prev.toKo || prev.to), dest=station(next.fromKo || next.from);
  const before=stopsFor(prev).at(-2);
  const key=[at,dest,line(prev),station(before?.nameKo),line(next),station(next.nextKo)].join('|');
  const positions=doors[key]?.split('/');
  if (!positions && (!at || at!==dest)) return null;
  return {prev,next,walk,positions};
}
export const transferTasks=['findTransfer','followTransfer','checkTransferSide'];
export function transferWords(info,index,t,lang) {
  const {next,prev,positions}=info;
  const place=both(prev.to,prev.toKo,lang);
  const label=next.lines?.join(' / ') || t('subway');
  const side=both(next.next,next.nextKo,lang) || next.way;
  const sideLabel=side || both(next.to,next.toKo,lang);
  const phraseLine=line(next), phraseSide=next.nextKo || next.way || next.toKo;
  const details=[
    [place,label+' · 갈아타는 곳',positions && t('doorOff')+' '+positions[0]],
    [label,t('corridorSign')],
    [label,sideLabel,positions && t('doorBoard')+' '+positions[1]],
  ];
  const phrases=[
    (prev.toKo || prev.to)+'에서 내렸어요. '+phraseLine+' 환승 통로 입구가 어디인가요?',
    phraseLine+'으로 갈아타려고 해요. 이 개찰구를 지나야 하나요?',
    phraseLine+' '+phraseSide+' 방면 승강장이 여기가 맞나요?',
  ];
  return {title:t(transferTasks[index]), detail:details[index].filter(Boolean).join(' · '),
    button:t(['foundTransfer','pastCorridor','platformReached'][index]),phrase:phrases[index]};
}
