import { googleAuthFailed, loadGoogleMaps } from './google.js';
import { pathsForStep } from './journey-path.js';
import { hasGeometry, localized } from '../../shared/contracts.js';
import { t } from '../mobile/i18n.js';
import { icon } from '../mobile/html.js';

const latLng = ([lng, lat]) => ({ lat, lng });

export function mountMap(el, state, config, view = {}, selected = null) {
  if (!el) return () => {};
  const tr = key => t(state.language, key);
  const activeGPS = ['tracking', 'locating', 'uncertain'].includes(state.gps.status);
  const holder = view.googleHolder ??= document.createElement('div');
  holder.className = 'google-map';
  const locate = document.createElement('button');
  locate.className = 'map-location map-touch';
  locate.dataset.action = activeGPS ? 'gps-stop' : 'gps-start';
  locate.setAttribute('aria-label', tr(activeGPS ? 'gpsStop' : 'gpsStart'));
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
    const map = view.googleMap ??= new maps.Map(holder, {
      center: { lat: 37.56, lng: 126.995 }, zoom: 14, mapId: config.maps.mapId,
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
        view.followLocation = false;
        fitRoute();
      }
    } else if (selected) {
      pin(selected.coordinates, localized(selected.name, state.language), '#b42b25', true);
      if (view.placeId !== selected.id) {
        map.setCenter(latLng(selected.coordinates));
        map.setZoom(16);
      }
    }
    view.googleRoute = route;
    view.placeId = selected?.id;
    const fix = state.gps.position;
    if (fix && activeGPS) {
      const center = latLng(fix.coordinates);
      pin(fix.coordinates, tr('mapCurrent'), '#287be0');
      overlays.push(new maps.Circle({ map, center, radius: fix.accuracy, fillColor: '#287be0', fillOpacity: 0.1, strokeWeight: 1, clickable: false }));
      if (view.followLocation) {
        map.panTo(center);
        view.followLocation = false;
      }
    }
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
    el.append(controls);
  }
  window.addEventListener('seoulution-maps-auth-error', unavailable);
  draw().catch(unavailable);
  return () => {
    active = false;
    window.removeEventListener('seoulution-maps-auth-error', unavailable);
    for (const overlay of overlays) {
      if (overlay.setMap) overlay.setMap(null);
      else overlay.map = null;
    }
  };
}
