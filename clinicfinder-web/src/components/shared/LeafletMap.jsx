// Interactive map (Leaflet + OpenStreetMap tiles – free, no API key).
//
//   <LeafletMap user={point} markers={[{ id, position, kind, title, subtitle }]} selectedId onSelect />
//   <LeafletMap picker value={point} onChange={setPoint} />      – drop / drag one pin (practice location)
//
// A point is { latitude, longitude }.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LEBANON_CENTER } from '../../lib/geo';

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
  picker = false, value, onChange, zoom = 13, height = 420, label = 'Map', userLabel = 'You are here', className = '',
}) {
  const el = useRef(null);
  const map = useRef(null);
  const layers = useRef({ markers: L.layerGroup(), user: L.layerGroup(), pick: null });
  const handlers = useRef({});
  handlers.current = { onSelect, onMapClick, onChange };
  const fittedKey = useRef('');

  // Create the map once
  useEffect(() => {
    const start = value || user || LEBANON_CENTER;
    const m = L.map(el.current, { zoomControl: true, scrollWheelZoom: true }).setView(ll(start), value || user ? zoom : 9);
    L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
    layers.current.markers.addTo(m);
    layers.current.user.addTo(m);
    m.on('click', (e) => {
      const p = { latitude: e.latlng.lat, longitude: e.latlng.lng };
      if (picker) handlers.current.onChange?.(p);
      else handlers.current.onMapClick?.(p);
    });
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
      .bindTooltip(userLabel).addTo(group);
  }, [user?.latitude, user?.longitude, accuracy, userLabel]);

  // Result markers; fit the view to the user + the closest results whenever the result set changes
  useEffect(() => {
    const m = map.current;
    const group = layers.current.markers;
    group.clearLayers();
    for (const mk of markers) {
      const marker = L.marker(ll(mk.position), { icon: pin(mk.kind, mk.id === selectedId), title: mk.title, keyboard: true, riseOnHover: true })
        .bindPopup(`<strong>${esc(mk.title)}</strong>${mk.subtitle ? `<br><span>${esc(mk.subtitle)}</span>` : ''}`)
        .on('click', () => handlers.current.onSelect?.(mk.id));
      if (mk.id === selectedId) marker.setZIndexOffset(1000);
      marker.addTo(group);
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
  }, [markers, selectedId, user, zoom]);

  // Bring the selected result into view
  useEffect(() => {
    const target = markers.find((x) => x.id === selectedId);
    if (target && map.current) map.current.panTo(ll(target.position), { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // Picker mode: one draggable pin
  useEffect(() => {
    if (!picker || !map.current) return;
    const m = map.current;
    if (!value) { layers.current.pick?.remove(); layers.current.pick = null; return; }
    if (!layers.current.pick) {
      layers.current.pick = L.marker(ll(value), { icon: pin('practice', true), draggable: true, autoPan: true })
        .on('dragend', (e) => { const p = e.target.getLatLng(); handlers.current.onChange?.({ latitude: p.lat, longitude: p.lng }); })
        .addTo(m);
      m.setView(ll(value), Math.max(m.getZoom(), 15));
    } else {
      if (!m.hasLayer(layers.current.pick)) layers.current.pick.addTo(m);
      layers.current.pick.setLatLng(ll(value));
      if (!m.getBounds().contains(ll(value))) m.panTo(ll(value));
    }
  }, [picker, value?.latitude, value?.longitude]);

  return <div ref={el} dir="ltr" role="region" aria-label={label} className={`leaflet-host ${className}`} style={{ height }} />;
}

export default LeafletMap;
