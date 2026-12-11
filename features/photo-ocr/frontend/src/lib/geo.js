// Small browser helpers: distance, photo resize, sample photo, location, pre-result Korean card.

/** Straight-line distance in metres (approximate, shown as such). */
export function meters(a, b) {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos((a.lat + b.lat) / 2 * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.round(Math.hypot(x, y) * 6_371_000);
}

/** Preserve small sign text while staying within the server's image and JSON size limits. */
export async function photoData(file) {
  if (file.size > 40_000_000) throw new Error('tooLarge');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 3840 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // Recompressing the tiny lettering in a gallery thumbnail destroys detail. PNG also strips EXIF.
    if (Math.max(canvas.width,canvas.height)<=1100) {
      const lossless=canvas.toDataURL('image/png');
      if (lossless.length<7_900_000) return lossless;
    }
    for (const quality of [0.94,0.84,0.72,0.6]) {
      const resized=canvas.toDataURL('image/jpeg',quality);
      if (resized.length<7_900_000) return resized;
    }
    throw new Error('tooLarge');
  } catch (error) {
    throw new Error(error.message==='tooLarge'?'tooLarge':'photoError');
  } finally {
    bitmap?.close();
  }
}

/** Sample-mode only: a drawn stand-in for a sign photo. The mock reader ignores its pixels. */
export function samplePhoto() {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = '#111';
  context.fillRect(0, 0, 480, 160);
  context.fillStyle = '#f5a623';
  context.font = 'bold 40px sans-serif';
  context.fillText('SAMPLE · 다음 역', 24, 95);
  return canvas.toDataURL('image/jpeg', 0.8);
}

export function currentLocation(name, maxAccuracy = 100) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation || !window.isSecureContext) return reject(new Error('geo'));
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!Number.isFinite(coords.accuracy) || coords.accuracy > maxAccuracy) return reject(new Error('geo'));
      resolve({ lat: coords.latitude, lon: coords.longitude, name });
    }, () => reject(new Error('geo')), { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  });
}

/** Korean card shown before any result exists. After a result the server's `card.ko` is used. */
export function preCard(step, aboard) {
  const line = step.linesKo?.join(' / ') || step.lines?.join(' / ') || '';
  if (step.type === 'bus') return aboard ? '이 버스가 ' + step.toKo + '에 가나요?' : '여기서 ' + step.toKo + ' 방면 ' + line + '번 버스를 타나요?';
  return aboard ? '이 열차가 ' + step.toKo + '역 방향으로 가나요? 다음 역은 어디인가요?' : (step.nextKo || step.toKo) + ' 방면 ' + line + ' 열차는 어디에서 타나요?';
}

/** Read a destination supplied by a tourism page or a QR link without starting a trip. */
export function destinationLink(search) {
  const params = new URLSearchParams(search);
  const name = (params.get('to') || '').trim();
  if (!name || name.length > 100 || /[\u0000-\u001f]/.test(name)) return null;
  const latText = params.get('lat')?.trim();
  const lonText = params.get('lon')?.trim();
  const lat = Number(latText), lon = Number(lonText);
  const place = latText && lonText && lat >= 37.40 && lat <= 37.72 && lon >= 126.70 && lon <= 127.23
    ? { name, lat, lon } : null;
  return { name, place, lang: params.get('lang') };
}
