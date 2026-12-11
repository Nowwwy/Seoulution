"""Move guidance agent: decides the next action from a verified result and writes the guidance line.

The plan's system prompt turned into rules: give the action to take now, say where to get off first when
going the wrong way, and ask one question when evidence is missing. Names come only from the verified
result or the planned step. The lines are team-reviewed templates (plan p.10), not generated text.
"""
from __future__ import annotations

import re

from ..contracts import LANGS


def _at(lang: str) -> int:
    return LANGS.index(lang) if lang in LANGS else 0


def _fill(template: str, values: dict) -> str:
    return re.sub(r'\{(\w+)\}', lambda m: str(values.get(m.group(1)) or ''), template)


def both(name: str | None, name_ko: str | None, lang: str) -> str:
    """'Hoehyeon (회현)' for foreign languages, '회현' for Korean."""
    if lang == 'ko':
        return name_ko or name or ''
    if not name_ko or name_ko == name:
        return name or name_ko or ''
    opening, closing = ('（', '）') if lang in ('ja', 'zh') else (' (', ')')
    return (name or name_ko) + opening + name_ko + closing


LINES = {
    'boardReverseAboard': ['사진 속 화살표는 반대 방향인 {place} 방면이에요. {end}에 가려면 {next} 방면입니다. 차내 전광판에도 {place} 역명이 ‘다음 역’으로 뜨면 그 역에서 내려 반대 방면으로 갈아타세요.', 'The sign points the other way, toward {place}. For {end}, you need {next}. If the train display also shows {place} as the next stop, get off there and change direction.', '写真の矢印は逆の{place}方面です。{end}へは{next}方面です。車内表示の次の駅も{place}なら、そこで降りて反対方面に乗り換えてください。','照片中的箭头指向相反的{place}方向。前往{end}应乘{next}方向。如果车内屏幕也显示下一站是{place}，请在那里下车换乘反方向。'],
    'loopYes': ['맞는 방향이에요. 전광판에 {circle}이라고 표시돼 있어요. {end} 방면으로 가시면 돼요.', 'Right direction. The display shows {circle}, which serves your route toward {end}.', '正しい方面です。表示は{circle}です。{end}方面に進んでください。','方向正确。屏幕显示{circle}，可前往{end}。'],
    'loopOther': ['반대 방향이에요. 사진은 {circle}이고 경로는 {required}입니다. 이미 탔다면 다음 정차역에서 내려 {required} 승강장으로 가세요.', 'Wrong direction. The display shows {circle}. You need {required}. If aboard, get off at the next stop and change platforms.', '逆方向です。表示は{circle}で、必要なのは{required}です。乗車中なら次の停車駅で降りて乗り換えてください。','方向相反。屏幕显示{circle}，需要乘坐{required}。如果已经上车，请在下一站下车换乘。'],
    'gpsPhoto': ['사진에서 방향을 읽기 어려워요. GPS로는 {gps} 근처예요. 다음 역이 {next}라고 뜨면 맞는 방향입니다.','This photo is unclear. GPS places you near {gps}. If the next stop is {next}, you are going the right way.','写真から方向を読み取れません。GPSでは{gps}付近です。次が{next}なら正しい方面です。','照片里看不清方向。GPS显示你在{gps}附近。若下一站显示{next}，方向正确。'],
    'rightEntrance': ['맞는 역 입구예요. {current}에서 들어가 다음 역이 {next}인 {line} 승강장으로 가세요.', 'Right entrance at {current}. Go inside and follow {line} toward {next}.','{current}の入口で合っています。{line}の次が{next}になるホームへ進んでください。','这是正确的{current}站入口。请前往{line}下一站为{next}的站台。'],
    'atBoardStation': ['타려던 역이 맞아요. {current}에서 다음 역이 {next}인 쪽이 {end} 방면이에요.', 'You are at your boarding station, {current}. For {end}, look for {next} as the next stop.','乗車駅の{current}です。{end}へは次が{next}になる方面です。','这里是上车站{current}。前往{end}，请选择下一站为{next}的方向。'],
    'arrivedDisplay': ['계획한 하차역에 도착했어요. 이번 역 {current}에서 내리세요.', 'This stop is {current}, your planned stop. Get off here.','次に降りる予定の{current}です。ここで降りてください。','本站是计划下车的{current}。请在此下车。'],
    'atExitStation': ['사진에 표시된 {current}은 이번 구간의 하차역이에요. 다음 이동 단계를 확인하세요.', 'The sign shows {current}, the end of this leg. Check the next step.','表示はこの区間の降車駅{current}です。次の移動手順を確認してください。','照片显示的是本段下车站{current}。请查看下一步。'],
    'stationAlongRoute': ['경로에 있는 역을 지나고 있어요. 사진에 표시된 역은 {current}입니다. 여기서 {end}에 가려면 전광판의 다음 역이 {next}인지 확인하세요.', '{current} is on your route. From here, check that the next stop toward {end} is {next}.','{current}は経路上です。{end}へは次の駅が{next}か確認してください。','{current}在行程线路上。前往{end}，请确认下一站为{next}。'],
    'otherEntrance': ['사진에 보이는 역 입구는 {current}입니다. 계획한 승차역은 {board}입니다. 지도에서 {board} 쪽으로 이동하세요.', 'This entrance is at {current}. Your boarding station is {board}. Follow the map to {board}.','写真は{current}の入口です。乗車予定の{board}へ地図に沿って移動してください。','照片是{current}的入口。计划上车站是{board}，请跟随地图前往。'],
    'otherStation': ['표시된 역은 {current}이고, 이번 경로는 {board}에서 {end}까지예요. 지도에서 현재 위치와 경로를 확인하세요.', 'The sign shows {current}. This leg runs from {board} to {end}. Check your position on the map.','表示は{current}です。経路は{board}から{end}までです。地図で現在地を確認してください。','显示的是{current}。本段从{board}到{end}。请在地图上确认位置。'],
    'otherExitStation': ['표지에는 {current}이라고 적혀 있어요. 계획한 하차역은 {end}입니다. 지도에서 현재 위치를 확인하세요.', 'The sign shows {current}. Your planned exit station is {end}. Check the map.','表示は{current}です。予定の降車駅は{end}です。地図を確認してください。','标志显示{current}，计划下车站是{end}。请查看地图。'],
    'photoNoDirection': ['사진에서 진행 방향을 확인할 수 없어요. {board}에서 출발할 때 전광판의 ‘다음 역’이 {next}인지 확인하세요.', 'The direction is unclear in this photo. When leaving {board}, look for {next} as the next stop.', 'この写真では進行方向を確認できません。{board}を出るとき、次の駅が{next}と表示されるか確認してください。', '这张照片看不清行驶方向。从{board}出发时，请确认屏幕上的下一站是{next}。'],
    'photoNoNext': ['이 사진에서는 진행 방향을 확인할 수 없어요. 전광판에 다음 역이 표시될 때 그 부분을 찍어 주세요.', 'The direction is unclear. Take a photo when the display shows the next stop.', 'この写真では方向を確認できません。次の駅が表示されたら、その部分を撮影してください。','这张照片看不清方向。请在显示屏标出下一站时拍下该区域。'],
    'photoBusCheck': ['이 사진으로는 버스 방향을 확인하기 어려워요. {stop}에서 {line}번 버스를 탈 때 {end} 정류장을 지나는지 확인하세요.', 'The photo does not confirm the bus direction. When boarding {line} at {stop}, check that it serves {end}.', '写真ではバスの方向を確認できません。{stop}で{line}番に乗る際、{end}に停まるか確認してください。','照片中看不清公交方向。在{stop}乘坐{line}路时，请确认会停靠{end}。'],
    'boardLeft': ['사진 왼쪽에 {next} 표기가 보여요. {end}까지 가는 경로에서 {here} 다음 역은 {next}입니다. 전광판의 다음 역과 맞는지 확인하세요.', 'The left side of the sign shows {next}. On your route to {end}, {next} follows {here}. Check the next stop on the display.', '写真の左側に{next}とあります。{end}への経路では{here}の次が{next}です。電光掲示板の次の駅を確認してください。','照片左侧写着{next}。前往{end}的路线中，{here}的下一站是{next}。请查看电子屏确认下一站。'],
    'boardRight': ['사진 오른쪽에 {next} 표기가 보여요. {end}까지 가는 경로에서 {here} 다음 역은 {next}입니다. 전광판의 다음 역과 맞는지 확인하세요.', 'The right side of the sign shows {next}. On your route to {end}, {next} follows {here}. Check the next stop on the display.', '写真の右側に{next}とあります。{end}への経路では{here}の次が{next}です。電光掲示板の次の駅を確認してください。','照片右侧写着{next}。前往{end}的路线中，{here}的下一站是{next}。请查看电子屏确认下一站。'],
    'boardTarget': ['{here}에서 {end}까지는 다음 역이 {next}인 방향이에요. 표지에서 {next} 방면을 찾으세요.', 'From {here} toward {end}, look for the direction marked {next}. It should be your next stop.', '{here}から{end}へは、次が{next}になる方面です。{next}方面の表示を探してください。','从{here}前往{end}，请找{next}方向，下一站应是{next}。'],
    'arrowYes': ['맞는 방향이에요. {here}에서 화살표가 가리키는 {next} 방면으로 가세요.', 'The arrow points toward {next}. This is the right direction from {here} toward {end}.', '矢印は{next}方面です。{here}から{end}へ向かう方向で合っています。','箭头指向{next}。这是从{here}前往{end}的正确方向。'],
    'arrowNo': ['반대 방향이에요. 이 화살표는 {place} 방면입니다. {next} 방면 승강장으로 가세요.', 'The arrow points toward {place}. For {end}, go the other way and look for the platform toward {next}.', '矢印は{place}方面です。{end}へは反対方向です。{next}方面のホームを探してください。','箭头指向{place}，与前往{end}的方向相反。请找{next}方向的站台。'],
    'ridePhoto': ['맞는 방향이에요. 다음 역은 {next}입니다. {end}까지 계속 타고 가세요.',
                  'The next stop is {next}. You’re going the right way. Stay on until {end}.',
                  '次は{next}です。方向は合っています。{end}までそのまま乗ってください。',
                  '下一站是{next}。方向正确，请继续乘坐到{end}。'],
    'exitPhoto': ['다음 역은 {next}입니다. 맞는 방향이에요. 이 역에서 내릴 준비를 하세요.',
                  'The next stop is {next}. You’re going the right way. Get ready to get off there.',
                  '次は{next}です。方向は合っています。次の駅で降りる準備をしてください。',
                  '下一站是{next}。方向正确，请准备在下一站下车。'],
    'reversePhoto': ['반대 방향이에요. 다음 역인 {exitStation}에서 내리세요. 그곳에서 반대 방면 열차를 타세요.',
                     'The next stop is {place}. You’re going the wrong way. Get off there and change to a train in the opposite direction.',
                     '次は{place}です。反対方向に進んでいます。そこで降りて反対方面の電車に乗り換えてください。',
                     '下一站是{place}。方向相反，请在那里下车，换乘反方向列车。'],
    'boardHere': ["맞는 방향입니다. 다음 역이 '{nextKo}'인 열차를 타세요.", 'Right direction. Board the train whose next station is {next}.', '正しい方向です。次の駅が{next}の電車に乗ってください。', '方向正确。请乘坐下一站为{next}的列车。'],
    'stayOn': ['이 방향이 맞아요. 그대로 타고 가세요.', 'You are going the right way. Stay on.', '正しい方向です。そのまま乗っていてください。', '方向正确，请继续乘坐。'],
    'findPlatform': ["반대 방향입니다. 다음 역이 '{nextKo}'라고 적힌 쪽에서 타세요.", 'This is the opposite direction. Board on the side where the next station reads {next}.', '反対方向です。次の駅が「{next}」と書かれた側で乗ってください。', '方向相反。请在标有下一站“{next}”的一侧上车。'],
    'alightBus': ['반대 방향입니다. 다음 정류장 {placeKo}에서 내리세요.', 'Get off at the next stop, {place}. This bus is going the other way.', '逆方向です。次の停留所「{place}」で降りてください。', '方向相反，请在下一站{place}下车。'],
    'alight': ['반대 방향입니다. 다음 역인 {placeKo}역에서 내리세요.', 'Wrong direction. Get off at the next station, {place}.', '反対方向です。次の{place}駅で降りてください。', '方向相反。请在下一站{place}下车。'],
    'ask': ['전광판에 다음 역이 뭐라고 적혀 있나요?', 'What does the display show as the next station?', '電光掲示板に次の駅は何と表示されていますか？', '显示屏上的下一站写的是什么？'],
    'clarify': ['전광판에 보이는 다음 역을 선택해 주세요.', 'Choose the next station shown on the display.', '掲示板に表示されている次の駅を選んでください。', '请选择显示屏上的下一站。'],
    'card': ['방향을 확정할 수 없습니다. 아래 한국어 문장을 주변 사람에게 보여 주세요.', 'We cannot confirm the direction. Show the Korean sentence below to someone nearby.', '方向を確認できません。下の韓国語の文を近くの人に見せてください。', '无法确认方向。请将下面的韩语句子出示给附近的人。'],
    'busOnboard': ['정류장 번호만으로는 버스 방향을 확인할 수 없습니다. 아래 문장을 기사님께 보여 주세요.', 'A stop number cannot confirm where this bus is going. Show the sentence below to the driver.', '停留所番号だけではバスの行き先を確認できません。下の文を運転手に見せてください。', '仅凭站牌编号无法确认公交方向。请将下面的句子出示给司机。'],
    'qrStopOnly': ['승차 정류장 번호가 일치해요. 차량 방면은 아직 확인되지 않았어요.', 'The boarding stop matches. The bus direction still needs checking.', '乗車停留所は一致しています。バスの行き先はまだ確認できません。', '上车站点一致，车辆方向仍待确认。'],
    'stopMatch': ['맞는 정류장입니다. 여기서 {line}번 버스를 타세요.', 'Right stop. Take bus {line} here.', '正しい停留所です。ここで{line}番バスに乗ってください。', '站点正确。请在这里乘坐{line}路公交。'],
    'walkToStop': ['예정된 정류장이 아닙니다. {stopKo}({ars}) 정류장으로 이동한 뒤 다시 확인하세요.', 'This is not the planned stop. Go to {stop}, stop number {ars}, then check again.', '予定の停留所ではありません。{stop}（停留所番号{ars}）へ移動してもう一度確認してください。', '这不是计划的站点。请前往{stop}（站牌编号{ars}）后再次确认。'],
    'needCurrent': ['선택한 구간에 {seen}역이 있어요. 두 역의 순서를 확인할 수 있게 지금 역이나 방금 출발한 역을 입력해 주세요.', '{seen} is on this leg. Enter the station you are at or just left to check the direction.', '{seen}は予定区間内です。今いる駅か直前に出た駅を入力してください。', '{seen}在本段路线上。请输入当前站或刚离开的站，以核对方向。'],
    'laterStop': ['{seen}역은 경로 중간에 있어요. {board}에서 탈 때 바로 다음 역은 {next}이에요. 열차 안이라면 ‘이미 탑승했어요’를 선택해 주세요.', '{seen} is farther along the route. The first stop from {board} is {next}. If already on the train, select On board.', '{seen}は途中の駅です。{board}から乗った直後の駅は{next}です。乗車済みなら「乗車中」を選んでください。', '{seen}是途中站。从{board}上车后第一站是{next}。已上车请切换为乘车中。'],
    'offLeg': ['선택한 {board} → {end} 구간에는 {seen}역이 없어요. 열차 안의 노선명과 환승역을 확인해 주세요.', '{seen} is outside the selected {board} → {end} leg. Check the line and transfer station on your train.', '{seen}は選んだ{board} → {end}の区間外です。車内表示で路線と乗換駅を確認してください。', '{seen}不在所选的{board} → {end}区间内。请核对车内显示的线路和换乘站。'],
    'otherNext': ['{board}에서 탈 열차의 첫 역은 {next}이에요. 입력한 {seen}과 달라요. 열차 안이라면 ‘이미 탑승했어요’를 선택해 주세요.', 'The first stop from {board} should be {next}. You entered {seen}. If already riding, select On board.', '{board}から乗った直後は{next}です。入力した{seen}とは異なります。乗車済みなら「乗車中」を選んでください。', '从{board}上车后第一站应为{next}，与输入的{seen}不同。已上车请切换为乘车中。'],
    'pairGap': ['입력한 두 역은 이 구간에서 연달아 정차하는 역이 아니에요. 현재 역과 바로 다음 역을 다시 확인해 주세요.', 'Those stops are not consecutive on this leg. Check the current and next station on the display.', 'この区間では入力した2駅は連続していません。現在の駅とすぐ次の駅を確認してください。', '这两站在本段路线中不相邻。请核对当前站和紧接着的下一站。'],
    'unlabelled': ['사진에 보이는 역 이름은 ‘{seen}’이에요. 전광판에 이 역이 ‘다음 역’으로 표시돼 있나요?', 'I read {seen}. Does the display label it as the next station?', '写真から{seen}を読み取りました。次の駅として表示されていますか？', '照片中读到了{seen}。它在屏幕上标为下一站吗？'],
    'confirmedPair': ['{current} → {next} 순서가 경로와 맞아요. {end}까지 그대로 타고 가세요.', '{current} → {next} matches your route. Stay on until {end}.', '{current} → {next}は予定どおりです。{end}まで乗ってください。', '{current} → {next}与路线一致。请乘坐至{end}。'],
    'legEnd': ['{current} → {next} 순서가 맞아요. 다음 역 {next}에서 내릴 준비를 하세요.', '{current} → {next} matches. Get ready to leave the train at {next}.', '{current} → {next}は予定どおりです。次の{next}で降りる準備をしてください。', '{current} → {next}与路线一致。请准备在下一站{next}下车。'],
    'routeAtSign': ['사진에 표시된 역은 {current}입니다. {end}까지 가는 경로에서 이 역 다음은 {next}입니다. 전광판의 다음 역을 확인해 주세요.', 'The sign shows {current}. On your route to {end}, the stop after it is {next}. Check the train display for the next stop.', '写真の駅名は{current}です。{end}までの経路では、その次の駅は{next}です。車内表示で次の駅を確認してください。', '照片中的站名是{current}。在前往{end}的路线中，下一站是{next}。请查看车内屏幕确认下一站。'],
    'currentOnly': ['사진에 표시된 역은 {current}입니다. 다음 역이나 방면 표시가 있어야 방향을 확인할 수 있어요.', 'The sign identifies the current station as {current}. Look for a next station or a direction arrow.', '現在の駅は{current}と読めます。次の駅か方面表示を確認してください。', '照片标出了当前站{current}。请查看下一站或方向箭头。'],
    'severalNames': ['역 이름이 여러 개 보여요. 어느 쪽을 가리키는지 확인하려면 아래 질문을 보여 주세요.', 'Several station names are visible. Show the question below to check which way to go.', '複数の駅名が見えます。下の質問を見せて方面を確認してください。', '照片中有多个站名。请出示下方的问题确认方向。'],
    'photoConflict': ['사진 속 단서가 현재 구간과 맞지 않거나 서로 달라요. 아래 질문으로 방면을 확인해 보세요.', 'The clues disagree with each other or with this leg. Show the question below to check the direction.', '写真の表示が経路と異なるか、互いに一致しません。下の質問で方面を確認してください。', '照片中的线索与当前路段不符或互相矛盾。请出示下方的问题确认方向。'],
    'prompt': ['주변 사람에게 이 화면을 보여 주세요.', 'Show this screen to someone nearby.', 'この画面を近くの人に見せてください。', '请将此画面出示给附近的人。'],
}


