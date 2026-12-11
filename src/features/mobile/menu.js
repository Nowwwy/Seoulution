import {cameraText} from './camera.js';
import {facilityText} from './facilities.js';
import {miniText} from './mini-route.js';
import { escapeHTML as e, icon } from './html.js';
import { languageOptions } from './welcome.js';
import { t } from './i18n.js';
export function renderMenu(language, canEditRoute = false) {
  const routeAction = canEditRoute ? ['edit-route',t(language,'newSearch'),'route'] : ['journey',t(language,'journey'),'route'];
  return `<details id="main-menu" class="main-menu"><summary aria-label="${e(t(language,'menu'))}">${icon('menu',23)}</summary><section class="language-menu" aria-label="${e(t(language,'language'))}"><nav class="feature-menu">${[routeAction,['route-diagram',miniText(language,'route'),'train'],['camera',cameraText(language,'camera'),'camera'],['scan',t(language,'confirmDirection'),'compass'],['help',cameraText(language,'card'),'question-card'],['facilities',facilityText(language,'facilities'),'help-pin']].map(([action,label,symbol])=>`<button data-action="${action}">${icon(symbol,18)}${e(label)}</button>`).join('')}</nav><h2>${icon('globe',18)}${e(t(language,'language'))}</h2><div>${languageOptions.map(([code,name]) => `<button data-language="${code}" lang="${code === 'zh' ? 'zh-Hans' : code}" aria-pressed="${language === code}">${name}${language === code ? icon('check',17) : ''}</button>`).join('')}</div></section></details>`;
}
