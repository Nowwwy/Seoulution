import { validateFacilities } from '../shared/facilities.js';
import { validatePhotoResult } from '../features/recognition/photo-card.js';
import { request } from './http.js';
import { validateRoute, validateObservation, validPoint, languages } from '../shared/contracts.js';
export function createProviders() {
  return {
    places: { async search(query, language, scope, signal) {
      const data = await request('/api/places', { query, language, scope }, signal);
      if (!Array.isArray(data.places) || data.places.length > 40 || data.places.some(p => typeof p.id !== 'string' || typeof p.address !== 'string' || !validPoint(p.coordinates) || !languages.every(l=>typeof p.name?.[l]==='string'))) throw new Error('INVALID_PLACES');
      return data.places;
    } },
    facilities: { async search(input) { return validateFacilities(await request('/api/facilities',input)); } },
    routes: { async find(input,signal) {
      const timeout=AbortSignal.timeout(80000);
      const route=validateRoute(await request('/api/routes',input,signal?AbortSignal.any([signal,timeout]):timeout));
      for(const alternative of route.alternatives || [])validateRoute(alternative);
      return route;
    } },
    camera: { async check(input) { return validatePhotoResult(await request('/api/photo-card/check',input,AbortSignal.timeout(95000))); } },
    signs: { async read(input) { return validateObservation(await request('/api/recognize', input)); } }
  };
}
