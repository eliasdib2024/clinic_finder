// Location-aware pieces of "Find a doctor":
//   • useOrigin()      – the point searches are measured from (the device position, a chosen town, or a point on the map)
//   • <LocationBar>    – shows / sets that point
//   • <NearbyClinics>  – the "Clinics & hospitals" tab: real places from OpenStreetMap, nearest first, on a map
//
// The point is kept in this browser tab only (sessionStorage). It is sent to the API with a search and never stored there.
import { tx } from '../../lib/i18n';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LocateFixed, MapPin, Navigation, Phone, Globe, Clock, Building2, Stethoscope, Hospital, Smile,
  MapPinOff, Users, ExternalLink, X, Search,
} from 'lucide-react';
import { Button, Select, Badge, EmptyState, ErrorState, Input, SkeletonRows, Skeleton } from '../ui';
import { useDebounce } from '../../hooks';
import { isApiConfigured } from '../../services/http';
import { loadLookups } from '../../services/api/lookups';
import { nearbyClinics } from '../../services/api/nearbyApi';
import { getCurrentPosition, locationPermission, formatDistance, directionsUrl, inLebanon } from '../../lib/geo';
import { formatLebanesePhone as phoneDisplay } from '../../lib/validators';

// Leaflet is only downloaded when a map is shown
const LeafletMap = lazy(() => import('./LeafletMap'));
export const MapBox = (props) => (
  <Suspense fallback={<Skeleton h={typeof props.height === 'number' ? props.height : 420} r={22} />}><LeafletMap {...props} /></Suspense>
);

export const RADII = [2, 5, 10, 25, 50, 100];
const CLINIC_TYPES = [
  { value: '', label: 'All places' },
  { value: 'hospital', label: 'Hospitals' },
  { value: 'medical-center', label: 'Medical centers' },
  { value: 'polyclinic', label: 'Polyclinics' },
  { value: 'private', label: 'Doctors’ offices' },
  { value: 'dental', label: 'Dental clinics' },
];
const TYPE_KIND = { Hospital: 'hospital', 'Dental clinic': 'dental', 'Private clinic': 'office', Polyclinic: 'clinic', 'Medical center': 'clinic' };
const TYPE_ICON = { hospital: Hospital, dental: Smile, office: Stethoscope, clinic: Building2 };

const GEO_ERRORS = {
  denied: 'Location access is blocked. Allow it in your browser’s site settings, or choose your city below.',
  unavailable: 'Your position could not be found. Check that location services are on, or choose your city below.',
  timeout: 'Finding your position took too long. Try again, or choose your city below.',
  unsupported: 'This browser cannot share your location. Choose your city below.',
  insecure: 'Location only works on a secure (https) address. Choose your city below.',
  outside: 'You seem to be outside Lebanon. ClinicFinder covers Lebanon only – choose a city below.',
  outsideMap: 'That point is outside Lebanon. ClinicFinder covers Lebanon only – tap a point inside the country.',
};

/** Opening hours as written in OpenStreetMap ("Mo-Fr 08:00-17:00"), with the always-open case spelled out. */
const hoursText = (h) => (h === '24/7' ? tx('Open 24/7') : h);

// ---------------------------------------------------------------- the search point

const ORIGIN_KEY = 'clinicfinder_origin';
const readOrigin = () => {
  try { const o = JSON.parse(sessionStorage.getItem(ORIGIN_KEY)); return inLebanon(o) ? o : null; } catch { return null; }
};

