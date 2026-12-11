const n = (ko, en, ja, zh) => ({ ko, en, ja, zh });
const myeongdong = { id: 'myeongdong', name: n('명동', 'Myeongdong', '明洞', '明洞'), coordinates: [126.9864, 37.5609] };
const ddp = { id: 'ddp', name: n('동대문역사문화공원', 'Dongdaemun History & Culture Park', '東大門歴史文化公園', '东大门历史文化公园'), coordinates: [127.0078, 37.5652] };
const seongsu = { id: 'seongsu', name: n('성수', 'Seongsu', '聖水', '圣水'), coordinates: [127.0559, 37.5446] };
const chungmuro = n('충무로', 'Chungmuro', '忠武路', '忠武路');
const sindang = n('신당', 'Sindang', '新堂', '新堂');
export function demoRoute(input) {
  const from = input.originCoordinates ? { id: 'current', name: n('현재 위치', 'Current location', '現在地', '当前位置'), coordinates: input.originCoordinates } : myeongdong;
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
  return { id: `demo-myeongdong-seongsu-${Date.now()}`, source: 'demo', steps: [...(input.originCoordinates ? [walk] : []), ride4, transfer, ride2, arrive] };
}
export function demoObservation({ demoCase, step }) {
  const next = step === 'ride-2' ? { correct: '신당', wrong: '을지로4가' } : { correct: '충무로', wrong: '회현' };
  if (!['correct', 'wrong', 'uncertain'].includes(demoCase)) throw new Error('INVALID_INPUT');
  return { text: demoCase === 'uncertain' ? '…' : `다음 역 ${next[demoCase]}`, nextStops: demoCase === 'uncertain' ? [] : [next[demoCase]], confidence: demoCase === 'uncertain' ? 0.3 : 0.96, context: 'onboard' };
}
