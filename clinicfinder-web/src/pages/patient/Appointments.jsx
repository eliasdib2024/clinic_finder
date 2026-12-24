import { tx } from '../../lib/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, CalendarClock, XCircle, FileText, RotateCw, Info, Search, AlertTriangle, History, Ban, Star, Pencil } from 'lucide-react';
import { Avatar, Button, ConfirmDialog, EmptyState, ErrorState, Pager, SkeletonRows, StatusBadge, Tabs } from '../../components/ui';
import { DateBlock, AppointmentMeta, StatusNote, RescheduleModal, AppointmentDetail, isLate, hoursUntil } from '../../components/shared/AppointmentBits';
import { useAsync, useDocumentTitle } from '../../hooks';
import { listMyAppointments, cancelAppointment } from '../../services/appointmentService';
import { useToast } from '../../context/ToastContext';
import { formatDate, formatTime } from '../../lib/dates';
import { Stars, ReviewModal } from '../../components/shared/Reviews';
import { myReviews } from '../../services/api/reviewsApi';
import { apiIdOfPublicDoctor } from '../../services/api/bridge';

export default function PatientAppointments() {
  useDocumentTitle(tx('My appointments'));
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = ['upcoming', 'past', 'cancelled'].includes(params.get('tab')) ? params.get('tab') : 'upcoming';
  const page = Math.max(1, Number(params.get('page')) || 1);
  // The tab is the API's scope: upcoming visits soonest first, past and cancelled ones latest first (the API's defaults)
  const { data, loading, error, reload } = useAsync(() => listMyAppointments({ scope: tab, page, pageSize: 20 }), [tab, page]);
  const [reschedule, setReschedule] = useState(null);
  const [cancel, setCancel] = useState(null);
  const [detail, setDetail] = useState(null);
  // Ratings: my reviews by doctor (database id), and the visit being rated
  const [reviews, setReviews] = useState({ byDoctor: {}, reviewable: [] });
  const [rating, setRating] = useState(null);   // { apiId, name }
  const loadReviews = useCallback(() => {
    myReviews().then((r) => setReviews({ byDoctor: Object.fromEntries(r.items.map((x) => [x.doctor.id, x])), reviewable: r.reviewable })).catch(() => {});
  }, []);
  useEffect(() => { loadReviews(); }, [loadReviews]);
  // From the "How was your visit?" notification: ?tab=past&rate=<doctor id> opens the form.
  // The visit may not be on this page: then the API is asked for the latest completed visit with that doctor.
  useEffect(() => {
    const id = Number(params.get('rate'));
    if (!id || !data || !reviews.reviewable.includes(id)) return;
    const next = new URLSearchParams(params); next.delete('rate'); setParams(next, { replace: true });
    const onPage = data.items.find((x) => apiIdOfPublicDoctor(x.doctorId) === id);
    if (onPage) { setRating({ apiId: id, name: onPage.doctor.name }); return; }
    listMyAppointments({ doctorId: id, status: 'completed', pageSize: 1 })
      .then((r) => { if (r.items[0]) setRating({ apiId: id, name: r.items[0].doctor.name }); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, reviews.reviewable]);

  const items = data?.items ?? [];
  const counts = data?.counts.byScope;
  const doCancel = async () => {
    const a = await cancelAppointment(cancel.id);
    toast.success(tx('Appointment cancelled'), { body: tx('{0} was notified.', {
      0: a.doctor.name
    }) });
    reload();
  };

  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>{tx('My appointments')}</h1><p>{tx(
          'Reschedule, cancel or book again — changes are shared with your doctor instantly.'
        )}</p></div>
        <Button to="/patient/search" icon={Search}>{tx('Book a new visit')}</Button>
      </div>
      <Tabs label={tx('Appointment lists')} value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} tabs={[
        { id: 'upcoming', label: 'Upcoming', count: counts?.upcoming, icon: CalendarDays },
        { id: 'past', label: 'Past', count: counts?.past, icon: History },
        { id: 'cancelled', label: 'Cancelled', count: counts?.cancelled, icon: Ban },
      ]} />
      <section className="panel panel-flush" aria-live="polite" style={{ opacity: loading && data ? 0.6 : 1, transition: 'opacity .2s' }}>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <div style={{ padding: 20 }}><SkeletonRows rows={4} /></div> : items.length === 0 ? (
          <EmptyState icon={CalendarDays} title={tab === 'upcoming' ? tx('No upcoming appointments') : tab === 'past' ? tx('No past visits yet') : tx('Nothing cancelled')}
            action={tab === 'upcoming' && <Button to="/patient/search" icon={Search}>{tx('Find a doctor')}</Button>}>
            {tab === 'upcoming' ? tx(
              'When you book, your visits appear here with options to reschedule or cancel.'
            ) : tab === 'past' ? tx('Completed visits and their prescriptions will show up here.') : tx('Cancelled and declined bookings are kept here for your records.')}
          </EmptyState>
        ) : items.map((a) => (
          <article key={a.id} className="appt-card">
            <DateBlock date={a.date} />
            <div style={{ minWidth: 0 }}>
              <div className="row wrap" style={{ '--gap': '10px' }}>
                <Avatar name={a.doctor.name} size={28} />
                <Link to={`/patient/doctors/${a.doctorId}`} className="strong" style={{ color: 'var(--ink)' }}>{a.doctor.name}</Link>
                <StatusBadge status={a.status} />
                {a.lateCancellation && <span className="badge tone-amber">{tx('Late cancellation')}</span>}
              </div>
              <div className="small muted" style={{ marginTop: 4 }}>{tx(a.doctor.specialty)} · {tx(a.reason)}</div>
              <AppointmentMeta a={a} />
              {(a.status !== 'confirmed' || a.statusNote?.startsWith('Rescheduled')) && <StatusNote a={a} />}
            </div>
            <div className="appt-actions">
              <Button variant="ghost" size="sm" icon={Info} onClick={() => setDetail(a)}>{tx('Details')}</Button>
              {tab === 'upcoming' && <>
                <Button variant="secondary" size="sm" icon={CalendarClock} onClick={() => setReschedule(a)}>{tx('Reschedule')}</Button>
                <Button variant="danger-soft" size="sm" icon={XCircle} onClick={() => setCancel(a)}>{tx('Cancel')}</Button>
              </>}
              {a.status === 'completed' && (() => {
                const apiId = apiIdOfPublicDoctor(a.doctorId);
                if (!apiId || !reviews.reviewable.includes(apiId)) return null;
                const mine = reviews.byDoctor[apiId];
                return mine
                  ? <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setRating({ apiId, name: a.doctor.name })} aria-label={tx('Edit your review of {0}', { 0: a.doctor.name })}><Stars value={mine.rating} size={13} /></Button>
                  : <Button variant="primary" size="sm" icon={Star} onClick={() => setRating({ apiId, name: a.doctor.name })}>{tx('Rate visit')}</Button>;
              })()}
              {a.prescriptionId && <Button variant="soft" size="sm" icon={FileText} to={`/patient/prescriptions/${a.prescriptionId}`}>{tx('Prescription')}</Button>}
              {tab !== 'upcoming' && <Button variant="secondary" size="sm" icon={RotateCw} to={`/patient/doctors/${a.doctorId}`}>{tx('Book again')}</Button>}
            </div>
          </article>
        ))}
      </section>
      <Pager pagination={data?.pagination} onChange={(n) => setParams({ tab, ...(n > 1 && { page: String(n) }) }, { replace: true })} />

      <RescheduleModal appt={reschedule} open={!!reschedule} onClose={() => setReschedule(null)} onDone={() => reload()} />
      <ConfirmDialog open={!!cancel} onClose={() => setCancel(null)} onConfirm={doCancel} title={tx('Cancel this appointment?')} confirmLabel={tx('Cancel appointment')}
        description={cancel ? tx('{0} · {1} at {2}. The slot will be released to other patients.', {
          0: cancel.doctor.name,
          1: formatDate(cancel.date),
          2: formatTime(cancel.time)
        }) : ''}>
        {cancel && isLate(cancel) && hoursUntil(cancel) > -1 && (
          <div className="banner warning"><AlertTriangle aria-hidden /><div><strong>{tx('Late cancellation')}</strong>{tx(
            'This visit is less than 24 hours away. Some clinics may charge a fee for late cancellations — consider rescheduling instead.'
          )}</div></div>
        )}
      </ConfirmDialog>
      <AppointmentDetail a={detail} open={!!detail} onClose={() => setDetail(null)} who="doctor" />
      <ReviewModal open={!!rating} onClose={() => setRating(null)} doctor={rating} existing={rating ? reviews.byDoctor[rating.apiId] : null} onSaved={loadReviews} />
    </div>
  );
}
