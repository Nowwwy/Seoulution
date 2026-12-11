import { googleAuthFailed, loadGoogleMaps } from './google.js';
import { pathsForStep } from './journey-path.js';
import { hasGeometry, localized } from '../../shared/contracts.js';
import { t } from '../mobile/i18n.js';
import { icon } from '../mobile/html.js';

const STREET_ZOOM = 16;
const latLng = ([lng, lat]) => ({ lat, lng });

export function mountMap(el, state, config, view = {}, selected = null) {
  if (!el) return () => {};
  const tr = key => t(state.language, key);
  let gps = state.gps;
  let map, mapsLibrary, markerLibrary, currentPin, accuracyCircle, headingCone, bearingListener;
  const locate = document.createElement('button');
  const headingStatus = document.createElement('div');
  headingStatus.className = 'map-heading-status';
  headingStatus.hidden = true;
  const headingMessage = document.createElement('span');
  headingMessage.setAttribute('role','status');
  const retryCompass = document.createElement('button');
  retryCompass.type = 'button';
  retryCompass.dataset.action = 'retry-compass';
  retryCompass.textContent = tr('headingRetry');
  headingStatus.append(headingMessage, retryCompass);
  function updateLocation() {
    const active = ['tracking', 'locating', 'uncertain'].includes(gps.status);
    locate.setAttribute('aria-label', tr(active ? 'mapCurrent' : 'gpsStart'));
    if (!map) return;
    const fix = active && gps.position;
    updateHeadingStatus(Boolean(fix));
    if (!fix) {
      if (currentPin) currentPin.map = null;
      accuracyCircle?.setMap(null);
      return;
    }
    const center = latLng(fix.coordinates);
    if (!currentPin) {
      // Give Maps the full rotating symbol's footprint. Mobile renderers can clip children to the marker box.
      const markerContent = document.createElement('span');
      markerContent.className = 'current-position-marker';
      const dot = document.createElement('span');
      dot.className = 'current-position-dot';
      headingCone = document.createElement('span');
      headingCone.className = 'current-position-cone';
      headingCone.hidden = true;
      markerContent.append(headingCone, dot);
      currentPin = new markerLibrary.AdvancedMarkerElement({
        position: center, title: tr('mapCurrent'), zIndex: 20, anchorTop: '-50%', anchorLeft: '-50%'
      });
      currentPin.append(markerContent);
      accuracyCircle = new mapsLibrary.Circle({fillColor:'#287be0', fillOpacity:0.1, strokeWeight:1, clickable:false});
    }
    currentPin.map = map;
    currentPin.position = center;
    accuracyCircle.setOptions({map, center, radius:fix.accuracy});
    rotateHeading();
    if (view.followLocation && gps.status !== 'locating') {
      map.setCenter(center);
      map.setZoom(STREET_ZOOM);
      view.followLocation = false;
    }
  }
  function rotateHeading() {
    if (!headingCone) return;
    headingCone.hidden = !Number.isFinite(view.heading);
    if (!headingCone.hidden) {
      headingCone.dataset.source = view.headingSource;
      headingCone.style.transform = `rotate(${view.heading - (map.getHeading() || 0)}deg)`;
    }
  }
  function updateHeadingStatus(hasLocation) {
    const course = view.headingSource === 'course';
    const status = view.headingStatus;
    headingStatus.hidden = !hasLocation || !status || status === 'idle' || (status === 'active' && !course);
    if (headingStatus.hidden) return;
    const statusKey = {denied:'headingDenied', waiting:'headingWaiting', unsupported:'headingUnsupported'};
    const key = course ? 'headingCourse' : statusKey[status] || 'headingMissing';
    const message = tr(key);
    if (headingMessage.textContent !== message) headingMessage.textContent = message;
    retryCompass.hidden = status === 'waiting';
  }
  const holder = view.googleHolder ??= document.createElement('div');
  holder.className = 'google-map';
  locate.className = 'map-location map-touch';
  locate.type = 'button';
  locate.dataset.action = 'gps-start';
  updateLocation();
  locate.innerHTML = icon('locate', 23);
  el.append(holder, locate);

  let active = true;
  const overlays = [];
  const unavailable = () => {
    if (!active) return;
    const message = document.createElement('p');
    message.className = 'google-map-message';
    message.setAttribute('role', 'status');
    message.textContent = tr(!config.maps?.key ? 'mapKeyMissing' : googleAuthFailed() ? 'mapLoadFailed' : 'mapLoadFailed');
    el.replaceChildren(message, locate);
  };

  async function draw() {
    if (!config.maps?.key || googleAuthFailed()) return unavailable();
    await loadGoogleMaps(config.maps.key, state.language);
    const [maps, markers] = await Promise.all(['maps', 'marker'].map(name => google.maps.importLibrary(name)));
    if (!active || !holder.isConnected) return;
    if (googleAuthFailed()) return unavailable();
    mapsLibrary = maps;
    markerLibrary = markers;
    map = view.googleMap ??= new maps.Map(holder, {
      center: { lat: 37.56, lng: 126.995 }, zoom: STREET_ZOOM, mapId: config.maps.mapId,
      disableDefaultUI: true, gestureHandling: 'greedy', clickableIcons: false
    });
    const bounds = new google.maps.LatLngBounds();
    const pin = (point, title, color, destination = false) => {
      const dot = document.createElement('span');
      dot.className = 'navigation-pin';
      dot.style.backgroundColor = color;
      if (destination) {
        dot.classList.add('navigation-destination');
        dot.textContent = tr('destination');
      }
      const marker = new markers.AdvancedMarkerElement({
        map, position: latLng(point), title, ...(destination ? { zIndex: 10 } : {})
      });
      marker.append(dot);
      overlays.push(marker);
    };
    function fitRoute() {
      const top = Math.min(122, Math.round(el.clientHeight * 0.28));
      map.fitBounds(bounds, { top, bottom: 58, left: 38, right: 54 });
    }
    const route = state.route;
    if (route) {
      for (const step of route.steps) for (const part of pathsForStep(step)) {
        const path = part.map(latLng);
        path.forEach(point => bounds.extend(point));
        const walk = step.kind !== 'ride';
        const solid = config.mode !== 'demo' && hasGeometry(step);
        const line = (color, width, zIndex) => overlays.push(new maps.Polyline({
          map, path, clickable: false, strokeColor: color, strokeWeight: width, zIndex,
          strokeOpacity: solid ? 1 : 0,
          icons: solid ? undefined : [{ icon: { path: 'M 0,-3 0,3', strokeColor: color, strokeWeight: width, strokeOpacity: 1 }, repeat: '13px' }]
        }));
        if (walk) line('#ffffff', 9, 3);
        line(step.color || (walk ? '#576879' : '#474253'), walk ? 6 : 5, walk ? 4 : 2);
      }
      const start = route.origin || route.steps[0].from.coordinates;
      const end = route.steps.at(-1).to;
      pin(start, tr('mapStart'), '#167f63');
      pin(end.coordinates, tr('destination') + ' · ' + localized(end.name, state.language), '#b42b25', true);
      bounds.extend(latLng(start));
      bounds.extend(latLng(end.coordinates));
      if (view.googleRoute !== route) {
        fitRoute();
      }
    } else if (selected) {
      pin(selected.coordinates, localized(selected.name, state.language), '#b42b25', true);
      if (view.placeId !== selected.id) {
        map.setCenter(latLng(selected.coordinates));
        map.setZoom(STREET_ZOOM);
      }
    }
    view.googleRoute = route;
    view.placeId = selected?.id;
    bearingListener = map.addListener('heading_changed', rotateHeading);
    updateLocation();
    const controls = document.createElement('div');
    controls.className = 'map-zoom';
    function button(label, symbol, action) {
      const b = document.createElement('button');
      b.className = 'map-touch';
      b.setAttribute('aria-label', tr(label));
      b.innerHTML = icon(symbol, 21);
      b.onclick = action;
      controls.append(b);
    }
    button('zoomIn', 'plus', () => map.setZoom(map.getZoom() + 1));
    button('zoomOut', 'minus', () => map.setZoom(map.getZoom() - 1));
    if (route) button('recenter', 'route', fitRoute);
    el.append(controls,headingStatus);
  }
  window.addEventListener('seoulution-maps-auth-error', unavailable);
  draw().catch(unavailable);
  function dispose() {
    active = false;
    bearingListener?.remove();
    if (currentPin) currentPin.map = null;
    accuracyCircle?.setMap(null);
    window.removeEventListener('seoulution-maps-auth-error', unavailable);
    for (const overlay of overlays) {
      if (overlay.setMap) overlay.setMap(null);
      else overlay.map = null;
    }
  }
  dispose.updateGPS = next => { gps = next; updateLocation(); };
  dispose.updateHeading = () => {
    rotateHeading();
    updateHeadingStatus(Boolean(map && gps.position && ['tracking','uncertain'].includes(gps.status)));
  };
  return dispose;
}
