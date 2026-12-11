// Pass the selected transit subPath, with stations in travel order, from the route screen.
export function legFromODsay(part) {
  const mode = ({ 1: "subway", 2: "bus" })[part?.trafficType];
  if (!mode) throw new TypeError("지하철 또는 버스 구간을 선택해 주세요.");
  const lane = part.lane?.[0] || {};
  const rows = part.passStopList?.stations || [];
  const name = row => row?.stationNameKor || row?.stationName || "";
  const board = part.startNameKor || part.startName;
  const alight = part.endNameKor || part.endName;
  const line = mode === "subway" ? (lane.nameKor || lane.name) : lane.busNo;
  if (!board || !alight || !line) throw new TypeError("승차 지점, 하차 지점, 노선명이 필요해요.");
  const rawCode = String(part.startArsID || rows[0]?.arsID || "").replace("-", "");
  return {mode, line: String(line), board, alight,
          stops: rows.every(row => name(row)) ? rows.map(name) : [],
          stopCode: mode === "bus" && /^\d{5}$/.test(rawCode) ? rawCode : ""};
}

async function post(path, body, options, headers = {}) {
  const result = await fetch((options.baseUrl || "").replace(/\/$/, "") + "/api/photo-card/" + path,
    {method: "POST", body, headers, signal: options.signal});
  const data = await result.json();
  if (!result.ok) throw new Error(typeof data.detail === "string" ? data.detail : "요청 내용을 확인해 주세요.");
  return data;
}

export function checkPhoto(file, context, options = {}) {
  const form = new FormData();
  form.set("photo", file);
  form.set("context", JSON.stringify(context));
  return post("check", form, options);
}

export function getKoreanCard(context, options = {}) {
  return post("card", JSON.stringify(context), options, {"Content-Type": "application/json"});
}
