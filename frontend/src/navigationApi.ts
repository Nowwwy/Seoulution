import { isApiErrorBody } from './routeView.ts';

type Reply = { status: number; body: unknown };

async function read(path: string, init: RequestInit, signal: AbortSignal): Promise<Reply> {
  try {
    const res = await fetch(path, { ...init, cache: 'no-store', signal });
    const body: unknown = await res.json().catch(() => null);
    signal.throwIfAborted();
    return { status: res.status, body };
  } catch (error) {
    if (signal.aborted || !(error instanceof TypeError)) throw error;
    return { status: 0, body: null };
  }
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, ms);
    function cancel() { clearTimeout(timer); reject(signal.reason); }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

// These endpoints perform read-only lookups. Probe the app before replaying a lookup
// after a broken connection. An ODsay business error is already a complete response.
export async function navigationRequest(path: string, init: RequestInit, signal: AbortSignal, onInterrupted?: () => void): Promise<Reply> {
  const first = await read(path, init, signal);
  const transient = first.status === 0 || [502, 503, 504, 520, 521, 522, 523, 524, 530].includes(first.status)
    || (first.status === 200 && first.body === null);
  if (!transient || isApiErrorBody(first.body)) return first;

  onInterrupted?.();
  for (const ms of [800, 1800, 3500, 5500, 8000, 10000]) {
    await delay(ms, signal);
    const probeSignal = AbortSignal.any([signal, AbortSignal.timeout(3500)]);
    let probe: Reply;
    try { probe = await read('/api/health', {}, probeSignal); }
    catch (error) {
      if (signal.aborted || !probeSignal.aborted) throw error;
      continue;
    }
    if (probe.status === 401 || probe.status === 403) return probe;
    if (probe.status === 200 && (probe.body as {status?: string} | null)?.status === 'ok') {
      return read(path, init, signal);
    }
  }
  return first;
}
