import { searchLocalPlaces } from './providers/transit-places.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { languages, validPoint, validateRoute, validateObservation } from '../src/shared/contracts.js';
import { stationPlaces, findNavigation } from './providers/navigation.mjs';
import { enrichWalkingPaths, facilityWalkingRoute } from './providers/walking.mjs';
import { checkPhoto } from './providers/photo-card.mjs';
import { service } from './providers/service.mjs';
import {searchIndexedFacilities} from './providers/indexed-facilities.mjs';
import { validateFacilityQuery } from '../src/shared/facilities.js';
import { searchServiceFacilities } from './providers/facilities.mjs';
import { demoPlaces, searchDemoPlaces, searchServicePlaces } from './providers/places.mjs';

const googleCoordinatesToOdsay = /^(true|1)$/i.test(process.env.ODSAY_GOOGLE_COORDINATES_CONFIRMED || '');
const mode = process.argv.includes('--demo') && !process.argv.includes('--service') ? 'demo' : 'service';
// Live mode never imports the fixture provider.
const demo = mode === 'demo' ? await import('./providers/demo.mjs') : null;
const demoFacilities = mode === 'demo' ? await import('./providers/demo-facilities.mjs') : null;
const root = fileURLToPath(new URL('../', import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data));
}
async function body(req) {
  let size = 0, chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > 18_000_000) throw new Error('BODY_TOO_LARGE'); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new Error('INVALID_INPUT'); }
}
function routeInput(b) {
  if (!b || !languages.includes(b.language) || typeof b.origin !== 'string' || !b.origin.trim() || b.origin.length > 120 || typeof b.destination !== 'string' || !b.destination.trim() || b.destination.length > 120 || (b.originCoordinates && !validPoint(b.originCoordinates)) || (b.destinationCoordinates && !validPoint(b.destinationCoordinates))) throw new Error('INVALID_INPUT');
  if (mode === 'demo') {
    const find = value => demoPlaces.find(p => [...Object.values(p.name), ...p.aliases].some(n => n.toLowerCase() === value.trim().toLowerCase()));
    const destination=find(b.destination)?.id;
    if ((!b.originCoordinates && find(b.origin)?.id !== 'myeongdong') || !['seongsu','ddp'].includes(destination)) throw new Error('DEMO_ROUTE_ONLY');
    b = { ...b, origin: b.originCoordinates ? b.origin.trim() : '명동', destination: destination==='ddp'?'동대문디자인플라자':'성수' };
  }
  const sources = ['google','kakao','gps','odsay','osm','seoul','manual'];
  if ([b.originSource,b.destinationSource].some(value=>value!=null && !sources.includes(value))) throw new Error('INVALID_INPUT');
  if (mode==='service' && !googleCoordinatesToOdsay && [b.originSource,b.destinationSource].includes('google')) throw new Error('COMPLIANCE_PENDING');
  if (b.previousRouteId!=null && (![b.previousRouteId,b.eventId].every(v=>typeof v==='string' && v.length>0 && v.length<=64) || b.originSource!=='gps')) throw new Error('INVALID_INPUT');
  return {originSource:b.originSource,destinationSource:b.destinationSource,...(b.previousRouteId?{previousRouteId:b.previousRouteId,eventId:b.eventId}:{}), origin: b.origin.trim(), destination: b.destination.trim(), language: b.language, ...(b.originCoordinates ? { originCoordinates: b.originCoordinates } : {}), ...(b.destinationCoordinates ? { destinationCoordinates: b.destinationCoordinates } : {}) };
}
function recognizeInput(b) {
  if (!b || !languages.includes(b.language)) throw new Error('INVALID_INPUT');
  if (mode === 'demo') return { demoCase: b.demoCase, step: b.step, stationId: b.stationId };
  if (b.demoCase || typeof b.image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(b.image) || b.image.length < 100) throw new Error('INVALID_IMAGE');
  return { image: b.image, language: b.language };
}
async function findPlaces(query, language, scope) {
  const local = scope === 'online' ? [] : searchLocalPlaces(query,language);
  if (scope === 'local') return local;
  const lookups = [];
  if (process.env.NAVIGATION_URL && query.trim().length >= 2) lookups.push(stationPlaces(query,language));
  if (process.env.KAKAO_REST_API_KEY) lookups.push(searchServicePlaces(query));
  if (!lookups.length) throw new Error('SERVICE_NOT_CONFIGURED');
  const responses = await Promise.allSettled(lookups);
  const online = responses.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  if (!local.length && responses.length && responses.every(result => result.status === 'rejected')) throw responses[0].reason;
  return [...online,...local].slice(0,40);
}
export const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self)');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://maps.googleapis.com https://*.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://tile.openstreetmap.org https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com https://*.googleusercontent.com; connect-src 'self' https://*.googleapis.com https://*.google.com https://*.gstatic.com; worker-src 'self' blob:; frame-src https://*.google.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'GET' && url.pathname === '/api/config') return send(res, 200, { mode, maps:mode==='service' && process.env.GOOGLE_MAPS_API_KEY?{key:process.env.GOOGLE_MAPS_API_KEY,mapId:process.env.GOOGLE_MAP_ID || 'DEMO_MAP_ID'}:null, googlePlaces: Boolean(process.env.GOOGLE_MAPS_API_KEY), googleCoordinatesToOdsay, onlinePlaces: Boolean(process.env.NAVIGATION_URL || process.env.KAKAO_REST_API_KEY), photoOCR: Boolean(process.env.PHOTO_OCR_URL), ...(mode === 'demo' ? { defaultJourney: { origin: demoPlaces[0], destination: demoPlaces[1] } } : {}) });
      if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' });
      const origin = req.headers.origin;
      if (origin) {
        const sameHost = new URL(origin).host === req.headers.host;
        if (!sameHost && !(process.env.ALLOWED_ORIGINS || '').split(',').includes(origin)) return send(res, 403, { error: 'FORBIDDEN' });
      }
      if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'INVALID_INPUT' });
      const b = await body(req);
      if (url.pathname === '/api/places') {
        if (!b || !languages.includes(b.language) || typeof b.query !== 'string' || b.query.trim().length < 1 || b.query.length > 80) return send(res,400,{ error: 'INVALID_INPUT' });
        return send(res,200,{ places: mode === 'demo' ? searchDemoPlaces(b.query,b.language) : await findPlaces(b.query,b.language,b.scope) });
      }
      if (url.pathname === '/api/photo-card/check') return send(res,200,await checkPhoto(b));
      if (url.pathname === '/api/facilities/walk') {
        if (!b || typeof b!=='object') throw new Error('INVALID_INPUT');
        const route=await facilityWalkingRoute(b);
        return send(res,200,{route:route ? validateRoute(route) : null});
      }
      if (url.pathname === '/api/facilities') {
        const input=validateFacilityQuery(b);
        if(input.scope) return send(res,200,searchIndexedFacilities(input));
        return send(res,200,demoFacilities ? demoFacilities.searchDemoFacilities(input) : await searchServiceFacilities(input));
      }
      if (url.pathname === '/api/routes') {
        const input = routeInput(b);
        if (demo) return send(res, 200, validateRoute(demo.demoRoute(input)));
        const route = validateRoute(process.env.NAVIGATION_URL ? await findNavigation(input) : await service.route(input));
        for (const option of route.alternatives || []) validateRoute(option);
        return send(res, 200, await enrichWalkingPaths(route));
      }
      if (url.pathname === '/api/recognize') {
        const input = recognizeInput(b);
        return send(res, 200, validateObservation(demo ? demo.demoObservation(input) : await service.recognize(input)));
      }
      return send(res, 404, { error: 'NOT_FOUND' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' });
    // Only application assets are public. Never serve repository files, env files or server fixtures.
    if (url.pathname !== '/' && url.pathname !== '/index.html' && !url.pathname.startsWith('/src/') && !/^\/images\/[a-z-]+\.jpg$/.test(url.pathname)) return send(res, 404, { error: 'NOT_FOUND' });
    const path = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname.startsWith('/images/') ? '/public' + url.pathname : url.pathname));
    if (!path.startsWith(root + (root.endsWith(sep) ? '' : sep)) || !mime[extname(path)]) return send(res, 404, { error: 'NOT_FOUND' });
    const content = await readFile(path);
    res.writeHead(200, { 'Content-Type': mime[extname(path)], 'Cache-Control': 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : content);
  } catch (e) {
    const code = e.code === 'ENOENT' ? 'NOT_FOUND' : e.message;
    const allowed = ['PLACE_NOT_SELECTED','COMPLIANCE_PENDING','NO_ROUTE','QUOTA_EXCEEDED','PROVIDER_AUTH_FAILED','INVALID_INPUT','INVALID_IMAGE','INVALID_ROUTE','INVALID_OBSERVATION','BODY_TOO_LARGE','DEMO_ROUTE_ONLY','SERVICE_NOT_CONFIGURED','UPSTREAM_UNAVAILABLE','INVALID_UPSTREAM_DATA','NOT_FOUND'];
    const error = allowed.includes(code) ? code : 'SERVICE_UNAVAILABLE';
    send(res, error === 'NOT_FOUND' ? 404 : error === 'BODY_TOO_LARGE' ? 413 : error.startsWith('INVALID') || error === 'DEMO_ROUTE_ONLY' ? 400 : 503, { error });
  }
});
server.listen(Number(process.env.PORT || 4173), process.env.HOST || '127.0.0.1', () => console.log(`Seoulution (${mode}) http://${process.env.HOST || '127.0.0.1'}:${server.address().port}`));
