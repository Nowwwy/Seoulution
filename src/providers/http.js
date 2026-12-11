export class ServiceError extends Error { constructor(code) { super(code); this.code = code; } }
export async function request(path, body, signal) {
  let response;
  try { response = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: signal || AbortSignal.timeout(25000) }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new ServiceError('NETWORK_ERROR'); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new ServiceError(result.error || 'SERVICE_UNAVAILABLE');
  return result;
}
