// Decode on the phone. No link from a photographed sign is fetched.
export function stopNumber(payload) {
  const raw = String(payload ?? '').trim();
  const normalize = s => /^\d{2}-?\d{3}$/.test(s || '') ? s.replace('-', '') : null;
  if (normalize(raw)) return normalize(raw);
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
        !['bus.go.kr', 'www.bus.go.kr', 'm.bus.go.kr', 'ws.bus.go.kr'].includes(url.hostname)) return null;
    const values = [...url.searchParams].filter(([name]) => name.toLowerCase() === 'arsid');
    return values.length === 1 ? normalize(values[0][1]) : null;
  } catch { return null; }
}

export async function readStopQr(file) {
  if (!file || file.size > 20000000) throw new Error('qrUnreadable');
  let bitmap;
  try {
    const { default: jsQR } = await import('jsqr');
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(pixels.data, pixels.width, pixels.height);
    const ars = stopNumber(code?.data);
    if (ars) return ars;
  } catch { /* also covers unsupported image formats */ }
  finally { bitmap?.close(); }
  throw new Error('qrUnreadable');
}
