import { languages } from '../../shared/contracts.js';
export const languagePreferenceKey = 'seoulution-language';
export function readLanguage(storage) {
  try {
    const language = storage.getItem(languagePreferenceKey);
    return languages.includes(language) ? language : null;
  } catch { return null; }
}
export function rememberLanguage(storage, language) {
  if (!languages.includes(language)) return false;
  try { storage.setItem(languagePreferenceKey, language); return true; }
  catch { return false; }
}
