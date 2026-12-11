import { validateRoute, validateObservation } from '../../src/shared/contracts.js';
import { createOdsayRouteProvider, odsaySettings } from './odsay.mjs';
// ODsay 키가 있으면 ODsay 어댑터로 경로를 조회하고, 없으면 기존 ROUTE_API_URL 정규화 서비스를 사용한다.
let odsay = null;
export function routeProvider(env = process.env) {
  if (!(env.ODSay_API_KEY || '').trim()) return null;
  odsay ??= createOdsayRouteProvider(odsaySettings(env));
  return odsay;
}
export class UpstreamError extends Error {}
async function upstream(url, key, body) {
  if (!url) throw new UpstreamError('SERVICE_NOT_CONFIGURED');
  let parsed;
  try { parsed = new URL(url); } catch { throw new UpstreamError('SERVICE_NOT_CONFIGURED'); }
  if (parsed.protocol !== 'https:') throw new UpstreamError('SERVICE_NOT_CONFIGURED');
  try {
    const response = await fetch(parsed, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(18000), redirect: 'error' });
    if (!response.ok) throw new Error('upstream');
    const text = await response.text();
    if (Buffer.byteLength(text) > 2_000_000) throw new Error('oversized');
    return JSON.parse(text);
  } catch { throw new UpstreamError('UPSTREAM_UNAVAILABLE'); }
}
export const service = {
  async route(input) {
    const provider = routeProvider();
    if (provider) return validateRoute(await provider.route(input));
    const route = validateRoute(await upstream(process.env.ROUTE_API_URL, process.env.ROUTE_API_KEY, input));
    if (route.source === 'demo') throw new UpstreamError('INVALID_UPSTREAM_DATA');
    return { ...route, source: 'service' };
  },
  async recognize(input) { return validateObservation(await upstream(process.env.VISION_API_URL, process.env.VISION_API_KEY, input)); }
};
