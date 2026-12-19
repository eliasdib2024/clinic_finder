import { tx } from '../../lib/i18n';
import { lazy, Suspense, useEffect, useState } from 'react';
import { MapPinned, Plus, Pencil, Trash2, Check, X, MapPin, Info } from 'lucide-react';
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, Select, Skeleton, SkeletonRows } from '../../components/ui';
import { listPlaces, createGovernorate, renameGovernorate, deleteGovernorate, createCity, updateCity, deleteCity } from '../../services/adminService';
import { isApiConfigured } from '../../services/http';
import { useAsync, useDocumentTitle } from '../../hooks';
import { useToast } from '../../context/ToastContext';
import { useCatalog } from '../../context/CatalogContext';
import { inLebanon } from '../../lib/geo';

const LeafletMap = lazy(() => import('../../components/shared/LeafletMap'));

// Admin → Places: the governorates and their cities used by every location field and filter.
// A city's town centre is where distance searches start when a patient picks that city.
const usageText = (u) => [
  u.doctors && tx(u.doctors === 1 ? '{0} doctor' : '{0} doctors', { 0: u.doctors }),
  u.clinics && tx(u.clinics === 1 ? '{0} clinic' : '{0} clinics', { 0: u.clinics }),
  u.patients && tx(u.patients === 1 ? '{0} patient' : '{0} patients', { 0: u.patients }),
].filter(Boolean).join(' · ');
const inUse = (u) => u.doctors + u.clinics + u.patients > 0;

/** Add or edit a city: name, governorate, and its town centre on the map */
function CityForm({ open, city, governorates, governorateId, onClose, onSaved }) {
  const toast = useToast();
  const [v, setV] = useState({ name: '', governorateId: '', location: null });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) { setV({ name: city?.name ?? '', governorateId: String(city?.governorateId ?? governorateId ?? ''), location: city?.location ?? null }); setErrors({}); }
  }, [open, city, governorateId]);

  const save = async () => {
    const e = {};
    if (v.name.trim().length < 2) e.name = tx('Enter a name (2+ characters).');
    if (!v.location) e.location = tx('Place the town centre on the map.');
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const saved = city
        ? await updateCity(city.id, { name: v.name, location: v.location, governorateId: Number(v.governorateId) })
        : await createCity(Number(v.governorateId), { name: v.name, location: v.location });
      toast.success(city ? tx('Saved') : tx('{0} added', { 0: saved.name }), { body: tx('It now appears in every location field and filter.') });
      onSaved();
      onClose();
    } catch (err) {
      setErrors(err.fields ? { ...err.fields, name: err.fields.name } : { form: err.message });
    } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={city ? tx('Edit {0}', { 0: city.name }) : tx('Add a city')} size="lg"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>{tx('Cancel')}</Button><Button icon={Check} loading={busy} onClick={save}>{city ? tx('Save') : tx('Add city')}</Button></>}>
      <div className="stack">
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <div className="grid grid-2" style={{ '--gap': '12px' }}>
          <Field label={tx('City name')} error={errors.name} required>
            <Input value={v.name} onChange={(e) => { setV((x) => ({ ...x, name: e.target.value })); setErrors({}); }} placeholder={tx('e.g. Jbeil')} maxLength={100} data-autofocus />
          </Field>
          <Field label={tx('Governorate')} required>
            <Select value={v.governorateId} onChange={(e) => setV((x) => ({ ...x, governorateId: e.target.value }))}
              options={governorates.map((g) => ({ value: String(g.id), label: tx(g.name) }))} disabled={!city} />
          </Field>
        </div>
        <Field label={tx('Town centre')} error={errors.location} hint={tx('Tap the map or drag the pin. Distance searches start here when a patient picks this city.')} required>
          <Suspense fallback={<Skeleton h={300} r={16} />}>
            <LeafletMap picker value={v.location} height={300} zoom={14} label={tx('Town centre')}
              onChange={(p) => { if (inLebanon(p)) { setV((x) => ({ ...x, location: p })); setErrors({}); } else toast.error(tx('This position is outside Lebanon')); }} />
          </Suspense>
        </Field>
        {v.location && <p className="tiny muted" style={{ margin: 0 }}>{v.location.latitude.toFixed(5)}, {v.location.longitude.toFixed(5)}</p>}
      </div>
    </Modal>
  );
}

