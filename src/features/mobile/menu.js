import { escapeHTML as e, icon } from './html.js';
import { languageOptions } from './welcome.js';
import { t } from './i18n.js';
export function renderMenu(language) {
  return `<details id="main-menu" class="main-menu"><summary aria-label="${e(t(language,'menu'))}">${icon('menu',23)}</summary><section class="language-menu" aria-label="${e(t(language,'language'))}"><h2>${icon('globe',18)}${e(t(language,'language'))}</h2><div>${languageOptions.map(([code,name]) => `<button data-language="${code}" lang="${code === 'zh' ? 'zh-Hans' : code}" aria-pressed="${language === code}">${name}${language === code ? icon('check',17) : ''}</button>`).join('')}</div></section></details>`;
}
