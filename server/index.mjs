import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { languages, validPoint, validateRoute, validateObservation } from '../src/shared/contracts.js';
import { service, routeProvider } from './providers/service.mjs';

const mode = process.argv.includes('--demo') && !process.argv.includes('--service') ? 'demo' : 'service';
// Live mode never imports the fixture provider.
const demo = mode === 'demo' ? await import('./providers/demo.mjs') : null;
const root = fileURLToPath(new URL('../', import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data));
}
async function body(req) {
  let size = 0, chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > 7_000_000) throw new Error('BODY_TOO_LARGE'); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new Error('INVALID_INPUT'); }
}
function routeInput(b) {
  if (!b || !languages.includes(b.language) || typeof b.origin !== 'string' || !b.origin.trim() || b.origin.length > 120 || typeof b.destination !== 'string' || !b.destination.trim() || b.destination.length > 120 || (b.originCoordinates && !validPoint(b.originCoordinates)) || (b.destinationCoordinates && !validPoint(b.destinationCoordinates))) throw new Error('INVALID_INPUT');
  // 좌표 출처: 출발지는 Google 장소 또는 GPS(재탐색), 목적지는 Google 장소. 출처는 계약 확인 상태 점검에 쓴다.
  if ((b.originSource && !['google', 'gps'].includes(b.originSource)) || (b.destinationSource && b.destinationSource !== 'google')) throw new Error('INVALID_INPUT');
  if (mode === 'demo' && (b.origin !== '명동' || b.destination !== '성수')) throw new Error('DEMO_ROUTE_ONLY');
  return { origin: b.origin.trim(), destination: b.destination.trim(), language: b.language, ...(b.originCoordinates ? { originCoordinates: b.originCoordinates, originSource: b.originSource || 'gps' } : {}), ...(b.destinationCoordinates ? { destinationCoordinates: b.destinationCoordinates, destinationSource: b.destinationSource || 'google' } : {}) };
}
function recognizeInput(b) {
  if (!b || !languages.includes(b.language)) throw new Error('INVALID_INPUT');
  if (mode === 'demo') return { demoCase: b.demoCase, step: b.step };
  if (b.demoCase || typeof b.image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(b.image) || b.image.length < 100) throw new Error('INVALID_IMAGE');
  return { image: b.image, language: b.language };
}
export const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self)');
  // Google Maps JavaScript API(지도·장소 자동완성)에 필요한 출처만 추가한다.
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://maps.googleapis.com https://*.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com https://*.googleusercontent.com; connect-src 'self' https://*.googleapis.com https://*.google.com https://*.gstatic.com; worker-src blob:; frame-src https://*.google.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      // Google 지도 브라우저 키는 SDK 특성상 브라우저에 전달된다(HTTP 리퍼러·API 제한 필수). 다른 키는 서버에만 둔다.
      if (req.method === 'GET' && url.pathname === '/api/config') return send(res, 200, { mode, maps: process.env.GOOGLE_MAPS_API_KEY ? { key: process.env.GOOGLE_MAPS_API_KEY, mapId: process.env.GOOGLE_MAP_ID || 'DEMO_MAP_ID' } : null, routeProvider: routeProvider() ? 'ODsay' : null });
      if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' });
      const origin = req.headers.origin;
      if (origin) {
        const sameHost = new URL(origin).host === req.headers.host;
        if (!sameHost && !(process.env.ALLOWED_ORIGINS || '').split(',').includes(origin)) return send(res, 403, { error: 'FORBIDDEN' });
      }
      if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'INVALID_INPUT' });
      const b = await body(req);
      if (url.pathname === '/api/routes') {
        const input = routeInput(b);
        return send(res, 200, validateRoute(demo ? demo.demoRoute(input) : await service.route(input)));
      }
      if (url.pathname === '/api/recognize') {
        const input = recognizeInput(b);
        return send(res, 200, validateObservation(demo ? demo.demoObservation(input) : await service.recognize(input)));
      }
      return send(res, 404, { error: 'NOT_FOUND' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' });
    // Only application assets are public. Never serve repository files, env files or server fixtures.
    if (url.pathname !== '/' && url.pathname !== '/index.html' && !url.pathname.startsWith('/src/')) return send(res, 404, { error: 'NOT_FOUND' });
    const path = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!path.startsWith(root + (root.endsWith(sep) ? '' : sep)) || !mime[extname(path)]) return send(res, 404, { error: 'NOT_FOUND' });
    const content = await readFile(path);
    res.writeHead(200, { 'Content-Type': mime[extname(path)], 'Cache-Control': 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : content);
  } catch (e) {
    const code = e.code === 'ENOENT' ? 'NOT_FOUND' : e.message;
    const allowed = ['INVALID_INPUT','INVALID_IMAGE','INVALID_ROUTE','INVALID_OBSERVATION','BODY_TOO_LARGE','DEMO_ROUTE_ONLY','SERVICE_NOT_CONFIGURED','UPSTREAM_UNAVAILABLE','INVALID_UPSTREAM_DATA','NOT_FOUND','PLACE_NOT_SELECTED','NO_ROUTE','QUOTA_EXCEEDED','PROVIDER_AUTH_FAILED','COMPLIANCE_PENDING'];
    const error = allowed.includes(code) ? code : 'SERVICE_UNAVAILABLE';
    const status = { NOT_FOUND: 404, BODY_TOO_LARGE: 413, PLACE_NOT_SELECTED: 400, NO_ROUTE: 422, QUOTA_EXCEEDED: 429, PROVIDER_AUTH_FAILED: 502, COMPLIANCE_PENDING: 403 }[error] ?? (error.startsWith('INVALID') || error === 'DEMO_ROUTE_ONLY' ? 400 : 503);
    if (error === 'QUOTA_EXCEEDED' && Number.isFinite(e.retryAfter)) res.setHeader('Retry-After', String(Math.ceil(e.retryAfter)));
    send(res, status, { error });
  }
});
server.listen(Number(process.env.PORT || 4173), process.env.HOST || '127.0.0.1', () => console.log(`Seoulution (${mode}) http://${process.env.HOST || '127.0.0.1'}:${server.address().port}`));
