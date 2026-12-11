import { request } from './http.js';
import { validateRoute, validateObservation, validPoint, languages } from '../shared/contracts.js';
export function createProviders() {
  return {
    places: { async search(query, language) {
      const data = await request('/api/places', { query, language });
      if (!Array.isArray(data.places) || data.places.length > 20 || data.places.some(p => typeof p.id !== 'string' || typeof p.address !== 'string' || !validPoint(p.coordinates) || !languages.every(l=>typeof p.name?.[l]==='string'))) throw new Error('INVALID_PLACES');
      return data.places;
    } },
    routes: { async find(input) { return validateRoute(await request('/api/routes', input)); } },
    signs: { async read(input) { return validateObservation(await request('/api/recognize', input)); } }
  };
}