def decide(result: dict, aboard: bool, asked: int, kind: str) -> str:
    status = result['status']
    if result.get('photoContext'):
        return 'showDirection'
    if result.get('reason')=='boardTarget':
        return 'showDirection'
    if status in ('match', 'stopMatch'):
        return 'continue'
    if status == 'reverse':
        return 'alight' if aboard else 'findPlatform'
    if status == 'stopMismatch':
        return 'walkToStop'
    if result.get('reason') in ('needCurrent', 'unlabelled'):
        return 'ask'
    if result.get('reason') == 'unreadable':
        return 'ask' if asked == 0 else ('clarify' if kind == 'subway' else 'card')
    return 'card'


def photo_question(step: dict, aboard: bool, result: dict) -> str:
    """One question a bystander can answer from the sign and the verified leg."""
    status = result['status']
    end = step.get('toKo') or step.get('to')
    line = ' / '.join(step.get('linesKo') or step.get('lines') or [])
    if step['type'] == 'bus':
        stop = step.get('fromKo') or step.get('from')
        service = f"{line}번 버스" if line else "버스"
        if status == 'stopMismatch':
            return f"{service}를 타려고 해요. {stop} 정류장({step['stopCode']})은 어디에 있나요?"
        if status == 'reverse' and aboard:
            location = result['location']
            next_stop = location.get('nameKo') or location['name']
            return f"기사님, 다음 정류장({next_stop})에서 내리면 {end} 방면 버스를 어디서 탈 수 있나요?"
        if aboard:
            return f"기사님, 이 버스를 타고 {end} 정류장에서 내리면 되나요?"
        direction = result.get('busDirection') or {}
        if status == 'stopMatch' and direction.get('nextKo'):
            return f"여기서 다음 정류장이 {direction['nextKo']}인 {service}를 타면 되나요?"
        return f"{end}에 가려고 해요. 이 정류장에서 {service}를 타면 되나요?"

    expected = result.get('expected') or {}
    target = expected.get('nameKo') or step.get('nextKo') or end
    if status == 'reverse':
        opposite = result['location'].get('nameKo') or result['location']['name']
        if aboard:
            return f"전광판에 다음 역으로 {opposite} 표시가 떠요. 거기서 내려 {end} 쪽으로 가려면 어디에서 다시 타야 하나요?"
        return f"이쪽 표지는 {opposite} 방면이에요. {target} 방면 승강장은 어디인가요?"
    if status == 'match':
        if aboard:
            if result.get('atLegEnd'):
                return f"{target}에서 내리려고 해요. 이번에 내리면 되나요?"
            return f"{end}에서 내리려고 해요. 이 열차를 계속 타면 되나요?"
        return f"{target} 방면으로 가려고 해요. 여기서 {line} 열차를 타면 되나요?"
    if result.get('reason') in ('boardTarget','routeAtSign'):
        if aboard or result.get('viewedAboard'):
            return f"{end}에서 내리려고 해요. 이 열차의 다음 역이 {target}인가요?"
        return f"{end}에 가려고 해요. {target} 방면 열차는 어디에서 타나요?"
    if result.get('stationCandidate'):
        return f"표지에 ‘{result['stationCandidate']}’라고 적혀 있어요. 이게 지금 역 이름인가요, 다음 역 이름인가요?"
    if result.get('reason') == 'currentOnly':
        return f"{end}에 가려고 해요. 이 열차를 타면 되나요?" if aboard else f"{end}에 가려면 어느 쪽 승강장으로 가야 하나요?"
    if aboard:
        return f"{end}에서 내리려고 해요. 이 열차의 다음 역이 어디인가요?"
    if result.get('readStations'):
        return f"표지에 역 이름이 여러 개 있어요. {target} 방면은 어느 쪽인가요?"
    return f"{target} 방면 {line} 열차를 타려면 어느 쪽으로 가야 하나요?"


