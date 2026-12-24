import { tx } from '../../lib/i18n';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Building2, Plus, Pencil, Trash2, Search, Phone, MapPin, MapPinOff, LocateFixed } from 'lucide-react';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, Pager, Select, Skeleton, SkeletonRows } from '../../components/ui';
import { useAsync, useDebounce, useDocumentTitle } from '../../hooks';
import { listClinics, createClinic, updateClinic, deleteClinic } from '../../services/adminService';
import { useToast } from '../../context/ToastContext';
import { useCatalog } from '../../context/CatalogContext';
import { lebanesePhone, formatLebanesePhone } from '../../lib/validators';
import { getCurrentPosition, inLebanon } from '../../lib/geo';
import { LIMITS, WEB_ADDRESS_RE } from '../../lib/limits';

const LeafletMap = lazy(() => import('../../components/shared/LeafletMap'));
const MapBox = (props) => <Suspense fallback={<Skeleton h={props.height ?? 260} r={16} />}><LeafletMap {...props} /></Suspense>;
const validUrl = (v) => !v || WEB_ADDRESS_RE.test(v.trim());

const EMPTY = { name: '', type: '', governorate: '', city: '', address: '', phone: '', location: null, website: '', openingHours: '' };

function ClinicForm({ open, initial, onClose, onSaved }) {
  const { governorates: GOVERNORATES, citiesOf, cityCentre, clinicTypes } = useCatalog();   // places and clinic types from the database
  const toast = useToast();
  const [v, setV] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open && !lastOpen) { setLastOpen(true); setV(initial ? { ...EMPTY, ...initial, phone: formatLebanesePhone(initial.phone) } : EMPTY); setErrors({}); }
  if (!open && lastOpen) setLastOpen(false);
  const set = (k) => (e) => { setV((s) => ({ ...s, [k]: e.target.value, ...(k === 'governorate' ? { city: '' } : {}) })); setErrors((s) => ({ ...s, [k]: '' })); };
  const setPin = (p) => {
    if (!inLebanon(p)) { toast.error(tx('This position is outside Lebanon')); return; }
    setV((s) => ({ ...s, location: { latitude: +p.latitude.toFixed(6), longitude: +p.longitude.toFixed(6) } }));
    setErrors((s) => ({ ...s, location: '' }));
  };
  const pinHere = async () => {
    try { setPin(await getCurrentPosition()); } catch (err) { toast.error(tx('Couldn’t get your location'), { body: err.message }); }
  };
  const save = async (e) => {
    e?.preventDefault();
    const errs = {};
    if (v.name.trim().length < 3) errs.name = 'Enter the clinic name (3+ characters).';
    if (!v.governorate) errs.governorate = 'Choose a governorate.';
    if (!v.city) errs.city = 'Choose a city.';
    if (v.address.trim().length < 5) errs.address = 'Enter the street address.';
    if (lebanesePhone(v.phone)) errs.phone = lebanesePhone(v.phone);
    if (!v.location) errs.location = 'Pin the clinic on the map.';
    if (!validUrl(v.website)) errs.website = 'Enter a web address starting with http:// or https://';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const c = initial ? await updateClinic(initial.id, v) : await createClinic(v);
      toast.success(initial ? tx('Clinic updated') : tx('Clinic created'), { body: c.name });
      onSaved(); onClose();
    } catch (err) { setErrors(err.fields || {}); if (!err.fields) toast.error(tx('Not saved'), { body: err.message }); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={initial ? tx('Edit clinic') : tx('Add a clinic')} description={initial?.doctors ? tx(initial.doctors === 1 ? '1 doctor practises here — location changes apply to them too.' : '{0} doctors practise here — location changes apply to them too.', { 0: initial.doctors }) : undefined}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>{tx('Cancel')}</Button><Button onClick={save} loading={busy}>{initial ? tx('Save changes') : tx('Create clinic')}</Button></>}>
      <form className="stack" onSubmit={save} noValidate>
        <Field label={tx('Clinic name')} error={errors.name} required><Input value={v.name} maxLength={LIMITS.clinicName.max} onChange={set('name')} data-autofocus /></Field>
        <Field label={tx('Type')} error={errors.type} required><Select value={v.type} onChange={set('type')} placeholder={tx('Choose')} options={clinicTypes.map((t) => t.name)} /></Field>
        <div className="grid grid-2" style={{ '--gap': '14px' }}>
          <Field label={tx('Governorate')} error={errors.governorate} required><Select value={v.governorate} onChange={set('governorate')} placeholder={tx('Select')} options={GOVERNORATES} /></Field>
          <Field label={tx('City')} error={tx(errors.city)} required><Select value={tx(v.city)} onChange={set('city')} placeholder={v.governorate ? tx('Select') : tx('Governorate first')} disabled={!v.governorate} options={citiesOf(v.governorate)} /></Field>
        </div>
        <Field label={tx('Street address')} error={errors.address} required><Input value={v.address} maxLength={LIMITS.clinicAddress.max} onChange={set('address')} placeholder={tx('Street, building, floor')} /></Field>
        <Field label={tx('Phone')} error={errors.phone} required hint={tx('Lebanese landline or mobile')}><Input type="tel" value={v.phone} onChange={set('phone')} placeholder="01 234 567" /></Field>
        <div className="stack" style={{ '--gap': '8px' }}>
          <div className="row between wrap" style={{ '--gap': '8px' }}>
            <div>
              <div className="strong small">{tx('Location on the map')}<span aria-hidden="true" style={{ color: 'var(--rose)' }}> *</span></div>
              <div className="tiny muted">{v.location ? tx('Patients see this clinic and its doctors here on the maps. Drag the pin to adjust it.') : tx('Tap the map where the clinic is. Choose the city first to zoom there.')}</div>
            </div>
            <div className="row" style={{ '--gap': '6px' }}>
              <Button size="sm" variant="secondary" icon={LocateFixed} onClick={pinHere}>{tx('I’m at the clinic')}</Button>
              {v.location && <Button size="sm" variant="ghost" icon={MapPinOff} onClick={() => setV((s) => ({ ...s, location: null }))}>{tx('Remove pin')}</Button>}
            </div>
          </div>
          <MapBox picker value={v.location} onChange={setPin} center={cityCentre(v.governorate, v.city)} height={260} zoom={16} label={tx('Clinic location')} />
          {v.location
            ? <p className="tiny muted" dir="ltr" style={{ margin: 0 }} data-testid="clinic-coords">{v.location.latitude.toFixed(5)}, {v.location.longitude.toFixed(5)}</p>
            : errors.location && <p className="field-error small" role="alert" style={{ margin: 0 }}>{tx(errors.location)}</p>}
        </div>
        <div className="grid grid-2" style={{ '--gap': '14px' }}>
          <Field label={tx('Website')} error={tx(errors.website)}><Input type="url" value={v.website} maxLength={LIMITS.website} onChange={set('website')} placeholder="https://" dir="ltr" /></Field>
          <Field label={tx('Opening hours')} error={errors.openingHours} hint={tx('e.g. Mo-Fr 08:00-18:00; Sa 08:00-13:00 or 24/7')}><Input value={v.openingHours} maxLength={LIMITS.openingHours} onChange={set('openingHours')} dir="ltr" /></Field>
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export default function AdminClinics() {
  const { governorates: GOVERNORATES, governorateName } = useCatalog();   // governorates and cities from the database (Admin → Places)
  useDocumentTitle(tx('Clinics'));
  const toast = useToast();
  const { reload: reloadCatalog } = useCatalog();
  const [q, setQ] = useState('');
  const [gov, setGov] = useState('');
  const [pinless, setPinless] = useState(false);
  const [page, setPage] = useState(1);
  const dq = useDebounce(q, 300);
  const [form, setForm] = useState(null); // { initial }
  const [del, setDel] = useState(null);
  // Search (name, city, address), the governorate, "without a map pin", the order and the page: all by the API
  const { data, loading, error, reload } = useAsync(() => listClinics({ q: dq, governorate: gov, pinless, page, pageSize: 20 }), [dq, gov, pinless, page]);
  useEffect(() => { setPage(1); }, [dq, gov, pinless]);
  const refresh = () => { reload(); reloadCatalog().catch(() => {}); };
  const missing = data?.withoutLocation ?? 0;
  const items = data?.items ?? [];
  const narrowed = !!(dq || gov || pinless);

  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>{tx('Clinics')}</h1><p>{tx('Clinics doctors can choose as their place of practice.')}</p></div>
        <Button icon={Plus} onClick={() => setForm({ initial: null })}>{tx('Add clinic')}</Button>
      </div>
      <div className="row wrap" style={{ '--gap': '10px' }}>
        <div className="grow" style={{ minWidth: 220, maxWidth: 420 }}><Input icon={Search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search name, city or address')} aria-label={tx('Search clinics')} /></div>
        <Select aria-label={tx('Governorate')} value={gov} onChange={(e) => setGov(e.target.value)} placeholder={tx('All governorates')} options={GOVERNORATES} style={{ width: 210 }} />
        {(missing > 0 || pinless) && <Button size="sm" variant={pinless ? 'primary' : 'secondary'} icon={MapPinOff} onClick={() => setPinless((x) => !x)} aria-pressed={pinless}>{tx(missing === 1 ? '1 clinic without a map pin' : '{0} clinics without a map pin', { 0: missing })}</Button>}
      </div>
      <section className="panel panel-flush" aria-live="polite" style={{ opacity: loading && data ? 0.6 : 1, transition: 'opacity .2s' }}>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <div style={{ padding: 20 }}><SkeletonRows rows={5} /></div> : items.length === 0 ? (
          <EmptyState icon={Building2} title={narrowed ? tx('No clinics match') : tx('No clinics yet')} action={!narrowed && <Button icon={Plus} onClick={() => setForm({ initial: null })}>{tx('Add the first clinic')}</Button>}>{narrowed ? tx('Try another search.') : tx('Add clinics so doctors can link their profile to them.')}</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table responsive">
              <thead><tr><th>{tx('Clinic')}</th><th>{tx('Type')}</th><th>{tx('Location')}</th><th>{tx('Phone')}</th><th>{tx('Doctors')}</th><th><span className="sr-only">{tx('Actions')}</span></th></tr></thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id}>
                    <td className="cell-main"><span className="row" style={{ '--gap': '10px' }}><span className="kpi-ic tone-blue" style={{ width: 34, height: 34 }}><Building2 size={16} aria-hidden /></span><span><span className="strong" style={{ display: 'block' }}><bdi>{c.name}</bdi></span><span className="tiny muted"><bdi>{c.address}</bdi></span></span></span></td>
                    <td data-label={tx('Type')}><Badge tone="slate">{tx(c.type)}</Badge></td>
                    <td data-label={tx('Location')}><span className="row wrap" style={{ '--gap': '6px' }}><MapPin size={14} className="muted" />{tx(c.city)}, {tx(governorateName(c.governorate))}{!c.location && <Badge tone="amber" title={tx('Not on the map yet: edit the clinic to pin it.')}>{tx('No map pin')}</Badge>}</span></td>
                    <td data-label={tx('Phone')} className="nowrap"><span className="row" style={{ '--gap': '6px' }}><Phone size={14} className="muted" /><bdi dir="ltr">{formatLebanesePhone(c.phone)}</bdi></span></td>
                    <td data-label={tx('Doctors')} className="tnum">{c.doctors}</td>
                    <td data-label="">
                      <div className="row" style={{ '--gap': '4px', justifyContent: 'flex-end' }}>
                        <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setForm({ initial: c })} aria-label={tx('Edit {0}', {
                          0: c.name
                        })}>{tx('Edit')}</Button>
                        <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDel(c)} aria-label={tx('Delete {0}', {
                          0: c.name
                        })} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Pager pagination={data?.pagination} onChange={setPage} />
      <ClinicForm open={!!form} initial={form?.initial} onClose={() => setForm(null)} onSaved={refresh} />
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title={tx('Delete {0}?', {
        0: del?.name
      })} confirmLabel={tx('Delete clinic')}
        description={del?.doctors ? tx(del.doctors === 1 ? '1 doctor practises here, so it can’t be deleted until they move to another clinic.' : '{0} doctors practise here, so it can’t be deleted until they move to another clinic.', { 0: del.doctors }) : tx('This clinic will be removed from the list doctors can choose from.')}
        onConfirm={async () => { await deleteClinic(del.id); toast.success(tx('Clinic deleted')); refresh(); }} />
    </div>
  );
}
