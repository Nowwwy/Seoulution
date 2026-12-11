import { escapeHTML as e, icon } from './html.js';

export const welcomePhotos = [
  { file: '/images/gyeongbokgung.jpg', title: '경복궁', source: 'https://archive.visitseoul.net/ko/contents/ARP00fir1' },
  { file: '/images/ddp-night.jpg', title: '동대문디자인플라자 DDP 야경명소', source: 'https://archive.visitseoul.net/ko/contents/ARP004j51' },
  { file: '/images/namsan-winter.jpg', title: '남산 설경', source: 'https://archive.visitseoul.net/ko/contents/ARP006qq1' }
];
export const languageOptions = [ ['ko','한국어'], ['ja','日本語'], ['en','English'], ['zh','中文'] ];
export function renderWelcome() {
  return `<main class="welcome" aria-label="서울루션 · Choose your language">
    <div class="welcome-photos" aria-hidden="true">${welcomePhotos.map((photo, i) => `<img class="welcome-photo ${i === 0 ? 'is-active' : ''}" src="${photo.file}" alt="" ${i === 0 ? 'fetchpriority="high"' : ''} decoding="async" draggable="false">`).join('')}</div>
    <div class="welcome-shade" aria-hidden="true"></div>
    <div class="welcome-logo" aria-label="서울루션 Seoulution"><span class="welcome-symbol" aria-hidden="true">s</span><h1>서울루션</h1><p>seoulution</p></div>
    <section class="welcome-language" aria-labelledby="welcome-language-title"><h2 id="welcome-language-title">안내 언어를 선택해주세요</h2><p lang="en">Choose your language</p><div class="welcome-language-grid">${languageOptions.map(([code,name]) => `<button data-welcome-language="${code}" lang="${code === 'zh' ? 'zh-Hans' : code}">${name}</button>`).join('')}</div></section>
    <button class="photo-credit" data-action="photo-credits">사진 출처 · Visit Seoul</button>
    <dialog id="photo-credits" class="photo-credits-dialog" aria-labelledby="photo-credit-title"><h2 id="photo-credit-title">사진 출처</h2><p>서울관광재단 · 서울관광아카이브 / Visit Seoul</p><p>공공누리 제1유형 · 출처표시</p><ul>${welcomePhotos.map(photo => `<li><a href="${photo.source}" target="_blank" rel="noreferrer">${e(photo.title)}</a></li>`).join('')}</ul><a href="https://archive.visitseoul.net/ko/page/copyright" target="_blank" rel="noreferrer">저작권 정책 · 이용 조건</a><button class="secondary full-width" data-action="close-credits">${icon('close',18)}닫기 · Close</button></dialog>
  </main>`;
}

/** Cross-fade only loaded photos; keep controls stable while backgrounds change. */
export function mountWelcome(element) {
  const photos = [...element.querySelectorAll('.welcome-photo')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0, timer;
  const show = next => {
    photos[current]?.classList.remove('is-active');
    photos[next]?.classList.add('is-active');
    current = next;
  };
  const loaded = image => image.complete && image.naturalWidth > 0;
  const advance = () => {
    if (document.hidden || motion.matches) return;
    for (let offset = 1; offset < photos.length; offset++) {
      const next = (current + offset) % photos.length;
      if (loaded(photos[next])) { show(next); return; }
    }
  };
  const onLoad = () => { if (!loaded(photos[current])) { const next = photos.findIndex(loaded); if (next >= 0) show(next); } };
  const configure = () => { clearInterval(timer); if (!motion.matches) timer = setInterval(advance, 6000); };
  photos.forEach(photo => photo.addEventListener('load', onLoad));
  motion.addEventListener('change', configure);
  configure(); onLoad();
  return () => { clearInterval(timer); motion.removeEventListener('change', configure); photos.forEach(photo => photo.removeEventListener('load', onLoad)); };
}
