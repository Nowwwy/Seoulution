/** 길찾기·지도·GPS 이탈 문구(경로 담당). mobile/i18n.js 사전에 합쳐서 t()로 사용한다. */
export const navigationMessages = {
  ko: {
    atOrigin: '출발 지점에 있어요.',
    walkGap: 'GPS 위치를 확인했어요. 이 구간은 도보 상세선이 없어 이탈 판정을 잠시 보류해요.',
    waitingFix: "GPS 위치를 기다리고 있어요.",
    gpsLowAccuracy: "위치 오차가 커요. 경로와 충분히 멀리 떨어져 있을 때만 이탈을 알려드려요.",
    phaseUncertain: '70m 이탈 기준 근처예요. 다음 위치 측정을 기다리고 있어요.',
    gpsConsentTitle: '길안내에 현재 위치를 사용할까요?', gpsConsentBody: 'GPS로 지도에 내 위치를 표시하고 경로를 벗어나면 알려드려요.', gpsAllow: 'GPS 허용', gpsSkip: '수동으로 안내받기',
    errorPlaceNotSelected: '출발지와 목적지를 검색한 뒤 목록에서 장소를 선택해주세요.',
    errorNoRoute: '대중교통 경로를 찾지 못했어요. 두 장소가 너무 가깝거나 대중교통이 없는 구간일 수 있어요.',
    errorQuota: '경로 공급자의 호출 한도에 도달했어요. 잠시 후 다시 시도해주세요.',
    errorProviderAuth: '경로 공급자 인증에 실패했어요. 서버의 ODsay 키·IP 설정을 확인해주세요.',
    errorCompliance: 'Google 장소 좌표를 ODsay 경로 검색에 쓰는 기능이 계약 확인 전이라 꺼져 있어요.',
    errorPlaces: 'Google 장소 검색에 실패했어요. 잠시 후 다시 시도해주세요.',
    placeSearching: '장소를 찾고 있어요…', placeNoResults: '검색 결과가 없어요. 다른 이름으로 검색해보세요.', placeSelected: '선택됨', stationTag: '지하철역',
    placeHint: '두 글자 이상 입력한 뒤 목록에서 장소를 선택하세요.', placeAttribution: 'Google Maps',
    routeSummary: '약 {minutes}분 · {transfers} · {fare}', fastest: '가장 빠름', noTransfer: '환승 없음', transfers: '환승 {count}회', fare: '{fare}원', routeSource: '경로 정보: ODsay', selectionRule: '총 소요시간이 짧은 경로(같으면 환승이 적은 경로)를 안내합니다.',
    suspect: '경로 이탈 의심', confirmed: '경로 이탈 확인', onRoute: '경로 위', positionUncertain: '위치 불확실 (이탈 판정 보류)', distance: '경로까지 약 {meters}m',
    noGeometry: '이 구간은 경로 형상이 없어 자동 이탈 감지를 하지 않아요. 주변 표지로 확인해주세요.',
    deviationTitle: '경로를 벗어났습니다', deviationBody: '현재 위치가 경로에서 약 {meters}m 떨어져 있어요.', deviationSafety: '안전한 곳에 멈춘 뒤 주변을 확인하세요.', deviationUncertainty: 'GPS에는 오차가 있을 수 있어요.',
    deviationReroute: '경로 재설정', deviationClose: '닫기', gpsMeasured: 'GPS 실측', gpsSimulated: '시연 위치',
    mapKeyMissing: 'Google 지도 키가 설정되지 않아 지도를 표시할 수 없어요. 아래 경로 안내를 이용하세요.', mapLoadFailed: 'Google 지도를 불러오지 못했어요. 아래 경로 안내를 이용하세요.', mapCurrent: '현재 위치', mapStart: '출발', mapEnd: '도착', mapNoLine: '경로선은 공급자 형상이 확인된 구간만 표시해요.'
  },
  en: {
    atOrigin: 'At the departure point.',
    walkGap: 'GPS location confirmed. The detailed walking path is unavailable here, so off-route checks are paused.',
    waitingFix: "Waiting for a GPS fix.",
    gpsLowAccuracy: "Location accuracy is low. Alerts require a clear separation from the route.",
    phaseUncertain: 'Near the 70 m boundary. Waiting for another location reading.',
    gpsConsentTitle: 'Use your location for directions?', gpsConsentBody: 'GPS shows your position on the map and alerts you if you leave the route.', gpsAllow: 'Allow GPS', gpsSkip: 'Continue manually',
    errorPlaceNotSelected: 'Search for your start and destination, then choose a place from the list.',
    errorNoRoute: 'No public transit route was found. The places may be too close, or there may be no transit service.',
    errorQuota: 'The route provider’s request limit was reached. Please try again shortly.',
    errorProviderAuth: 'Route provider authentication failed. Check the server’s ODsay key and IP settings.',
    errorCompliance: 'Using Google place coordinates for ODsay routes is off until the data contract is confirmed.',
    errorPlaces: 'Google place search failed. Please try again shortly.',
    placeSearching: 'Searching places…', placeNoResults: 'No results. Try a different name.', placeSelected: 'Selected', stationTag: 'Subway station',
    placeHint: 'Type at least two characters, then choose a place from the list.', placeAttribution: 'Google Maps',
    routeSummary: 'About {minutes} min · {transfers} · {fare}', fastest: 'Fastest', noTransfer: 'No transfers', oneTransfer: '1 transfer', transfers: '{count} transfers', fare: '₩{fare}', routeSource: 'Route data: ODsay', selectionRule: 'Showing the fastest route (fewest transfers if tied).',
    suspect: 'Possibly off route', confirmed: 'Off route confirmed', onRoute: 'On route', positionUncertain: 'Location uncertain (not judged)', distance: 'About {meters} m from the route',
    noGeometry: 'This step has no route shape, so automatic off-route detection is off. Check the signs around you.',
    deviationTitle: 'You have left the route', deviationBody: 'Your location is about {meters} m from the route.', deviationSafety: 'Stop somewhere safe and check your surroundings.', deviationUncertainty: 'GPS readings can be inaccurate.',
    deviationReroute: 'Reroute from current location', deviationClose: 'Close', gpsMeasured: 'GPS (measured)', gpsSimulated: 'Demo position',
    mapKeyMissing: 'No Google Maps key is configured, so the map cannot be shown. Use the route steps below.', mapLoadFailed: 'Could not load Google Maps. Use the route steps below.', mapCurrent: 'Current location', mapStart: 'Start', mapEnd: 'End', mapNoLine: 'Route lines are shown only for steps with a confirmed provider shape.'
  },
  ja: {
    atOrigin: '出発地点にいます。',
    walkGap: '現在地を確認しました。この区間は徒歩経路の詳細がないため、逸脱判定を保留します。',
    waitingFix: "GPS位置情報を待っています。",
    gpsLowAccuracy: "位置誤差が大きいため、経路から十分に離れたときだけ通知します。",
    phaseUncertain: '70mの判定境界付近です。次の測位を待っています。',
    gpsConsentTitle: '案内に現在地を使用しますか？', gpsConsentBody: 'GPSで地図に現在地を表示し、経路を外れたときにお知らせします。', gpsAllow: 'GPSを許可', gpsSkip: '手動で案内を続ける',
    errorPlaceNotSelected: '出発地と目的地を検索し、一覧から場所を選択してください。',
    errorNoRoute: '公共交通機関の経路が見つかりませんでした。距離が近すぎるか、公共交通機関のない区間の可能性があります。',
    errorQuota: '経路提供元の呼び出し上限に達しました。しばらくしてからお試しください。',
    errorProviderAuth: '経路提供元の認証に失敗しました。サーバーのODsayキー・IP設定を確認してください。',
    errorCompliance: 'Googleの場所座標をODsay経路検索に使う機能は、契約確認前のためオフです。',
    errorPlaces: 'Googleの場所検索に失敗しました。しばらくしてからお試しください。',
    placeSearching: '場所を検索中…', placeNoResults: '検索結果がありません。別の名前で検索してください。', placeSelected: '選択中', stationTag: '地下鉄駅',
    placeHint: '2文字以上入力し、一覧から場所を選択してください。', placeAttribution: 'Google Maps',
    routeSummary: '約{minutes}分 · {transfers} · {fare}', fastest: '最短時間', noTransfer: '乗り換えなし', transfers: '乗り換え{count}回', fare: '{fare}ウォン', routeSource: '経路情報：ODsay', selectionRule: '所要時間が最短の経路（同じ場合は乗り換えの少ない経路）を案内します。',
    suspect: '経路逸脱の疑い', confirmed: '経路逸脱を確認', onRoute: '経路上', positionUncertain: '位置が不確実（逸脱判定を保留）', distance: '経路まで約{meters}m',
    noGeometry: 'この区間は経路の形状がないため、自動逸脱検知を行いません。周囲の案内を確認してください。',
    deviationTitle: '経路から外れました', deviationBody: '現在地は経路から約{meters}m離れています。', deviationSafety: '安全な場所で立ち止まり、周囲を確認してください。', deviationUncertainty: 'GPSには誤差がある場合があります。',
    deviationReroute: '現在地から再検索', deviationClose: '閉じる', gpsMeasured: 'GPS実測', gpsSimulated: 'デモ位置',
    mapKeyMissing: 'Google Mapsのキーが設定されていないため地図を表示できません。下の経路案内をご利用ください。', mapLoadFailed: 'Google Mapsを読み込めませんでした。下の経路案内をご利用ください。', mapCurrent: '現在地', mapStart: '出発', mapEnd: '到着', mapNoLine: '経路線は提供元の形状が確認された区間のみ表示します。'
  },
  zh: {
    atOrigin: '位于出发地点。',
    walkGap: '已确认 GPS 位置。此处缺少详细步行路线，暂缓偏离判断。',
    waitingFix: "正在等待 GPS 定位。",
    gpsLowAccuracy: "定位误差较大，仅在明显远离路线时提醒。",
    phaseUncertain: '接近 70 米判断边界，正在等待下一次定位。',
    gpsConsentTitle: '允许导航使用当前位置吗？', gpsConsentBody: 'GPS 会在地图上显示您的位置，并在偏离路线时提醒您。', gpsAllow: '允许定位', gpsSkip: '使用手动导航',
    errorPlaceNotSelected: '请搜索出发地和目的地，并从列表中选择地点。',
    errorNoRoute: '未找到公共交通路线。两地可能太近，或该路段没有公共交通。',
    errorQuota: '已达到路线服务商的调用上限，请稍后再试。',
    errorProviderAuth: '路线服务商验证失败，请检查服务器的ODsay密钥和IP设置。',
    errorCompliance: '在确认数据合同前，使用Google地点坐标进行ODsay路线搜索的功能已关闭。',
    errorPlaces: 'Google地点搜索失败，请稍后再试。',
    placeSearching: '正在搜索地点…', placeNoResults: '没有搜索结果，请尝试其他名称。', placeSelected: '已选择', stationTag: '地铁站',
    placeHint: '输入至少两个字后，从列表中选择地点。', placeAttribution: 'Google Maps',
    routeSummary: '约{minutes}分钟 · {transfers} · {fare}', fastest: '用时最短', noTransfer: '无需换乘', transfers: '换乘{count}次', fare: '{fare}韩元', routeSource: '路线信息：ODsay', selectionRule: '显示用时最短的路线（用时相同时换乘少的优先）。',
    suspect: '疑似偏离路线', confirmed: '已确认偏离路线', onRoute: '在路线上', positionUncertain: '位置不确定（暂不判断偏离）', distance: '距离路线约{meters}米',
    noGeometry: '此路段没有路线形状，因此不进行自动偏离检测。请确认周围标志。',
    deviationTitle: '您已偏离路线', deviationBody: '当前位置距离路线约{meters}米。', deviationSafety: '请在安全的地方停下并确认周围环境。', deviationUncertainty: 'GPS可能存在误差。',
    deviationReroute: '从当前位置重新规划', deviationClose: '关闭', gpsMeasured: 'GPS实测', gpsSimulated: '演示位置',
    mapKeyMissing: '未设置Google Maps密钥，无法显示地图。请使用下方路线指引。', mapLoadFailed: '无法加载Google Maps。请使用下方路线指引。', mapCurrent: '当前位置', mapStart: '出发', mapEnd: '到达', mapNoLine: '仅显示已确认服务商路线形状的路段。'
  }
};

export const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');

export function transferCountLabel(language, count) {
  const copy = navigationMessages[language] || navigationMessages.ko;
  if (count === 0) return copy.noTransfer;
  if (count === 1 && copy.oneTransfer) return copy.oneTransfer;
  return fill(copy.transfers, {count});
}