def korean_card(step: dict, aboard: bool, result: dict | None) -> str:
    """Korean question card for the current step and boarding state."""
    if result and result.get('source') == 'photo':
        return photo_question(step, aboard, result)
    line = ' / '.join(step.get('linesKo') or []) or ' / '.join(step.get('lines') or [])
    if result and result.get('status') == 'reverse' and aboard:
        place = result['location'].get('nameKo') or result['location'].get('name')
        if step['type'] == 'bus':
            return f"다음 정류장 {place}에서 내려 다시 타려고 합니다. 여기서 내리면 되나요?"
        return f"다음 역 {place}에서 내려서 {step['toKo']} 방향 열차로 다시 타려고 합니다. 맞나요?"
    if step['type'] == 'bus':
        return f"이 버스가 {step['toKo']}에 가나요?" if aboard else f"여기서 {step['toKo']} 방면 {line}번 버스를 타나요?"
    if step['type'] == 'walk':
        return f"{step.get('toKo') or ''}에 가려면 어느 쪽으로 가야 하나요?"
    return (f"이 열차가 {step['toKo']}역 방향으로 가나요? 다음 역은 어디인가요?" if aboard
            else f"{step.get('nextKo') or step['toKo']} 방면 {line} 열차는 어디에서 타나요?")


