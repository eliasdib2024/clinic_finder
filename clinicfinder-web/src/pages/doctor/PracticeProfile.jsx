import { LIMITS } from '../../lib/limits';
import { tx } from '../../lib/i18n';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Trash2, Save, Undo2, ShieldCheck, ShieldAlert, Send, ExternalLink, Building2, Home, Search, LocateFixed, MapPin, MapPinOff } from 'lucide-react';
import { Avatar, Badge, Button, ChipSelect, ConfirmDialog, Field, Input, Select, Switch, Textarea, Skeleton, ErrorState, VerificationBadge, Segmented, Modal } from '../../components/ui';
import { useAsync, useDebounce, useDocumentTitle, useUnsavedGuard } from '../../hooks';
import { searchClinics, knownClinic } from '../../services/catalogService';
import { getMyDoctorProfile, updateMyDoctorProfile, resubmitVerification } from '../../services/doctorService';
import { useCatalog } from '../../context/CatalogContext';
import { useToast } from '../../context/ToastContext';
import { fee as vFee, lebanesePhone } from '../../lib/validators';
import { timeAgo } from '../../lib/dates';
import { getCurrentPosition, inLebanon } from '../../lib/geo';

// The map (Leaflet) is only downloaded when the doctor reaches this section
const LeafletMap = lazy(() => import('../../components/shared/LeafletMap'));
const MapBox = (props) => <Suspense fallback={<Skeleton h={props.height ?? 260} r={16} />}><LeafletMap {...props} /></Suspense>;

/**
 * The clinic picker. There are several hundred real clinics, so they are NOT all loaded: each search asks the
 * API for one page (GET /lookups/clinics?q=…), and the clinic already chosen stays in the list.
 */
function ClinicPicker({ value, chosen, onChange, error }) {
  const [q, setQ] = useState('');
  const query = useDebounce(q, 300);
  const [page, setPage] = useState({ items: [], total: null, loading: true, failed: false });
  useEffect(() => {
    let live = true;
    setPage((p) => ({ ...p, loading: true, failed: false }));
    searchClinics({ q: query, pageSize: 30 })
      .then((r) => { if (live) setPage({ items: r.items, total: r.total, loading: false, failed: false }); })
      .catch(() => { if (live) setPage((p) => ({ ...p, loading: false, failed: true })); });
    return () => { live = false; };
  }, [query]);
  const options = useMemo(() => {
    const list = chosen && !page.items.some((c) => c.id === chosen.id) ? [chosen, ...page.items] : page.items;
    return list.map((c) => ({ value: c.id, label: `${c.name} — ${tx(c.city)}` }));
  }, [page.items, chosen]);
  const hint = page.failed ? tx('Could not load the clinics. Try again.')
    : page.total == null ? tx('Loading…')
      : page.total > page.items.length ? tx('Showing {0} of {1} clinics: type a name or a town to narrow the list.', { 0: page.items.length, 1: page.total })
        : tx('{0} clinics found.', { 0: page.total });
  return (
    <>
      <Field label={tx('Find your clinic')} hint={hint}>
        <Input icon={Search} value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={tx('Type a name or a town')} />
      </Field>
      <Field label={tx('Clinic')} error={error} hint={tx('Location is taken from the clinic.')}>
        <Select value={value} onChange={(e) => onChange(e.target.value)} placeholder={tx('Select')} options={options} />
      </Field>
    </>
  );
}

const pick = (d) => ({
  bio: d.bio || '', fee: String(d.fee), experience: String(d.experience), languages: [...d.languages], insurances: [...d.insurances],
  videoConsult: !!d.videoConsult, mode: d.clinicId ? 'listed' : 'own', clinicId: d.clinicId || '', practice: { name: d.practice?.name || '', address: d.practice?.address || '', phone: d.practice?.phone || '' },
  governorate: d.governorate, city: d.city, pin: d.pin || null, education: (d.education || []).map((e) => ({ ...e, year: e.year ? String(e.year) : '' })),
});

