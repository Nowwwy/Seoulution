// Thin client for the FastAPI server. Errors carry the server's `reason` and HTTP status.
export async function api(url, data) {
  // A photo can use cloud vision followed by a second, higher-contrast local read.
  const timeout = data?.action === 'check' && data.source === 'photo' ? 90000 : 25000;
  const reply = await fetch(url, data
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(timeout) }
    : { signal: AbortSignal.timeout(10000) });
  const result = await reply.json().catch(() => null);
  if (!reply.ok) throw Object.assign(new Error(result?.reason || 'error'), { status: reply.status, reason: result?.reason || 'error' });
  if (!result) throw Object.assign(new Error('apiResponse'), { status: reply.status, reason: 'apiResponse' });
  return result;
}

export const journeyPath = trip => '/api/journeys/' + encodeURIComponent(trip.id);

export const storage = {
  get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, value); } catch { /* private mode */ } },
  remove(key) { try { sessionStorage.removeItem(key); } catch { /* private mode */ } },
};
