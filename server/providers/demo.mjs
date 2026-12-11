const n = (ko, en, ja, zh) => ({ ko, en, ja, zh });
const myeongdong = { id: 'myeongdong', name: n('명동', 'Myeongdong', '明洞', '明洞'), coordinates: [126.9864, 37.5609] };
const ddp = { id: 'ddp', name: n('동대문역사문화공원', 'Dongdaemun History & Culture Park', '東大門歴史文化公園', '东大门历史文化公园'), coordinates: [127.0078, 37.5652] };
const seongsu = { id: 'seongsu', name: n('성수', 'Seongsu', '聖水', '圣水'), coordinates: [127.0559, 37.5446] };
const chungmuro = n('충무로', 'Chungmuro', '忠武路', '忠武路');
const sindang = n('신당', 'Sindang', '新堂', '新堂');
export function demoRoute(input) {
  if(input.destination==='동대문디자인플라자') return demoBusRoute(input);
  const from = input.originCoordinates ? { id: 'current', name: input.origin && input.origin!=='명동' ? n(input.origin,input.origin,input.origin,input.origin) : n('현재 위치', 'Current location', '現在地', '当前位置'), coordinates: input.originCoordinates } : myeongdong;
  const ride4 = {
    id: 'ride-4', kind: 'ride', line: '4', color: '#1686c6', from: myeongdong, to: ddp,
    title: n('4호선 · 충무로 방면', 'Line 4 · toward Chungmuro', '4号線・忠武路方面', '4号线 · 忠武路方向'),
    instruction: n('다음 역이 충무로인지 확인하고 탑승하세요. 동대문역사문화공원에서 내리세요.', 'Check that the next stop is Chungmuro. Get off at Dongdaemun History & Culture Park.', '次の駅が忠武路か確認して乗車。東大門歴史文化公園で降りてください。', '确认下一站是忠武路后上车。在东大门历史文化公园下车。'),
    expectedNext: [chungmuro], oppositeNext: [n('회현', 'Hoehyeon', '会賢', '会贤')], geometry: [myeongdong.coordinates, [126.9941, 37.5613], ddp.coordinates]
  };
  const transfer = { id: 'transfer-2', kind: 'transfer', from: ddp, to: ddp, title: n('2호선으로 환승', 'Transfer to Line 2', '2号線に乗り換え', '换乘2号线'), instruction: n('초록색 2호선 표지를 따라 신당 방면 승강장으로 가세요.', 'Follow green Line 2 signs to the platform toward Sindang.', '緑の2号線の案内に沿って新堂方面のホームへ。', '沿绿色2号线标志前往新堂方向站台。'), geometry: [ddp.coordinates, ddp.coordinates] };
  const ride2 = { id: 'ride-2', kind: 'ride', line: '2', color: '#25a66a', from: ddp, to: seongsu, title: n('2호선 · 신당 방면', 'Line 2 · toward Sindang', '2号線・新堂方面', '2号线 · 新堂方向'), instruction: n('다음 역이 신당인지 확인하세요. 성수에서 내리세요.', 'Check that the next stop is Sindang. Get off at Seongsu.', '次の駅が新堂か確認。聖水で降りてください。', '确认下一站是新堂，在圣水下车。'), expectedNext: [sindang], oppositeNext: [n('을지로4가', 'Euljiro 4-ga', '乙支路4街', '乙支路4街')], geometry: [ddp.coordinates, [127.0194, 37.5659], [127.0294, 37.5645], [127.0371, 37.5615], [127.0436, 37.5553], [127.0474, 37.5472], seongsu.coordinates] };
  const arrive = { id: 'arrive', kind: 'arrive', from: seongsu, to: seongsu, title: n('성수 도착', 'Arrive at Seongsu', '聖水に到着', '到达圣水'), instruction: n('목적지에 도착했습니다. 출구 표지를 확인하세요.', 'You have arrived. Check the exit signs.', '目的地に到着しました。出口の案内を確認してください。', '已到达目的地，请确认出口标志。'), geometry: [seongsu.coordinates, seongsu.coordinates] };
  const walk = { id: 'recovery-walk', kind: 'walk', from, to: myeongdong, title: n('현재 위치에서 명동으로', 'Return to Myeongdong', '現在地から明洞へ', '从当前位置前往明洞'), instruction: n('시연 경로입니다. 실제 보행 경로가 아닙니다.', 'Illustrative recovery path, not a walking route.', '復帰の例です。実際の徒歩経路ではありません。', '此为恢复路线示例，并非真实步行路线。'), geometry: [from.coordinates, myeongdong.coordinates] };
  const station=(id,name,coordinates)=>({id,name,coordinates});
  const chung=station('chungmuro',chungmuro,[126.9941,37.5613]);
  const hoe=station('hoehyeon',n('회현','Hoehyeon','会賢','会贤'),[126.9785,37.5585]);
  const stops2=[ddp,
    station('sindang',sindang,[127.0194,37.5659]),
    station('sangwangsimni',n('상왕십리','Sangwangsimni','上往十里','上往十里'),[127.0294,37.5645]),
    station('wangsimni',n('왕십리','Wangsimni','往十里','往十里'),[127.0371,37.5615]),
    station('hanyang',n('한양대','Hanyang Univ.','漢陽大','汉阳大学'),[127.0436,37.5553]),
    station('ttukseom',n('뚝섬','Ttukseom','トゥクソム','纛岛'),[127.0474,37.5472]),seongsu];
  const euljiro=station('euljiro4',n('을지로4가','Euljiro 4-ga','乙支路4街','乙支路4街'),[126.9977,37.5666]);
  const sourceUrl='https://english.seoul.go.kr/wp-content/uploads/2025/09/route-map.pdf';
  const adjacency=(line,stationId,neighbors)=>({line,stationId,neighbors,verified:true,sourceUrl});
  Object.assign(ride4,{transport:'subway',durationMinutes:5,stops:[myeongdong,chung,ddp],adjacencies:[adjacency('4','myeongdong',[chung,hoe]),adjacency('4','chungmuro',[ddp,myeongdong])]});
  Object.assign(ride2,{transport:'subway',durationMinutes:16,stops:stops2,adjacencies:stops2.slice(0,-1).map((station,i)=>adjacency('2',station.id,[stops2[i+1],i===0?euljiro:stops2[i-1]]))});
  transfer.to={...ddp,id:'ddp-line2-platform',name:n('동대문역사문화공원 2호선 승강장','DDP Line 2 platform','東大門歴史文化公園 2号線ホーム','东大门历史文化公园 2号线站台')};
  transfer.durationMinutes=4; arrive.durationMinutes=2; walk.durationMinutes=undefined;
  return { id: `demo-myeongdong-seongsu-${Date.now()}`, source: 'demo', steps: [...(input.originCoordinates ? [walk] : []), ride4, transfer, ride2, arrive] };
}
export function demoBusRoute(input={}) {
  const from={...myeongdong,id:'demo-myeongdong-stop',name:n('명동 버스정류장','Myeongdong bus stop','明洞バス停','明洞公交站')};
  const to={...ddp,id:'demo-ddp-stop',name:n('DDP 버스정류장','DDP bus stop','DDPバス停','DDP公交站')};
  const ride={id:'ride-bus507',kind:'ride',transport:'bus',line:'507',color:'#2873b9',from,to,stops:[from,to],durationMinutes:20,
    title:n('507번 버스 · DDP 방면','Bus 507 · toward DDP','507番バス・DDP方面','507路公交车 · DDP方向'),
    instruction:n('시연 경로입니다. 탑승 전 현장 정류장 번호와 방면을 확인하세요.','Illustrative journey. Check the stop number and direction before boarding.','デモ経路です。乗車前に停留所番号と行先をご確認ください。','此为演示路线，上车前请核对站点编号与方向。'),
    expectedNext:[],oppositeNext:[],geometry:[from.coordinates,[126.9941,37.5613],to.coordinates],stopVerification:{verified:false,sourceUrl:'',boardingStopId:null,oppositeStopIds:[]}};
  const arrive={id:'arrive-ddp',kind:'arrive',from:to,to,durationMinutes:2,title:n('DDP 도착','Arrive at DDP','DDPに到着','到达DDP'),instruction:n('내린 위치와 목적지 방향을 확인하세요.','Check where you got off and the way to your destination.','降りた場所と目的地への方向をご確認ください。','请确认下车位置及前往目的地的方向。'),geometry:[to.coordinates,to.coordinates]};
  return {id:`demo-bus507-${Date.now()}`,source:'demo',steps:[...(input.originCoordinates?[{id:'facility-walk',kind:'walk',from:{id:'facility-origin',name:n(input.origin,input.origin,input.origin,input.origin),coordinates:input.originCoordinates},to:from,title:n('명동 정류장으로','To Myeongdong bus stop','明洞バス停へ','前往明洞公交站'),instruction:n('시연 경로입니다. 실제 보행 경로가 아닙니다.','Illustrative path, not a walking route.','デモ経路です。実際の徒歩経路ではありません。','此为演示路线，并非真实步行路线。'),geometry:[input.originCoordinates,from.coordinates]}]:[]),ride,arrive]};
}
export function demoObservation({ demoCase, step, stationId }) {
  if (!['correct','wrong','uncertain'].includes(demoCase)) throw new Error('INVALID_INPUT');
  const ride=demoRoute({}).steps.find(s=>s.id===(step || 'ride-4'));
  const at=ride?.stops?.find(s=>s.id===stationId) || ride?.from;
  const data=ride?.adjacencies?.find(a=>a.stationId===at?.id);
  const index=ride?.stops?.findIndex(s=>s.id===at?.id), expected=ride?.stops?.[index+1];
  const station=data?.neighbors.find(n=>demoCase==='correct'?n.id===expected?.id:n.id!==expected?.id);
  const clear=demoCase!=='uncertain' && station;
  return {text:clear?`현재 역 ${at.name.ko} · 다음 역 ${station.name.ko}`:'…',nextStops:clear?[station.name.ko]:[],confidence:clear ? 0.96 : 0.3,context:'onboard',...(clear?{currentStation:at.name.ko,line:ride.line}:{})};
}
