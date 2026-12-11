import { validateRoute, validateObservation } from '../../src/shared/contracts.js';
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
    const route = validateRoute(await upstream(process.env.ROUTE_API_URL, process.env.ROUTE_API_KEY, input));
    if (route.source === 'demo') throw new UpstreamError('INVALID_UPSTREAM_DATA');
    return { ...route, source: 'service' };
  },
  async recognize(input) { return validateObservation(await upstream(process.env.VISION_API_URL, process.env.VISION_API_KEY, input)); }
};
