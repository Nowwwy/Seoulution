import {createSeoulution, checkView, journeyView, photoFailureView, transferTasks} from './seoulution.mjs';

const sdk = createSeoulution(), byId = id => document.getElementById(id);
let trip, capability, places, signs, busy = false;
let leg, transferIndex = 0;
function currentView() {
  let view = journeyView(trip, {transferIndex});
  if (leg !== view.leg) {
    leg = view.leg;
    transferIndex = 0;
    view = journeyView(trip);
  }
  return view;
}
function clearVerdict() {
  byId('verdict').hidden = byId('recovery').hidden = byId('automatic').hidden = true;
  byId('preview').textContent = byId('message').textContent = byId('automatic').textContent = '';
}
function render() {
  clearVerdict();
  byId('options').hidden = !trip?.options;
  byId('guide').hidden = !trip || Boolean(trip.options);
  if (!trip) return;
  if (trip.options) {
    byId('routes').replaceChildren(...trip.options.map((route, index) => {
      const button = document.createElement('button');
      button.textContent = route.minutes + '분 · ' + route.steps.map(s => s.lines?.join('/') || '도보').join(' → ');
      button.onclick = () => run(async () => {trip = await sdk.selectRoute(trip, index); render();});
      return button;
    }));
    return;
  }
  const view = currentView(), result = checkView(trip.result);
  byId('endpoints').textContent = trip.origin.name + ' → ' + trip.destination.name;
  byId('step').textContent = view.title + ' · ' + view.detail;
  byId('advance').hidden = !view.step || trip.result?.next === 'alight';
  byId('advance').textContent = view.transfer?.button || (view.step?.type !== 'walk' && !trip.aboard ? '탑승했어요' : '다음 단계');
  byId('reader').hidden = !view.canCheck;
  byId('stage').hidden = !view.step || view.step.type === 'walk' || Boolean(view.transfer);
  byId('stage').textContent = trip.aboard ? '탑승 전으로 변경' : '탑승했어요';
  byId('manual').open = false;
  byId('manual').hidden = !view.helpCard;
  byId('phrase').textContent = view.helpCard?.ko || '';
  if (!result) return;
  byId('verdict').hidden = false;
  byId('verdict').dataset.kind = result.kind;
  byId('message').textContent = result.message;
  byId('automatic').hidden = !result.autoCard;
  byId('automatic').textContent = result.autoCard?.ko || '';
  if (result.recovery) {
    byId('preview').textContent = result.recovery.origin.name + ' → ' + result.recovery.destination +
      (result.recovery.route ? ' · ' + result.recovery.route.minutes + '분' : ' · 경로 재조회 필요');
  }
  byId('recovery').hidden = !(result.next === 'alight' || result.recovery?.origin);
  byId('recovery').textContent = result.next === 'alight' ? '여기서 내렸어요' : '이 위치에서 다시 안내';
}
async function run(task) {
  if (busy) return;
  busy = true;
  const main = document.querySelector('main');
  main.setAttribute('aria-busy', 'true');
  const controls = Array.from(main.querySelectorAll('button, input, select')).filter(el => !el.disabled);
  controls.forEach(el => {el.disabled = true;});
  byId('notice').textContent = '처리 중…';
  try { await task(); byId('notice').textContent = ''; }
  catch (e) {
    let msg = e.message;
    if (e.status === 409 && trip) {
      try {trip = await sdk.resume(trip.id); render(); msg = '최신 여정을 불러왔어요. 현재 단계를 확인해 주세요.';}
      catch (err) {msg = err.message;}
    }
    byId('notice').textContent = '확인 필요 · ' + msg;
  } finally { controls.forEach(el => {el.disabled = false;}); main.removeAttribute('aria-busy'); busy = false; }
}
byId('search').onsubmit = e => {e.preventDefault(); run(async () => {
  byId('start').hidden = true;
  trip = null; render();
  places = await Promise.all([sdk.searchPlaces(byId('origin').value), sdk.searchPlaces(byId('destination').value)]);
  for (const [index, id] of ['from','to'].entries()) {
    byId(id).replaceChildren(...places[index].map((p,i) => new Option(p.name + ' · ' + (p.address || ''), String(i))));
  }
  if (places.some(list => !list.length)) throw new Error('검색 결과가 없어요.');
  byId('start').hidden = false;
});};
byId('start').onsubmit = e => {e.preventDefault(); run(async () => {
  trip = await sdk.startJourney(places[0][byId('from').value], places[1][byId('to').value], byId('lang').value);
  render();
});};
byId('advance').onclick = () => run(async () => {
  const view = currentView();
  if (view.transfer && !(view.step.type === 'walk' && transferIndex === transferTasks.length - 1)) transferIndex++;
  else if (view.step.type !== 'walk' && !trip.aboard) trip = await sdk.setAboard(trip, true);
  else trip = await sdk.advance(trip);
  render();
});
byId('stage').onclick = () => run(async () => {trip = await sdk.setAboard(trip, !trip.aboard); render();});
async function readPhoto(read) {
  clearVerdict();
  byId('manual').open = false;
  try {
    if (!capability?.photo) throw new Error('photo');
    trip = await read();
    render();
  } catch (err) {
    const fallback = photoFailureView(trip, err);
    if (!fallback) throw err;
    byId('verdict').hidden = false;
    byId('automatic').hidden = !fallback.autoCard;
    byId('verdict').dataset.kind = fallback.kind;
    byId('message').textContent = fallback.message;
    byId('automatic').textContent = fallback.autoCard?.ko || '';
  }
}
for (const id of ['photo','album']) byId(id).onchange = event => {
  const file = event.target.files[0]; event.target.value = '';
  if (file) run(() => readPhoto(() => sdk.checkPhoto(trip,file)));
};
byId('prepared').onclick = () => run(() => readPhoto(async () => {
  const step = trip.route.steps[trip.index], kind = step.type === 'walk' ? 'subway' : step.type;
  const sign = signs.find(s => s.type === kind);
  if (!sign) throw new Error('photo');
  return sdk.checkSign(trip, sign.id);
}));
byId('recovery').onclick = () => run(async () => {
  trip = trip.result.next === 'alight' ? await sdk.confirmAlighted(trip) : await sdk.reroute(trip, trip.result.recovery.origin);
  render();
});
async function setFixture() {
  if (!capability?.mock) return;
  await fetch('/api/mock/photo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({outcome:byId('sample').value})}).then(r=>{
    if (!r.ok) throw new Error('모의 판독 설정을 저장할 수 없어요.');
  });
}
byId('sample').onchange = () => run(setFixture);
run(async () => {
  capability = await sdk.status(); signs = await sdk.signs();
  byId('sampleLabel').hidden = !capability.mock;
  byId('mode').textContent = capability.mock ? '모의 모드 · 사진 결과는 선택한 시험값입니다.'
    : capability.photo ? '실제 데이터 모드 · 사진 판독 사용 가능' : '실제 데이터 모드 · 사진 판독기 미설정';
  await setFixture();
});
