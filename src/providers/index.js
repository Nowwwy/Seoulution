import { request } from './http.js';
import { validateRoute, validateObservation } from '../shared/contracts.js';
export function createProviders() {
  return {
    routes: { async find(input) { return validateRoute(await request('/api/routes', input)); } },
    signs: { async read(input) { return validateObservation(await request('/api/recognize', input)); } }
  };
}
