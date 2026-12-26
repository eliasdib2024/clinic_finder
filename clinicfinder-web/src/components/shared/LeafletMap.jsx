// Interactive map (Leaflet + OpenStreetMap tiles – free, no API key).
//
//   <LeafletMap user={point} markers={[{ id, position, kind, title, subtitle }]} selectedId onSelect />
//   <LeafletMap picker value={point} onChange={setPoint} />      – drop / drag one pin (practice location)
//   onMapClick + mapClick={{ action, outside, isAllowed }}         – a tap on the map first asks "Search around here?"
//     (so closing a popup or a stray tap never moves the search); points that fail isAllowed only show `outside`.
//
// A point is { latitude, longitude }.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LEBANON_CENTER } from '../../lib/geo';
import { tx } from '../../lib/i18n';

const TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

const ll = (p) => [p.latitude, p.longitude];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pin = (kind, selected) => L.divIcon({
  className: `map-pin map-pin-${kind}${selected ? ' is-selected' : ''}`,
  html: '<span></span>',
  iconSize: [30, 30],
  iconAnchor: [15, 30],
  popupAnchor: [0, -28],
});

export function LeafletMap({
  user, accuracy, markers = [], selectedId, onSelect, onMapClick,
  picker = false, value, onChange, center, zoom = 13, height = 420, label = 'Map', userLabel = 'You are here', className = '', mapClick,
}) {
  const el = useRef(null);
  const map = useRef(null);
  const layers = useRef({ markers: L.layerGroup(), user: L.layerGroup(), pick: null });
  const handlers = useRef({});
  handlers.current = { onSelect, onMapClick, onChange, mapClick, value };
  const markerRefs = useRef(new Map());   // id → Leaflet marker, so a selection only restyles instead of redrawing
  const fittedKey = useRef('');
  const closedPopupAt = useRef(0);

  // Create the map once
  useEffect(() => {
    const start = value || user || center || LEBANON_CENTER;
    const m = L.map(el.current, { zoomControl: false, scrollWheelZoom: true }).setView(ll(start), value || user ? zoom : center ? 14 : 9);
    L.control.zoom({ zoomInTitle: tx('Zoom in'), zoomOutTitle: tx('Zoom out') }).addTo(m);   // titles in the reader's language
    L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
    layers.current.markers.addTo(m);
    layers.current.user.addTo(m);
    m.on('click', (e) => {
      const p = { latitude: e.latlng.lat, longitude: e.latlng.lng };
      if (picker) { handlers.current.onChange?.(p); return; }
      const { onMapClick: go, mapClick: ask } = handlers.current;
      if (!go) return;
      if (!ask) { go(p); return; }
      // A tap that only closed a popup must not move the search
      if (closedPopupAt.current && Date.now() - closedPopupAt.current < 400) return;
      const box = document.createElement('div');
      box.className = 'map-ask';
      if (ask.isAllowed && !ask.isAllowed(p)) {
        box.textContent = ask.outside;
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'map-ask-btn';
        btn.textContent = ask.action;
        btn.addEventListener('click', () => { m.closePopup(); handlers.current.onMapClick?.(p); });
        box.appendChild(btn);
      }
      L.popup({ closeButton: true, autoPan: false, className: 'map-ask-popup' }).setLatLng(e.latlng).setContent(box).openOn(m);
    });
    m.on('popupclose', () => { closedPopupAt.current = Date.now(); });
    map.current = m;
    if (import.meta.env.DEV) el.current.__leafletMap = m;   // lets browser tests read the view
    // The container can change size after the first paint (tabs, drawers): keep the tiles in sync
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; layers.current.pick = null; fittedKey.current = ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The user's position (blue dot + accuracy circle)
  useEffect(() => {
    const group = layers.current.user;
    group.clearLayers();
    if (!user) return;
    if (accuracy && accuracy < 3000) L.circle(ll(user), { radius: accuracy, color: '#3b82c4', weight: 1, fillOpacity: 0.08 }).addTo(group);
    L.circleMarker(ll(user), { radius: 8, color: '#fff', weight: 3, fillColor: '#3b82c4', fillOpacity: 1 })
      .bindTooltip(esc(userLabel)).addTo(group);   // Leaflet treats a string as HTML: always escaped
  }, [user?.latitude, user?.longitude, accuracy, userLabel]);

  // Result markers (redrawn only when the results change); fit the view to the user + the closest results
  useEffect(() => {
    const m = map.current;
    const group = layers.current.markers;
    group.clearLayers();
    markerRefs.current.clear();
    for (const mk of markers) {
      const marker = L.marker(ll(mk.position), { icon: pin(mk.kind, false), title: mk.title, keyboard: true, riseOnHover: true })
        .bindPopup(`<strong>${esc(mk.title)}</strong>${mk.subtitle ? `<br><span>${esc(mk.subtitle)}</span>` : ''}`, { autoPan: false })
        .on('click', () => handlers.current.onSelect?.(mk.id));
      marker.addTo(group);
      markerRefs.current.set(mk.id, { marker, kind: mk.kind });
    }
    // While results are loading the list is briefly empty: keep the current view instead of jumping around
    if (!markers.length && !picker && fittedKey.current) return;
    const key = markers.map((x) => x.id).join(',') + (user ? `@${user.latitude},${user.longitude}` : '');
    if (m && key !== fittedKey.current) {
      fittedKey.current = key;
      const points = [...(user ? [ll(user)] : []), ...markers.slice(0, 12).map((x) => ll(x.position))];
      // No animation: Leaflet ignores a new view while a zoom animation is still running,
      // which happens when results arrive quickly one after the other
      if (points.length > 1) m.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 16, animate: false });
      else if (points.length === 1) m.setView(points[0], zoom, { animate: false });
    }
  }, [markers, user, zoom]);

  // The selected result: highlighted pin on top, its popup open, and in view
  useEffect(() => {
    for (const [id, { marker, kind }] of markerRefs.current) {
      const on = id === selectedId;
      marker.setIcon(pin(kind, on));
      marker.setZIndexOffset(on ? 1000 : 0);
    }
    const target = markerRefs.current.get(selectedId);
    if (target && map.current) {
      if (!target.marker.isPopupOpen()) target.marker.openPopup();
      if (!map.current.getBounds().pad(-0.1).contains(target.marker.getLatLng())) map.current.panTo(target.marker.getLatLng(), { animate: true });
    }
  }, [selectedId, markers]);

  // Picker mode: one draggable pin
  useEffect(() => {
    if (!picker || !map.current) return;
    const m = map.current;
    if (!value) { layers.current.pick?.remove(); layers.current.pick = null; return; }
    if (!layers.current.pick) {
      layers.current.pick = L.marker(ll(value), { icon: pin('practice', true), draggable: true, autoPan: true })
        .on('dragend', (e) => {
          const p = e.target.getLatLng();
          handlers.current.onChange?.({ latitude: p.lat, longitude: p.lng });
          // Refused (e.g. outside Lebanon): the pin goes back to the saved point instead of staying where it was dropped
          setTimeout(() => {
            const v = handlers.current.value;
            const pinNow = layers.current.pick;
            if (v && pinNow && (Math.abs(v.latitude - p.lat) > 1e-9 || Math.abs(v.longitude - p.lng) > 1e-9)) pinNow.setLatLng(ll(v));
          }, 0);
        })
        .addTo(m);
      m.setView(ll(value), Math.max(m.getZoom(), 15));
    } else {
      if (!m.hasLayer(layers.current.pick)) layers.current.pick.addTo(m);
      layers.current.pick.setLatLng(ll(value));
      if (!m.getBounds().contains(ll(value))) m.panTo(ll(value));
    }
  }, [picker, value?.latitude, value?.longitude]);

  // A picker with no pin yet follows `center` (e.g. the town chosen in the form), so the pin goes in the right place
  useEffect(() => {
    if (!picker || value || !center || !map.current) return;
    map.current.setView(ll(center), 14);
  }, [picker, !value, center?.latitude, center?.longitude]);   // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} dir="ltr" role="region" aria-label={label} className={`leaflet-host ${className}`} style={{ height }} />;
}

export default LeafletMap;
