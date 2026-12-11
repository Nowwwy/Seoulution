// Public, framework-independent interface for Seoulution v2.
import { api, journeyPath, storage } from './api.js';
import { photoData } from './lib/geo.js';
import { readStopQr, stopNumber } from './lib/stopQr.js';
import { monitorLeg } from './lib/monitor.js';
import { walkRoute } from './lib/walking.js';

export { currentLocation, destinationLink, meters } from './lib/geo.js';
export { checkView, photoFailureView } from './lib/checkView.js';
export { journeyView, walkTarget } from './lib/itinerary.js';
export { inArea } from './lib/monitor.js';
export { groupPlaces, stopsFor, routeColor } from './lib/journey.js';
export { stationPins } from './lib/stationPins.js';
export { transferTasks, doorSource } from './lib/transfer.js';
export { both, translator, LANGS } from './i18n.js';

export function createSeoulution({ baseUrl = '' } = {}) {
  const base = baseUrl.replace(/\/+$/, '');
  const request = (path, body) => api(base + path, body);
  const action = (trip, name, fields = {}) =>
    request(journeyPath(trip), { ...fields, action: name, rev: trip.rev });
  const check = (trip, fields) => action(trip, 'check', fields);
  const tracking = trip => action(trip, 'tracking');
  async function walk(origin, destination) {
    const local = walkRoute(origin, destination);
    return local || (await request('/api/walk', {origin, destination})).route;
  }
  async function recover(trip, name, fields) {
    const next = await action(trip, name, fields);
    storage.set('route-revision:' + next.id, String(next.rev));
    return next;
  }
  return {
    status: () => request('/api/status'),
    mapConfig: () => request('/api/map'),
    async searchPlaces(query) { return (await request('/api/places', {query})).places; },
    startJourney: (origin, destination, lang = 'ko') => request('/api/journeys', {origin, destination, lang}),
    resume: id => request(journeyPath({id})),
    selectRoute: (trip, option) => action(trip, 'select', {option}),
    setAboard: (trip, aboard) => action(trip, 'stage', {aboard}),
    changeLanguage: (trip, lang) => action(trip, 'language', {lang}),
    advance: trip => action(trip, 'advance'),
    overview: (trip, option) => action(trip, 'overview', {option}),
    geometry: trip => action(trip, 'geometry'),
    tracking, walk,
    watchJourney: (trip, onFix, {testPoint = null} = {}) =>
      monitorLeg(trip, onFix, {testPoint, tracking, walking: walk}),
    arrivals: trip => action(trip, 'arrivals'),
    nearby: (trip, category, center, ahead = true) => action(trip, 'nearby', {category, center, ahead}),
    async signs() { return (await request('/api/signs')).signs; },
    signUrl: id => base + '/api/signs/' + encodeURIComponent(id),
    async checkPhoto(trip, file) {
      if (!file) throw new Error('photoError');
      return check(trip, {source:'photo', image:await photoData(file)});
    },
    checkSign: (trip, signId) => check(trip, {source:'photo', sign:signId}),
    checkText: (trip, value, current) => check(trip, {source:'manual', value, current}),
    async checkQr(trip, fileOrText) {
      const value = typeof fileOrText === 'string' ? stopNumber(fileOrText) : await readStopQr(fileOrText);
      if (!value) throw new Error('qrUnreadable');
      return check(trip, {source:'qr', value});
    },
    clarify: trip => action(trip, 'clarify'),
    chooseStop: (trip, name) => check(trip, {source:'choice', value:name}),
    unsure: trip => check(trip, {source:'unsure'}),
    async ask(trip, text, center) {
      const {answer, ...next} = await action(trip, 'ask', {text, center});
      return {trip:next, answer};
    },
    confirmAlighted: trip => recover(trip, 'alight'),
    reroute: (trip, origin) => recover(trip, 'reroute', {origin}),
  };
}