def guidance(result: dict, step: dict, lang: str) -> dict:
    """Localized guidance line plus its Korean version."""
    key = {
        'continue': 'stopMatch' if result['status'] == 'stopMatch' else ('stayOn' if result.get('onboard') else 'boardHere'),
        'showDirection': 'boardTarget', 'findPlatform': 'findPlatform', 'alight': 'alight', 'ask': 'ask', 'clarify': 'clarify', 'walkToStop': 'walkToStop',
        'card': 'busOnboard' if result.get('reason') == 'busOnboard' else 'card',
    }[result['next']]
    if result.get('reason') in ('needCurrent', 'laterStop', 'offLeg', 'otherNext', 'pairGap', 'unlabelled'):
        key = result['reason']
    if result.get('source') == 'photo':
        key = {'currentOnly': 'currentOnly', 'routeAtSign':'routeAtSign', 'severalNames': 'severalNames', 'conflict': 'photoConflict'}.get(result.get('reason'), key)
        if result.get('reason') in ('unreadable','noData','branch'):
            if step['type']=='subway':
                key='photoNoDirection' if (result.get('expected') or {}).get('nameKo') else 'photoNoNext'
            elif step.get('lines') and step.get('fromKo') and step.get('toKo'):
                key='photoBusCheck'
    if result.get('confirmedPair'):
        key = 'legEnd' if result.get('atLegEnd') else 'confirmedPair'
    if result.get('source') == 'photo' and result.get('onboard') and step['type'] == 'subway':
        if result['status'] == 'match':
            last = result.get('atLegEnd') or (result.get('expected') or {}).get('nameKo') == step.get('toKo')
            key = 'exitPhoto' if last else 'ridePhoto'
        elif result['status'] == 'reverse':
            key = 'reversePhoto'
    if result.get('board'):
        key={'match':'arrowYes','reverse':'arrowNo','unknown':'boardTarget'}[result['status']]
        if result['status']=='reverse' and result.get('viewedAboard'):
            key='boardReverseAboard'
    if result.get('pointToSide'):
        key='boardLeft' if result['pointToSide']=='left' else 'boardRight'
    if result.get('photoContext'):
        key=result['photoContext']
    if key == 'alight' and step['type'] == 'bus':
        key = 'alightBus'
    if result['status'] == 'stopMatch' and not result.get('busDirection'):
        key = 'qrStopOnly'
    target = result.get('stopTarget') or {'name': step.get('from'), 'nameKo': step.get('fromKo'), 'ars': step.get('stopCode')}
    expected = result.get('expected') or {}
    location = result.get('location') or {}

    exit_name = location.get('nameKo') or location.get('name') or ''

    def values(language):
        return {
            'circle': ({'inner':['내선순환','Inner Circle','内回り','内环'],'outer':['외선순환','Outer Circle','外回り','外环']}.get(result.get('circle'),['']*4))[_at(language)],
            'required': ({'inner':['내선순환','Inner Circle','内回り','内环'],'outer':['외선순환','Outer Circle','外回り','外环']}.get(result.get('requiredCircle'),['']*4))[_at(language)],
            'gps':result.get('gpsStation'),
            'here': both((result.get('board') or {}).get('current',{}).get('name'), (result.get('board') or {}).get('current',{}).get('nameKo'), language),
            'exitStation': exit_name if exit_name.endswith('역') else exit_name + '역',
            'next': both(expected.get('name'), expected.get('nameKo'), language), 'nextKo': expected.get('nameKo') or expected.get('name'),
            'place': both(location.get('name'), location.get('nameKo'), language), 'placeKo': location.get('nameKo') or location.get('name'),
            'stop': both(target.get('name'), target.get('nameKo'), language), 'stopKo': target.get('nameKo') or target.get('name'),
            'seen': result.get('observedNext') or result.get('stationCandidate'),
            'current': (result.get('evidence') or {}).get('current'),
            'board': both(step.get('from'), step.get('fromKo'), language),
            'end': both(step.get('to'), step.get('toKo'), language),
            'ars': target.get('ars'), 'line': ' / '.join(step.get('lines') or []),
        }
    return {'text': _fill(LINES[key][_at(lang)], values(lang)), 'ko': _fill(LINES[key][0], values('ko'))}


def card_prompt(lang: str) -> str:
    return LINES['prompt'][_at(lang)]