export default function PracticeProfile() {
  const { governorates: GOVERNORATES, citiesOf } = useCatalog();   // governorates and cities from the database (Admin → Places)
  useDocumentTitle(tx('Practice profile'));
  const navigate = useNavigate();
  const toast = useToast();
  const { languages, insurers } = useCatalog();
  const [picked, setPicked] = useState(null);   // the clinic chosen in the picker (its details: name, map pin)
  const { data, loading, error, reload, setData } = useAsync(() => getMyDoctorProfile(), []);
  const [form, setForm] = useState(null);
  const [initial, setInitial] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [resubmit, setResubmit] = useState(false);
  const [resub, setResub] = useState({ licenseNumber: '', note: '' });

  useEffect(() => { if (data) { const f = pick(data); setForm(f); setInitial(JSON.stringify(f)); setResub({ licenseNumber: data.licenseNumber, note: '' }); } }, [data]);
  const dirty = form && JSON.stringify(form) !== initial;
  const guard = useUnsavedGuard(dirty && !busy, navigate);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !form) return <div className="stack"><Skeleton h={40} w={300} /><Skeleton h={500} r={22} /></div>;

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };
  const setPractice = (k, v) => { setForm((f) => ({ ...f, practice: { ...f.practice, [k]: v } })); setErrors((e) => ({ ...e, [`practice.${k}`]: '' })); };
  const ownPractice = form.mode === 'own';
  const chosenClinic = (picked?.id === form.clinicId ? picked : null) ?? knownClinic(form.clinicId);
  const pinHere = async () => {
    try {
      const p = await getCurrentPosition();
      if (!inLebanon(p)) { toast.error(tx('This position is outside Lebanon')); return; }
      set('pin', { latitude: p.latitude, longitude: p.longitude });
    } catch (e) {
      toast.error(tx('Your position could not be found'), { body: tx(e.code === 'denied' ? 'Allow location access in your browser, or tap the map where your practice is.' : 'Tap the map where your practice is instead.') });
    }
  };

  const save = async () => {
    const errs = {};
    if (vFee(form.fee)) errs.fee = vFee(form.fee);
    const years = Number(form.experience);
    if (form.experience === '' || !Number.isInteger(years) || years < 0 || years > 60) errs.experience = tx('Enter years of experience between 0 and 60.');
    if ((form.bio || '').length > 1200) errs.bio = tx('Keep your biography under 1,200 characters.');
    if (!form.languages.length) errs.languages = tx('Select at least one language.');
    if (!ownPractice && !form.clinicId) errs.clinicId = tx('Select a listed clinic.');
    if (ownPractice) {
      if (!form.practice.name.trim()) errs['practice.name'] = tx('Practice name is required.');
      if (!form.practice.address.trim()) errs['practice.address'] = tx('Address is required.');
      if (form.practice.phone && lebanesePhone(form.practice.phone)) errs['practice.phone'] = lebanesePhone(form.practice.phone);
      if (!citiesOf(form.governorate).includes(form.city)) errs.city = tx('Choose a city.');
    }
    const thisYear = new Date().getFullYear();
    form.education.forEach((e, i) => {
      if (!e.degree.trim() || !e.institution.trim()) errs[`edu${i}`] = tx('Degree and institution are required.');
      else if (!/^\d{4}$/.test(String(e.year)) || Number(e.year) < 1950 || Number(e.year) > thisYear) errs[`edu${i}`] = tx('Enter a valid year.');
    });
    setErrors(errs);
    if (Object.keys(errs).length) { toast.error(tx('Check the highlighted fields')); return; }
    setBusy(true);
    try {
      const { mode: _mode, ...rest } = form;   // eslint-disable-line no-unused-vars
      const patch = { ...rest, clinicId: ownPractice ? null : form.clinicId, education: form.education.map((e) => ({ ...e, year: e.year ? Number(e.year) : null })) };
      if (!ownPractice) { delete patch.governorate; delete patch.city; }
      const d = await updateMyDoctorProfile(patch);
      setData(d);
      toast.success(tx('Profile saved'), { body: d.verification.status === 'approved' ? tx('Patients see the update right away.') : tx('Your changes are saved.') });
    } catch (e) { setErrors(e.fields || {}); toast.error(tx('Not saved'), { body: e.message }); } finally { setBusy(false); }
  };

  const doResubmit = async () => {
    try {
      const d = await resubmitVerification(resub);
      setData(d);
      toast.success(tx('Application re-submitted'), { body: tx('An administrator will review it again.') });
    } catch (e) {
      toast.error(tx('Not saved'), { body: e.fields?.licenseNumber || e.message });
      throw e;   // keeps the dialog open
    }
  };

  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>{tx('Practice profile')}</h1><p>{tx('What patients see on your public page and in search results.')}</p></div>
        {data.verification.status === 'approved' && <Button to={`/doctors/${data.id}`} target="_blank" variant="secondary" icon={ExternalLink}>{tx('View public page')}</Button>}
      </div>

      <section className={`banner ${data.verification.status === 'approved' ? 'success' : data.verification.status === 'rejected' ? 'danger' : 'warning'}`} aria-label={tx('Verification status')}>
        {data.verification.status === 'approved' ? <ShieldCheck aria-hidden /> : <ShieldAlert aria-hidden />}
        <div className="grow">
          <div className="row wrap" style={{ '--gap': '8px', marginBottom: 2 }}><strong style={{ margin: 0 }}>{tx('Verification')}</strong><VerificationBadge status={data.verification.status} />{data.verification.resubmitted && data.verification.status === 'pending' && <Badge tone="blue">{tx('Re-submitted')}</Badge>}</div>
          {data.verification.status === 'approved' && <>{tx('License {0} verified. Your profile is visible to patients.', { 0: data.licenseNumber })}</>}
          {data.verification.status === 'pending' && <>{tx('Submitted {0}. License no. {1} is being checked against the Order of Physicians registry.', { 0: timeAgo(data.verification.submittedAt), 1: data.licenseNumber })}</>}
          {data.verification.status === 'rejected' && <><div><strong style={{ display: 'inline' }}>{tx('Reason:')}{' '}</strong>{tx(data.verification.reason)}</div><Button size="sm" icon={Send} style={{ marginTop: 10 }} onClick={() => setResubmit(true)}>{tx('Review and re-submit')}</Button></>}
        </div>
      </section>

      <div className="split">
        <div className="stack" style={{ '--gap': '20px' }}>
          <section className="panel panel-pad stack" aria-labelledby="ab-h">
            <h2 id="ab-h" style={{ fontSize: 16 }}>{tx('About you')}</h2>
            {/* Identity is read-only here: the name is edited in Settings only, and doctors have no picture. */}
            <div className="identity-row">
              <Avatar name={data.name} size={64} square />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="strong" style={{ fontSize: 17 }}>{data.name}</div>
                <div className="small muted">{tx(data.specialty)}</div>
                <Link to="/doctor/settings" className="tiny">{tx('Change your name in Settings')}</Link>
              </div>
            </div>
            <Field label={tx('Years of experience')} error={errors.experience}><Input type="number" min={0} max={60} value={form.experience} onChange={(e) => set('experience', e.target.value)} style={{ maxWidth: 160 }} /></Field>
            <Field label={tx('Biography')} error={errors.bio} hint={tx(
              '{0}/1200 — your approach, conditions you treat, what patients can expect.',
              {
                0: form.bio.length
              }
            )}><Textarea value={form.bio} onChange={(e) => set('bio', e.target.value)} rows={5} maxLength={LIMITS.bio} /></Field>
          </section>

          <section className="panel panel-pad stack" aria-labelledby="cl-h">
            <h2 id="cl-h" style={{ fontSize: 16 }}>{tx('Where you practise')}</h2>
            <Segmented label={tx('Practice type')} value={ownPractice ? 'own' : 'listed'} onChange={(v) => set('mode', v)}
              options={[{ value: 'listed', label: 'Listed clinic', icon: Building2 }, { value: 'own', label: 'Own practice', icon: Home }]} />
            {!ownPractice ? (
              <>
                <ClinicPicker value={form.clinicId} chosen={chosenClinic} onChange={(v) => { set('clinicId', v); setPicked(knownClinic(v)); }} error={errors.clinicId} />
                {chosenClinic?.location && (
                  <div className="practice-map">
                    <MapBox markers={[{ id: chosenClinic.id, position: chosenClinic.location, kind: 'clinic', title: chosenClinic.name, subtitle: chosenClinic.address }]}
                      selectedId={chosenClinic.id} height={220} zoom={15} label={tx('Clinic location')} />
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="grid grid-2" style={{ '--gap': '14px' }}>
                  <Field label={tx('Practice name')} error={errors['practice.name']} required><Input value={form.practice.name} maxLength={LIMITS.practiceName.max} onChange={(e) => setPractice('name', e.target.value)} /></Field>
                  <Field label={tx('Phone')} error={errors['practice.phone']}><Input type="tel" value={form.practice.phone} onChange={(e) => setPractice('phone', e.target.value)} placeholder="01 234 567" /></Field>
                </div>
                <Field label={tx('Street address')} error={errors['practice.address']} required><Input value={form.practice.address} maxLength={LIMITS.practiceAddress.max} onChange={(e) => setPractice('address', e.target.value)} placeholder={tx('Street, building, floor')} /></Field>
                <div className="grid grid-2" style={{ '--gap': '14px' }}>
                  <Field label={tx('Governorate')}><Select value={form.governorate} onChange={(e) => setForm((f) => ({ ...f, governorate: e.target.value, city: '' }))} options={GOVERNORATES} /></Field>
                  <Field label={tx('City')} error={tx(errors.city)}><Select value={tx(form.city)} onChange={(e) => set('city', e.target.value)} placeholder={tx('Select')} options={citiesOf(form.governorate)} /></Field>
                </div>
                <div className="stack" style={{ '--gap': '8px' }}>
                  <div className="row between wrap" style={{ '--gap': '8px' }}>
                    <div>
                      <div className="strong small">{tx('Location on the map')}</div>
                      <div className="tiny muted">{form.pin ? tx('Patients nearby see your practice when they search by distance in Find a doctor. Drag the pin to adjust it.') : tx('Tap the map where your practice is, so patients nearby can find you.')}</div>
                    </div>
                    <div className="row" style={{ '--gap': '6px' }}>
                      <Button size="sm" variant="secondary" icon={LocateFixed} onClick={pinHere}>{tx('I’m at my practice')}</Button>
                      {form.pin && <Button size="sm" variant="ghost" icon={MapPinOff} onClick={() => set('pin', null)}>{tx('Remove pin')}</Button>}
                    </div>
                  </div>
                  <MapBox picker value={form.pin} onChange={(p) => (inLebanon(p) ? set('pin', p) : toast.error(tx('This position is outside Lebanon')))} height={280} zoom={16} label={tx('Practice location')} />
                  {!form.pin && <div className="banner warning small"><MapPin aria-hidden /><div>{tx('Without a pin, your practice is placed at the town centre in distance searches.')}</div></div>}
                </div>
              </>
            )}
          </section>

          <section className="panel panel-pad stack" aria-labelledby="ed-h">
            <div className="row between"><h2 id="ed-h" style={{ fontSize: 16 }}>{tx('Education & training')}</h2><Button size="sm" variant="ghost" icon={Plus} onClick={() => set('education', [...form.education, { degree: '', institution: '', year: '' }])}>{tx('Add')}</Button></div>
            {form.education.length === 0 && <p className="small muted">{tx('Add your medical degree and specialty training.')}</p>}
            {form.education.map((e, i) => (
              <div key={i} className="stack" style={{ '--gap': '4px' }}>
                <div className="edu-row">
                  <Input aria-label={tx('Degree {0}', {
                    0: i + 1
                  })} value={e.degree} maxLength={LIMITS.degree.max} placeholder={tx('Degree')} onChange={(ev) => set('education', form.education.map((x, j) => (j === i ? { ...x, degree: ev.target.value } : x)))} />
                  <Input aria-label={tx('Institution {0}', {
                    0: i + 1
                  })} value={e.institution} maxLength={LIMITS.institution.max} placeholder={tx('Institution')} onChange={(ev) => set('education', form.education.map((x, j) => (j === i ? { ...x, institution: ev.target.value } : x)))} />
                  <Input aria-label={tx('Year {0}', {
                    0: i + 1
                  })} value={e.year} placeholder={tx('Year')} inputMode="numeric" maxLength={4} onChange={(ev) => set('education', form.education.map((x, j) => (j === i ? { ...x, year: ev.target.value } : x)))} />
                  <Button variant="ghost" icon={Trash2} aria-label={tx('Remove education {0}', {
                    0: i + 1
                  })} onClick={() => set('education', form.education.filter((_, j) => j !== i))} />
                </div>
                {errors[`edu${i}`] && <span className="field-error">{errors[`edu${i}`]}</span>}
              </div>
            ))}
            {errors.education && <span className="field-error" role="alert">{errors.education}</span>}
          </section>
        </div>

        <div className="stack" style={{ '--gap': '20px' }}>
          <section className="panel panel-pad stack" aria-labelledby="fee-h">
            <h2 id="fee-h" style={{ fontSize: 16 }}>{tx('Consultation')}</h2>
            <Field label={tx('Fee (USD)')} error={errors.fee} required><Input type="number" min={0} max={1000} value={form.fee} onChange={(e) => set('fee', e.target.value)} /></Field>
            <Switch label={tx('Video consultations')} description={tx('Let patients book remote visits.')} checked={form.videoConsult} onChange={(c) => set('videoConsult', c)} />
          </section>
          <section className="panel panel-pad stack" aria-labelledby="lg-h">
            <h2 id="lg-h" style={{ fontSize: 16 }}>{tx('Languages spoken')}</h2>
            <ChipSelect label={tx('Languages')} options={languages} value={form.languages} onChange={(v) => set('languages', v)} />
            {errors.languages && <span className="field-error" role="alert">{errors.languages}</span>}
          </section>
          <section className="panel panel-pad stack" aria-labelledby="in-h">
            <h2 id="in-h" style={{ fontSize: 16 }}>{tx('Accepted insurance')}</h2>
            <ChipSelect label={tx('Insurance')} options={insurers} value={form.insurances} onChange={(v) => set('insurances', v)} />
            <span className="tiny muted">{tx('Patients filtering by “only my insurance” will find you.')}</span>
            {errors.insurances && <span className="field-error" role="alert">{errors.insurances}</span>}
          </section>
          <section className="panel panel-pad stack small">
            <h2 style={{ fontSize: 16 }}>{tx('License')}</h2>
            <dl className="kv"><dt>{tx('Order of Physicians')}</dt><dd>{data.licenseNumber}</dd><dt>{tx('Specialty')}</dt><dd>{tx(data.specialty)}</dd></dl>
            <span className="tiny muted">{tx('Contact support to change your specialty or license number.')}</span>
          </section>
        </div>
      </div>

      {dirty && (
        <div className="unsaved-bar" role="status">
          <span className="row" style={{ '--gap': '10px' }}><Badge tone="amber">{tx('Unsaved')}</Badge>{tx('You have unsaved changes.')}</span>
          <div className="row" style={{ '--gap': '8px' }}>
            <Button variant="secondary" size="sm" icon={Undo2} onClick={() => { setForm(JSON.parse(initial)); setErrors({}); }} disabled={busy}>{tx('Discard')}</Button>
            <Button size="sm" icon={Save} onClick={save} loading={busy}>{tx('Save changes')}</Button>
          </div>
        </div>
      )}
      <ConfirmDialog open={!!guard.pending} onClose={guard.cancel} onConfirm={async () => guard.confirm()} title={tx('Leave without saving?')} confirmLabel={tx('Leave page')} description={tx('Your profile changes will be lost.')} />
      <Modal open={resubmit} onClose={() => setResubmit(false)} title={tx('Re-submit for verification')} description={tx('Correct your details and add a note for the reviewer.')}
        footer={<><Button variant="secondary" onClick={() => setResubmit(false)}>{tx('Cancel')}</Button><Button icon={Send} onClick={async () => { try { await doResubmit(); setResubmit(false); } catch (e) { toast.error(tx('Not submitted'), { body: e.message }); } }}>{tx('Re-submit')}</Button></>}>
        <div className="stack">
          <div className="banner danger"><ShieldAlert aria-hidden /><div><strong>{tx('Previous decision')}</strong>{tx(data.verification.reason)}</div></div>
          <Field label={tx('Order of Physicians license number')} required><Input value={resub.licenseNumber} onChange={(e) => setResub((r) => ({ ...r, licenseNumber: e.target.value }))} inputMode="numeric" maxLength={6} data-autofocus /></Field>
          <Field label={tx('Note to the reviewer')} hint={tx('Optional')}><Textarea value={resub.note} maxLength={LIMITS.verificationNote} onChange={(e) => setResub((r) => ({ ...r, note: e.target.value }))} rows={3} placeholder={tx('e.g. Corrected a typo in my license number.')} /></Field>
        </div>
      </Modal>
    </div>
  );
}
