import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
async function launch(t, mode) {
  const child = spawn(process.execPath, ['server/index.mjs', mode], { env: { ...process.env, PORT: '0', HOST: '127.0.0.1', ROUTE_API_URL: '', VISION_API_URL: '', KAKAO_REST_API_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(async () => { if (child.exitCode === null) { child.kill(); await once(child,'exit'); } });
  const url = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Startup timeout')), 5000);
    child.stdout.on('data', chunk => { output += chunk; const match = output.match(/http:\/\/127\.0\.0\.1:\d+/); if (match) { clearTimeout(timeout); resolve(match[0]); } });
    child.once('exit', () => { clearTimeout(timeout); reject(new Error('Server exited')); });
    child.once('error', reject);
  });
  return { get: path => fetch(url + path), post: (path, data, headers = {}) => fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) }) };
}
const input = { origin: '명동', destination: '성수', language: 'ko' };
test('demo HTTP API supports the complete route and three recognition cases', async t => {
  const api = await launch(t, '--demo');
  assert.equal((await (await api.get('/api/config')).json()).mode, 'demo');
  assert.equal((await api.get('/')).status, 200);
  assert.equal((await api.get('/src/app.js')).status, 200);
  const photo = await api.get('/images/gyeongbokgung.jpg');
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  for (const path of ['/.env', '/server/providers/demo.mjs', '/.git/config', '/package.json']) assert.equal((await api.get(path)).status, 404);
  const places = await (await api.post('/api/places', { query: '성수', language: 'en' })).json();
  assert.equal(places.places[0].name.en, 'Seongsu');
  assert.equal((await api.post('/api/places', { query: '', language: 'ko' })).status, 400);
  const route = await (await api.post('/api/routes', input)).json();
  assert.equal(route.steps.length, 4);
  assert.equal(route.source, 'demo');
  const bus = await (await api.post('/api/routes', { ...input, destination: 'DDP' })).json();
  assert.equal(bus.steps[0].transport, 'bus');
  assert.equal(bus.steps[0].stopVerification.verified, false);
  const englishRoute = await (await api.post('/api/routes', { origin: 'Myeongdong', destination: 'Seongsu', language: 'en' })).json();
  assert.equal(englishRoute.steps.length, 4);
  for (const demoCase of ['correct','wrong','uncertain']) assert.equal((await api.post('/api/recognize', { demoCase, language: 'ko' })).status, 200);
  assert.equal((await api.post('/api/routes', { ...input, destination: 'unknown' })).status, 400);
  assert.equal((await api.post('/api/routes', input, { Origin: 'https://unrelated.example' })).status, 403);
});
test('service HTTP API fails closed without keys/endpoints and cannot return demo fixtures', async t => {
  const api = await launch(t, '--service');
  assert.equal((await (await api.get('/api/config')).json()).mode, 'service');
  const missingPlaces = await api.post('/api/places', { query: '성수', language: 'ko' });
  assert.equal(missingPlaces.status, 503);
  assert.deepEqual(await missingPlaces.json(), { error: 'SERVICE_NOT_CONFIGURED' });
  const response = await api.post('/api/routes', input);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'SERVICE_NOT_CONFIGURED' });
  assert.equal((await api.post('/api/recognize', { demoCase: 'correct', language: 'en' })).status, 400);
  const image = 'data:image/png;base64,' + 'A'.repeat(128);
  const recognition = await api.post('/api/recognize', { image, language: 'en' });
  assert.equal(recognition.status, 503);
  assert.equal((await recognition.json()).error, 'SERVICE_NOT_CONFIGURED');
  assert.equal((await api.post('/api/routes', { ...input, originCoordinates: [999,0] })).status, 400);
  assert.equal((await api.post('/api/routes', { ...input, destinationCoordinates: [999,0] })).status, 400);
});