export default function AdminPlaces() {
  useDocumentTitle(tx('Places'));
  const toast = useToast();
  const { reload: reloadCatalog } = useCatalog();
  const { data, loading, error, reload } = useAsync(() => listPlaces(), []);
  const [selected, setSelected] = useState(null);
  const [newGov, setNewGov] = useState('');
  const [govErr, setGovErr] = useState('');
  const [rename, setRename] = useState(null);   // { id, name }
  const [renameErr, setRenameErr] = useState('');
  const [cityForm, setCityForm] = useState(null);   // { city } | { city: null }
  const [del, setDel] = useState(null);   // { kind: 'governorate' | 'city', item }
  const readOnly = !isApiConfigured();
  const refresh = async () => { await reload(); await reloadCatalog().catch(() => {}); };

  const govs = data || [];
  const gov = govs.find((g) => g.id === selected) || govs[0];

  const addGov = async (e) => {
    e.preventDefault();
    try { const g = await createGovernorate(newGov); toast.success(tx('{0} added', { 0: g.name })); setNewGov(''); setGovErr(''); await refresh(); setSelected(g.id); }
    catch (err) { setGovErr(err.fields?.name || err.message); }
  };
  const saveRename = async () => {
    try { await renameGovernorate(rename.id, rename.name); toast.success(tx('Saved')); setRename(null); setRenameErr(''); refresh(); }
    catch (err) { setRenameErr(err.fields?.name || err.message); }
  };

  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div className="page-head" style={{ marginBottom: 0 }}><div><h1>{tx('Places')}</h1><p>{tx('Governorates and cities used by sign-up, profiles, clinics and the search filters.')}</p></div></div>
      {readOnly && <div className="banner"><Info aria-hidden /><div>{tx('Demo mode: places can be viewed here; adding, renaming and deleting need the ClinicFinder server.')}</div></div>}
      {error ? <ErrorState error={error} onRetry={reload} /> : (
        <div className="split" style={{ gridTemplateColumns: '320px minmax(0, 1fr)' }}>
          <aside className="stack" style={{ '--gap': '16px' }}>
            <section className="panel panel-flush" aria-label={tx('Governorates')}>
              <h2 style={{ fontSize: 15, padding: '14px 18px 6px' }}>{tx('Governorates')}</h2>
              {loading ? <div style={{ padding: 18 }}><SkeletonRows rows={6} /></div> : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {govs.map((g) => (
                    <li key={g.id} style={{ borderTop: '1px solid var(--mist)' }}>
                      {rename?.id === g.id ? (
                        <div className="stack" style={{ padding: '10px 14px', '--gap': '6px' }}>
                          <div className="row" style={{ '--gap': '6px' }}>
                            <div className="grow"><Input value={rename.name} onChange={(e) => { setRename((r) => ({ ...r, name: e.target.value })); setRenameErr(''); }} aria-label={tx('Name')} autoFocus maxLength={50}
                              onKeyDown={(e) => { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') setRename(null); }} /></div>
                            <Button size="sm" icon={Check} onClick={saveRename} aria-label={tx('Save')} />
                            <Button size="sm" variant="ghost" icon={X} onClick={() => { setRename(null); setRenameErr(''); }} aria-label={tx('Cancel')} />
                          </div>
                          {renameErr && <span className="field-error" role="alert">{renameErr}</span>}
                        </div>
                      ) : (
                        <div className={`row place-row ${gov?.id === g.id ? 'is-selected' : ''}`} style={{ '--gap': '6px', padding: '8px 10px 8px 18px' }}>
                          <button type="button" className="grow place-pick" onClick={() => setSelected(g.id)} aria-current={gov?.id === g.id ? 'true' : undefined}>
                            <span className="strong">{tx(g.name)}</span>
                            <span className="tiny muted" style={{ display: 'block' }}>{tx(g.cities.length === 1 ? '{0} city' : '{0} cities', { 0: g.cities.length })}{inUse(g.usage) ? ` · ${usageText(g.usage)}` : ''}</span>
                          </button>
                          {!readOnly && <>
                            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setRename({ id: g.id, name: g.name })} aria-label={tx('Rename {0}', { 0: g.name })} />
                            <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDel({ kind: 'governorate', item: g })} aria-label={tx('Delete {0}', { 0: g.name })} />
                          </>}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {!readOnly && (
              <form className="panel panel-pad stack" onSubmit={addGov} noValidate>
                <h2 style={{ fontSize: 15 }}>{tx('Add a governorate')}</h2>
                <Input value={newGov} onChange={(e) => { setNewGov(e.target.value); setGovErr(''); }} placeholder={tx('Governorate name')} aria-label={tx('Governorate name')} maxLength={50} aria-invalid={govErr ? 'true' : undefined} />
                {govErr && <span className="field-error" role="alert">{govErr}</span>}
                <Button type="submit" icon={Plus} disabled={newGov.trim().length < 2}>{tx('Add governorate')}</Button>
              </form>
            )}
          </aside>

          <section className="panel panel-flush" aria-label={gov ? tx('Cities of {0}', { 0: gov.name }) : tx('Cities')}>
            <div className="row between wrap" style={{ padding: '14px 18px 8px' }}>
              <h2 style={{ fontSize: 15 }}>{gov ? tx('Cities of {0}', { 0: tx(gov.name) }) : tx('Cities')}</h2>
              {gov && !readOnly && <Button size="sm" icon={Plus} onClick={() => setCityForm({ city: null })}>{tx('Add city')}</Button>}
            </div>
            {loading ? <div style={{ padding: 18 }}><SkeletonRows rows={6} /></div> : !gov ? <EmptyState icon={MapPinned} title={tx('No governorates yet')} /> : gov.cities.length === 0 ? (
              <EmptyState icon={MapPin} title={tx('No cities in this governorate yet')}>{tx('Add the towns where doctors, clinics and patients are.')}</EmptyState>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {gov.cities.map((c) => (
                  <li key={c.id} className="row wrap" style={{ padding: '10px 18px', borderTop: '1px solid var(--mist)', '--gap': '10px' }}>
                    <MapPin size={16} aria-hidden className="muted" />
                    <div className="grow">
                      <div className="strong">{tx(c.name)}</div>
                      <div className="tiny muted">{inUse(c.usage) ? usageText(c.usage) : tx('Not used yet')}{!c.location && !readOnly ? ` · ${tx('no town centre')}` : ''}</div>
                    </div>
                    {inUse(c.usage) && <Badge tone="teal">{tx('In use')}</Badge>}
                    {!readOnly && <>
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setCityForm({ city: c })} aria-label={tx('Edit {0}', { 0: c.name })} />
                      <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDel({ kind: 'city', item: c })} aria-label={tx('Delete {0}', { 0: c.name })} />
                    </>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      <CityForm open={!!cityForm} city={cityForm?.city} governorates={govs} governorateId={gov?.id} onClose={() => setCityForm(null)} onSaved={refresh} />
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} confirmLabel={tx('Delete')}
        title={del ? tx('Delete {0}?', { 0: del.item.name }) : ''}
        description={!del ? '' : del.kind === 'city'
          ? (inUse(del.item.usage) ? tx('{0} use this city. Move them to another city first.', { 0: usageText(del.item.usage) }) : tx('This city is not used anywhere.'))
          : (inUse(del.item.usage) ? tx('Some of its cities are in use ({0}). Move them to another city first.', { 0: usageText(del.item.usage) })
            : tx(del.item.cities.length === 0 ? 'It has no cities.' : del.item.cities.length === 1 ? 'Its city will be deleted with it.' : 'Its {0} cities will be deleted with it.', { 0: del.item.cities.length }))}
        onConfirm={async () => {
          if (del.kind === 'city') await deleteCity(del.item.id); else await deleteGovernorate(del.item.id);
          toast.success(tx('{0} deleted', { 0: del.item.name }));
          if (del.kind === 'governorate') setSelected(null);
          refresh();
        }} />
    </div>
  );
}
