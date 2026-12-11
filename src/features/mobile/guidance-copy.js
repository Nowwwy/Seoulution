import {railLineLabel} from '../../shared/rail-lines.js';
import {localized} from '../../shared/contracts.js';
const rows = {
  subwayService:['지하철 {line}','Subway {line}','地下鉄{line}','地铁{line}'],
  busService:['{line}번 버스','Bus {line}','{line}番バス','{line}路公交车'],
  walkFrom:['도보 출발','Walk from','徒歩の出発地','步行起点'],
  walkBoard:['걸어서 탑승할 곳','Walk to board','徒歩で乗車地点へ','步行至乘车点'],
  walkEnd:['걸어서 갈 곳','Walk to','徒歩の目的地','步行目的地'],
  transferRailSigns:['{line} 환승 표지를 따라가세요','Follow the signs for {line}','{line}の乗り換え案内に従ってください','请跟随{line}换乘指示'],
  transferSigns:['환승 표지를 따라가세요','Follow the transfer signs','乗り換え案内に従ってください','请跟随换乘指示'],
  transferDisplay:['전광판에서 확인할 다음 역','Next station on the display','電光掲示板で確認する次の駅','在显示屏上确认下一站'],
  transferCheckSign:['이 표지 확인','Check this sign','標識を確認','核对标志'],
  transferUnknown:['다음 역 정보가 없어요','Next station unavailable','次の駅の情報がありません','暂无下一站信息'],
  transferBus:['{line} 정류장으로 가세요','Go to the stop for {line}','{line}の乗り場に向かってください','请前往{line}站牌处'],
  walking:['도보 이동','Walk','徒歩移動','步行'],
  fixMap:['지도 수정','Fix the map','地図を修正','修正地图'],
  walkGapHint:['상세 보행로 미제공','Walking path unavailable','詳細な徒歩経路なし','暂无详细步行路线'],
  progressPin:['안내 위치','Journey position','案内位置','导航位置'],
  alightPosition:['하차 위치','Alighting location','降車位置','下车位置'],
  currentPosition:['현재 위치','Current location','現在地','当前位置'],nextPosition:['다음 위치','Next location','次の場所','下一位置'],nextStation:['다음 역','Next station','次の駅','下一站'],nextBusStop:['다음 정류장','Next bus stop','次の停留所','下一站'],nextTransfer:['다음 환승 위치','Transfer location','乗り換え先','换乘位置'],nextWalk:['다음 도보 위치','Walk to','徒歩の目的地','步行目的地'],
  sourceRoute:['안내 경로 기준','Based on the planned route','予定経路に基づく位置','根据计划路线'],sourceSign:['표지에서 확인','Confirmed from a sign','案内表示で確認','已通过标志确认'],displayChecked:['전광판의 다음 역 확인','Next station checked on display','表示の次の駅を確認','已核对显示屏下一站'],
  minutesLeft:['분 남음 · 예상','min left · estimated','分・残り目安','分钟 · 预计剩余'],etaUnavailable:['예상 시간 확인 필요','Estimate unavailable','所要時間は未確認','暂无预计时间'],
  confirmNextStation:['다음 역 도착을 확인했어요','I arrived at the next station','次の駅への到着を確認','已确认到达下一站'],confirmNextBus:['다음 정류장 도착을 확인했어요','I arrived at the next stop','次の停留所への到着を確認','已确认到达下一站'],transferDone:['환승 승강장에 도착했어요','I reached the transfer platform','乗り換えホームに着きました','已到达换乘站台'],confirmAlightAt:['{place}에서 내렸는지 확인해주세요.','Confirm that you got off at {place}.','{place}で降りたことを確認してください。','请确认您已在{place}下车。'],
  questionCard:['한국어 질문 카드','Korean question card','韓国語の質問カード','韩语求助卡'],backGuidance:['길안내로 돌아가기','Back to directions','移動案内に戻る','返回路线指引'],showQuestion:['한국어 질문 열기','Open Korean question','韓国語の質問を開く','打开韩语求助卡'],showDirection:['방향 확인 열기','Check direction','方向を確認','确认方向'],showThisCard:['이 화면을 주변 분에게 보여주세요.','Show this screen to someone nearby.','近くの方にこの画面を見せてください。','请向身边的人出示此屏幕。'],questionTranslation:['질문 번역','Translation','質問の翻訳','问题翻译'],
  confirmDirection:['지금 가는 방향 확인','Check your direction','今の進行方向を確認','确认当前方向'],boardingStation:['탑승·현재 역','Boarding / current station','乗車・現在の駅','上车 / 当前站'],selectNextStation:['전광판에 보이는 다음 역을 눌러주세요.','Tap the next station shown on the display.','表示に出ている次の駅を選んでください。','请选择显示屏上的下一站。'],notListed:['표시된 역이 선택지에 없어요','My station is not listed','表示の駅が選択肢にありません','显示的站名不在选项中'],noAdjacent:['현재 역과 노선의 양쪽 인접역 정보를 확인할 수 없어요. 사진이나 질문 카드로 확인해주세요.','Verified adjacent stations are unavailable for this station and line. Check a photo or ask for help.','この駅・路線の両隣駅を確認できません。写真や質問カードで確認してください。','暂无当前站与线路两侧相邻站的可靠信息，请拍照或使用求助卡。'],
  correctPlatform:['다음 역이 {place}인 방향의 승강장을 찾아주세요.','Find the platform where the next station is {place}.','次の駅が{place}になるホームへ移動してください。','请前往下一站为{place}的站台。'],wrongTrain:['다음 역 {place}에서 안전하게 내린 뒤 반대 방향 승강장을 확인하세요.','Get off safely at the next stop, {place}, then check the opposite platform.','次の駅の{place}で安全に降りて、反対方向のホームを確認してください。','请在下一站{place}安全下车，再确认反方向站台。'],evidenceNextOnly:['다음 역 표시는 현재 역을 확인한 근거가 아닙니다.','The next-station display does not confirm your current station.','次の駅の表示だけでは現在の駅は確認できません。','下一站显示不能证明当前所在站。'],
  photoFallback:['표지 사진으로 확인','Check a sign photo','案内表示の写真で確認','通过标志照片确认'],unknownFallback:['확인할 수 없다면 사진을 찍거나 한국어 질문을 보여주세요.','If unsure, check a photo or show the Korean question.','確認できない場合は写真か韓国語の質問で確認してください。','如无法确认，请拍照或出示韩语问题。'],sampleGood:['예시 사진 · 올바른 방향','Sample photo · correct','写真例・正しい方向','示例照片 · 正确方向'],sampleBad:['예시 사진 · 반대 방향','Sample photo · opposite','写真例・反対方向','示例照片 · 相反方向'],sampleBlur:['예시 사진 · 판독 불가','Sample photo · unclear','写真例・不鮮明','示例照片 · 无法识别'],
  busStopCheck:['정류장 번호 확인','Check bus stop number','停留所番号を確認','确认公交站编号'],busStopPrompt:['현장 표지의 정류장 번호 5자리를 입력해주세요.','Enter the 5-digit number on the bus stop sign.','停留所の標識にある5桁の番号を入力してください。','请输入现场站牌上的5位编号。'],checkStop:['번호 대조하기','Check number','番号を照合','核对编号'],stopMatches:['예정된 탑승 정류장 번호와 같아요. 버스 번호와 방면도 확인하세요.','This matches the boarding stop. Also check the bus number and direction.','予定の乗車停留所と一致します。バスの番号・行先も確認してください。','与计划上车站编号一致，请同时核对公交线路和方向。'],stopOpposite:['확인된 반대편 정류장 번호예요. 탑승할 정류장을 다시 확인하세요.','This is the verified opposite stop. Check your boarding stop again.','反対側の停留所番号です。乗る停留所を再確認してください。','这是已确认的对面站点编号，请重新确认上车站。'],busNoData:['공급자가 확인한 정류장 번호가 없어 번호만으로 방향을 판단할 수 없어요.','No verified stop number is available. The number alone cannot confirm direction.','確認済みの停留所番号がないため、番号だけで方向は判断できません。','暂无可靠站点编号，无法仅凭编号判断方向。'],busOnboard:['탑승 중에는 GPS 이탈 알림과 다음 정류장 표지를 함께 확인하세요.','On board, check GPS route alerts and the next-stop sign together.','乗車中はGPSの経路逸脱と次の停留所表示を併せて確認してください。','乘车时请结合GPS偏离提醒与下一站标志确认。'],
  q_board:['여기 {place}에서 {destination}에 가려면 {line} 탑승이 맞나요?','Should I take {line} here at {place} to get to {destination}?','ここ{place}から{destination}に行くには{line}に乗ればよいですか？','从这里的{place}前往{destination}，应该乘坐{line}吗？'],
  q_boardNext:['다음 정차지가 {place}인 {line}에 타면 {destination}에 갈 수 있나요?','Can I reach {destination} by taking {line} with {place} as the next station?','次の停車場所が{place}の{line}に乗れば{destination}に行けますか？','乘坐下一站为{place}的{line}，能到{destination}吗？'],
  q_ride:['지금 위치가 {place}인가요? 목적지 {destination}까지 가는 방향이 맞나요?','Is our current location {place}? Is this the right direction to {destination}?','今の場所は{place}ですか？{destination}へ向かう方向で合っていますか？','当前位置是{place}吗？前往{destination}的方向对吗？'],
  q_rideNext:['다음 {place}에서도 내리지 않고 계속 타고 있으면 되나요?','Should I stay on board at the next stop, {place}?','次の{place}でも降りずに乗り続ければよいですか？','到下一站{place}时不用下车，继续乘坐就可以吗？'],
  q_transfer:['{place}에서 {line}으로 갈아타려면 어떻게 가야 하나요?','How do I get to {line} to transfer at {place}?','{place}で{line}に乗り換えるにはどう行けばよいですか？','在{place}换乘{line}应该怎么走？'],
  q_transferPlatform:['여기 {place}에서 {destination} 방면 {line}을 타면 되나요?','Should I take {line} toward {destination} here at {place}?','ここ{place}で{destination}方面の{line}に乗ればよいですか？','在这里的{place}乘坐前往{destination}方向的{line}对吗？'],
  q_alert:['여기가 {place}인가요? 목적지 {destination}까지 어떻게 가야 하나요?','Is this {place}? How can I get to {destination}?','ここは{place}ですか？{destination}へはどう行けばよいですか？','这里是{place}吗？前往{destination}该怎么走？'],
  q_alight:['{place}에서 내려야 하나요?','Should I get off at {place}?','{place}で降りればよいですか？','我应该在{place}下车吗？'],
  q_walk:['{place}에서 {next}까지 어떻게 걸어가나요?','How do I walk from {place} to {next}?','{place}から{next}までどう歩けばよいですか？','从{place}步行到{next}该怎么走？'],
  q_walkNext:['{place}에 가려면 어디로 걸어가야 하나요?','Which way should I walk to {place}?','{place}へはどちらに歩けばよいですか？','步行去{place}应该往哪边走？'],
  q_exit:['{place}에서 밖으로 나가려면 어느 출구로 가야 하나요?','Which exit should I use to leave {place}?','{place}から外に出るにはどの出口へ行けばよいですか？','从{place}离开车站，应走哪个出口？'],
  q_platform:['{place}에서 목적지 {destination}까지 가는 올바른 방향의 승강장을 알려주실 수 있나요?','Could you show me the platform at {place} for the right direction to {destination}?','{place}で{destination}へ向かう正しい方向のホームを教えてください。','能告诉我{place}前往{destination}的正确方向站台吗？'],
  q_recovery:['반대 방향으로 이동한 것 같아요. {destination}에 가려면 어디에서 내려 어떻게 돌아가야 하나요?','I think I am going the wrong way. Where should I get off and return to reach {destination}?','反対方向に来たようです。{destination}へ行くにはどこで降りて戻ればよいですか？','我可能走反了。前往{destination}应在哪里下车并返回？'],
  q_unknown:['{destination}에 가려면 다음에 무엇을 해야 하나요?','What should I do next to get to {destination}?','{destination}へ行くには次に何をすればよいですか？','前往{destination}，接下来应该怎么做？'],
  lineSubway:['{line}호선','Line {line}','{line}号線','{line}号线'],lineBus:['{line}번 버스','bus {line}','{line}番バス','{line}路公交车'],
  lineSuffix:['호선','','号線','号线'],
  newSearch:['새 경로 설정','Plan a new route','新しい経路を検索','规划新路线']
};
export const guidanceDictionaries=Object.fromEntries(['ko','en','ja','zh'].map((l,i)=>[l,Object.fromEntries(Object.entries(rows).map(([key,values])=>[key,values[i]]))]));
export function guidanceText(language,key,values={}) {
  if (key==='lineSubway' && values.line) return railLineLabel(values.line,language);
  return (guidanceDictionaries[language]?.[key] || guidanceDictionaries.ko[key] || key).replace(/\{(\w+)\}/g,(_,k)=>values[k] ?? '');
}
export function transitLabel(step,language) {
  const line=String(step.line || '').trim();
  if(!line) return localized(step.title,language);
  if(step.transport==='bus' || step.mode==='BUS') return guidanceText(language,'busService',{line});
  return guidanceText(language,'subwayService',{line:railLineLabel(line,language)});
}