/** { origin, setOrigin, locate, locating, geoError } – origin: { latitude, longitude, accuracy?, label, source: 'gps'|'city'|'map' } */
export function useOrigin() {
  const [origin, setOriginState] = useState(readOrigin);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');

  const setOrigin = useCallback((o) => {
    // A point outside Lebanon (e.g. a tap on the sea or on Syria) would only get an error from the API:
    // keep the current point and explain instead.
    if (o && !inLebanon(o)) { setGeoError(o.source === 'map' ? 'outsideMap' : 'outside'); return; }
    setOriginState(o);
    setGeoError('');
    try { if (o) sessionStorage.setItem(ORIGIN_KEY, JSON.stringify(o)); else sessionStorage.removeItem(ORIGIN_KEY); } catch { /* storage unavailable */ }
  }, []);

  const locate = useCallback(async () => {
    setLocating(true); setGeoError('');
    try {
      const p = await getCurrentPosition();
      if (!inLebanon(p)) { setGeoError('outside'); return; }
      setOrigin({ ...p, label: '', source: 'gps' });
    } catch (e) {
      setGeoError(e.code || 'unavailable');
    } finally { setLocating(false); }
  }, [setOrigin]);

  // Locate at once when the user already allowed it on an earlier visit
  useEffect(() => {
    if (!origin && isApiConfigured()) locationPermission().then((s) => { if (s === 'granted') locate(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { origin, setOrigin, locate, locating, geoError };
}

/** What a tap on a results map offers: search around that point, or say it is outside Lebanon */
export const mapAsk = () => ({ action: tx('Search around here'), outside: tx(GEO_ERRORS.outsideMap), isAllowed: inLebanon });

export const originName = (o) => (o?.source === 'gps' ? tx('Your location') : o?.label || tx('Point on the map'));

// ---------------------------------------------------------------- location bar

function AreaPicker({ onPick, onCancel }) {
  const [lookups, setLookups] = useState(null);
  const [gov, setGov] = useState('');
  const [city, setCity] = useState('');
  useEffect(() => { loadLookups().then(setLookups).catch(() => {}); }, []);
  const governorates = lookups?.governorates ?? [];
  const cities = governorates.find((g) => String(g.id) === gov)?.cities.filter((c) => c.location) ?? [];
  return (
    <div className="area-picker">
      <Select aria-label={tx('Governorate')} value={gov} onChange={(e) => { setGov(e.target.value); setCity(''); }} placeholder={tx('Governorate')}
        options={governorates.map((g) => ({ value: String(g.id), label: tx(g.name) }))} />
      <Select aria-label={tx('City')} value={city} disabled={!gov} onChange={(e) => setCity(e.target.value)} placeholder={tx(gov ? 'City' : 'Choose a governorate first')}
        options={cities.map((c) => ({ value: String(c.id), label: tx(c.name) }))} />
      <Button variant="secondary" icon={MapPin} disabled={!city} onClick={() => {
        const c = cities.find((x) => String(x.id) === city);
        onPick({ ...c.location, label: c.name, source: 'city' });
      }}>{tx('Search here')}</Button>
      {onCancel && <Button variant="ghost" icon={X} aria-label={tx('Cancel')} onClick={onCancel} />}
    </div>
  );
}

/** Where searches are measured from. Without a point: an invitation to share the location or pick a town. */
export function LocationBar({ origin, setOrigin, locate, locating, geoError }) {
  const [picking, setPicking] = useState(false);
  if (!isApiConfigured()) return null;
  const error = geoError && (
    <div className="banner warning" role="alert" style={{ marginTop: 12 }}><MapPinOff aria-hidden /><div>{tx(GEO_ERRORS[geoError] || GEO_ERRORS.unavailable)}</div></div>
  );
  if (!origin) {
    return (
      <section className="panel location-bar" aria-label={tx('Your location')}>
        <div className="location-bar-main">
          <div className="location-bar-icon"><LocateFixed aria-hidden /></div>
          <div className="grow">
            <strong>{tx('See the doctors and clinics closest to you')}</strong>
            <div className="small muted">{tx('Your location stays on this device and is only used to sort results by distance.')}</div>
          </div>
          <Button icon={LocateFixed} loading={locating} onClick={locate}>{tx('Use my current location')}</Button>
        </div>
        <div className="location-bar-alt"><span className="small muted">{tx('or choose your area')}</span><AreaPicker onPick={setOrigin} /></div>
        {error}
      </section>
    );
  }
  return (
    <section className="panel location-bar is-set" aria-label={tx('Your location')}>
      <div className="location-bar-main">
        <div className="location-bar-icon"><MapPin aria-hidden /></div>
        <div className="grow">
          <div className="tiny muted">{tx('Showing results near')}</div>
          <strong>{tx(originName(origin))}</strong>
        </div>
        <Button size="sm" variant="ghost" icon={LocateFixed} loading={locating} onClick={locate}>{tx(origin.source === 'gps' ? 'Refresh' : 'Use my location')}</Button>
        <Button size="sm" variant="ghost" onClick={() => setPicking((v) => !v)}>{tx('Change area')}</Button>
        <Button size="sm" variant="ghost" icon={X} onClick={() => { setOrigin(null); setPicking(false); }}>{tx('Clear')}</Button>
      </div>
      {picking && <div className="location-bar-alt"><AreaPicker onPick={(o) => { setOrigin(o); setPicking(false); }} onCancel={() => setPicking(false)} /></div>}
      {error}
    </section>
  );
}

// ---------------------------------------------------------------- clinics tab

function ClinicItem({ c, selected, onSelect }) {
  const kind = TYPE_KIND[c.type] || 'clinic';
  const Icon = TYPE_ICON[kind];
  return (
    <article className={`near-item${selected ? ' is-selected' : ''}`} onClick={() => onSelect(c.id)} aria-current={selected || undefined}>
      <div className={`near-icon kind-${kind}`}><Icon aria-hidden /></div>
      <div className="near-body">
        <div className="row between" style={{ '--gap': '8px', alignItems: 'flex-start' }}>
          <h3>{c.name}</h3>
          <span className="near-distance">{formatDistance(c.distanceKm)}</span>
        </div>
        <div className="row wrap" style={{ '--gap': '6px', marginTop: 4 }}>
          <Badge tone="slate">{tx(c.type)}</Badge>
          {c.locationApprox && <Badge tone="amber" title={tx('This clinic has no map pin yet, so it is shown at the centre of its town.')}>{tx('Approximate location')}</Badge>}
          {c.doctors > 0 && <Badge tone="teal" icon={Users}>{tx(c.doctors === 1 ? '1 ClinicFinder doctor' : '{0} ClinicFinder doctors', { 0: c.doctors })}</Badge>}
        </div>
        <p className="small muted near-line"><MapPin aria-hidden />{[c.address, tx(c.city?.name)].filter(Boolean).join(' · ')}</p>
        {c.openingHours && <p className="small muted near-line"><Clock aria-hidden /><span dir="ltr">{hoursText(c.openingHours)}</span></p>}
        <div className="near-actions" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" icon={Navigation} href={directionsUrl(c.location)} target="_blank" rel="noopener">{tx('Directions')}</Button>
          {c.phone && <Button size="sm" variant="secondary" icon={Phone} href={`tel:${c.phone}`}><span dir="ltr">{phoneDisplay(c.phone)}</span></Button>}
          {c.website && <Button size="sm" variant="ghost" icon={Globe} href={c.website} target="_blank" rel="noopener">{tx('Website')}</Button>}
          {c.source && <a className="link-btn tiny" href={c.source.url} target="_blank" rel="noopener">{tx('Details on OpenStreetMap')}<ExternalLink size={12} aria-hidden /></a>}
        </div>
      </div>
    </article>
  );
}

/** Real clinics, hospitals and dental clinics around `origin`, nearest first, list + map. */
export function NearbyClinics({ origin, setOrigin }) {
  const [radius, setRadius] = useState(10);
  const [type, setType] = useState('');
  const [name, setName] = useState('');
  const q = useDebounce(name.trim(), 300);   // part of the clinic's name, searched in the database
  const [selectedId, setSelectedId] = useState(null);
  const [state, setState] = useState({ loading: false, error: null, data: null });
  const listRef = useRef(null);

  const search = useCallback(async () => {
    if (!origin) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await nearbyClinics({ latitude: origin.latitude, longitude: origin.longitude, radiusKm: radius, type: type || undefined, q: q || undefined });
      setState({ loading: false, error: null, data });
    } catch (error) { setState({ loading: false, error, data: null }); }
  }, [origin, radius, type, q]);
  useEffect(() => { search(); setSelectedId(null); }, [search]);

  const items = state.data?.items ?? [];
  const markers = useMemo(() => items.map((x) => ({
    id: x.id, position: x.location, kind: TYPE_KIND[x.type] || 'clinic', title: x.name,
    subtitle: [tx(x.type), formatDistance(x.distanceKm), x.doctors ? tx(x.doctors === 1 ? '1 doctor on ClinicFinder' : '{0} doctors on ClinicFinder', { 0: x.doctors }) : '', x.locationApprox ? tx('approximate location (town centre)') : ''].filter(Boolean).join(' · '),
  })), [items]);
  const nextRadius = RADII.find((r) => r > radius);
  const select = (id) => {
    setSelectedId(id);
    listRef.current?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  if (!isApiConfigured()) {
    return <div className="panel"><EmptyState icon={MapPinOff} title={tx('The map needs the ClinicFinder server')}>{tx('Set VITE_API_URL to the API address to search real clinics and doctors around you.')}</EmptyState></div>;
  }
  if (!origin) {
    return <div className="panel"><EmptyState icon={MapPin} title={tx('Find care near you')}>{tx('Share your location or choose your area above to see the closest clinics and hospitals.')}</EmptyState></div>;
  }
  const data = state.data;
  return (
    <>
      <div className="near-toolbar">
        <p className="small muted" aria-live="polite" style={{ margin: 0 }}>
          {state.loading && !data ? tx('Searching…') : data ? tx(data.total === 1 ? '1 place within {0} km' : '{1} places within {0} km', { 0: radius, 1: data.total }) : ''}
        </p>
        <div className="near-filters">
          <Input icon={Search} type="search" value={name} onChange={(e) => setName(e.target.value)} placeholder={tx('Clinic name')} aria-label={tx('Search by clinic name')} style={{ minWidth: 180 }} />
          <Select aria-label={tx('Type of place')} value={type} onChange={(e) => setType(e.target.value)} options={CLINIC_TYPES.map((t) => ({ value: t.value, label: tx(t.label) }))} />
          <Select aria-label={tx('Distance')} value={String(radius)} onChange={(e) => setRadius(Number(e.target.value))} options={RADII.map((r) => ({ value: String(r), label: tx('Within {0} km', { 0: r }) }))} />
        </div>
      </div>
      <div className="near-layout">
        <section className="near-list" aria-label={tx('Results')} ref={listRef}>
          {state.error ? <ErrorState error={state.error} onRetry={search} />
            : state.loading && !data ? <div className="panel panel-pad"><SkeletonRows rows={5} /></div>
            : items.length === 0 ? (
              <div className="panel">
                <EmptyState icon={Building2} title={tx('No places found in this area')}
                  action={nextRadius && <Button variant="secondary" onClick={() => setRadius(nextRadius)}>{tx('Search within {0} km', { 0: nextRadius })}</Button>}>
                  {q ? tx('No place named “{0}” within this distance. Try a wider distance.', { 0: q }) : tx('Try a wider distance or another type of place.')}
                </EmptyState>
              </div>
            ) : (
              <div className="near-items" style={{ opacity: state.loading ? 0.55 : 1 }}>
                {items.map((x) => <div key={x.id} data-id={x.id}><ClinicItem c={x} selected={x.id === selectedId} onSelect={select} /></div>)}
                {data.total > items.length && <p className="tiny muted">{tx('Showing the {0} closest. Narrow the distance to see others.', { 0: items.length })}</p>}
              </div>
            )}
        </section>
        <div className="near-map">
          <MapBox user={origin} accuracy={origin.source === 'gps' ? origin.accuracy : null} markers={markers} selectedId={selectedId} onSelect={select}
            label={tx('Map of results')} userLabel={tx(origin.source === 'gps' ? 'You are here' : 'Search point')}
            onMapClick={(p) => setOrigin({ ...p, label: '', source: 'map' })} mapClick={mapAsk()} height="100%" />
          <p className="tiny muted" style={{ marginTop: 6 }}>{tx('Tap the map, then “Search around here”, to search around another point.')} {tx('Clinic data © OpenStreetMap contributors.')}</p>
        </div>
      </div>
    </>
  );
}
