import { tx } from '../../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CalendarDays, Info, CalendarRange, Search } from 'lucide-react';
import { Avatar, Badge, Button, EmptyState, ErrorState, Input, Pager, SkeletonRows, StatusBadge, Tabs } from '../../components/ui';
import { DateBlock, AppointmentMeta, StatusNote, AppointmentDetail } from '../../components/shared/AppointmentBits';
import { useAppointmentActions } from '../../components/shared/useAppointmentActions';
import { useAsync, useDebounce, useDocumentTitle } from '../../hooks';
import { listMyAppointments } from '../../services/appointmentService';
import { addDays, todayISO, formatDate, relativeDay } from '../../lib/dates';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled / declined' },
  { id: 'no-show', label: 'No-show' },
];
// Tab → the statuses the API filters on
const TAB_STATUS = { all: undefined, pending: 'pending', confirmed: 'confirmed', completed: 'completed', cancelled: ['cancelled', 'declined'], 'no-show': 'no-show' };
const tabCount = (counts, id) => (id === 'all' ? counts.all : id === 'cancelled' ? counts.byStatus.cancelled + counts.byStatus.declined : counts.byStatus[id]);

export default function DoctorAppointments() {
  useDocumentTitle(tx('Appointments'));
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'all';
  const date = params.get('date') || '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [q, setQ] = useState('');
  const dq = useDebounce(q, 300);
  const [detail, setDetail] = useState(null);
  // Search, the status tab, the date, the order and the page are all handled by the API.
  // On one day, or for pending / confirmed visits: soonest first. Otherwise: coming visits first, then past ones.
  const soonestFirst = date || tab === 'pending' || tab === 'confirmed';
  const { data, loading, error, reload } = useAsync(() => listMyAppointments({
    scope: 'all', status: TAB_STATUS[tab], date: date || undefined, q: dq,
    sortBy: soonestFirst ? 'date' : 'upcomingFirst', order: soonestFirst ? 'asc' : undefined, page, pageSize: 20,
  }), [tab, date, dq, page]);
  const { buttons, dialogs } = useAppointmentActions(() => reload());

  // Changing the tab, the date or the search goes back to the first page
  const setParam = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); if (k !== 'page') n.delete('page'); setParams(n, { replace: true }); };
  const firstSearch = useRef(true);
  useEffect(() => { if (firstSearch.current) { firstSearch.current = false; return; } if (params.get('page')) setParam('page', ''); /* eslint-disable-next-line */ }, [dq]);
  const items = data?.items ?? [];

  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>{tx('Appointments')}</h1><p>{tx('Confirm requests, record outcomes and keep your day on track.')}</p></div>
      </div>
      <div className="row between wrap" style={{ '--gap': '12px' }}>
        <div className="date-stepper" role="group" aria-label={tx('Choose date')}>
          <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => setParam('date', addDays(date || todayISO(), -1))} aria-label={tx('Previous day')}><ChevronLeft /></button>
          <input type="date" value={date} onChange={(e) => setParam('date', e.target.value)} aria-label={tx('Date')} />
          <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => setParam('date', addDays(date || todayISO(), 1))} aria-label={tx('Next day')}><ChevronRight /></button>
        </div>
        <div className="row wrap" style={{ '--gap': '8px' }}>
          <Button size="sm" variant={date === todayISO() ? 'soft' : 'secondary'} icon={CalendarDays} onClick={() => setParam('date', todayISO())}>{tx('Today')}</Button>
          <Button size="sm" variant={!date ? 'soft' : 'secondary'} icon={CalendarRange} onClick={() => setParam('date', '')}>{tx('All dates')}</Button>
          <div style={{ width: 240 }}><Input icon={Search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search patient or reason')} aria-label={tx('Search appointments')} /></div>
        </div>
      </div>
      {date && <p className="small muted" style={{ marginTop: -8 }}>{tx('Showing {0} ({1})', { 0: formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' }), 1: relativeDay(date) })}</p>}
      <Tabs label={tx('Status')} value={tab} onChange={(t) => setParam('tab', t === 'all' ? '' : t)} tabs={TABS.map((t) => ({ ...t, count: data ? tabCount(data.counts, t.id) : undefined }))} />
      <section className="panel panel-flush" aria-live="polite" style={{ opacity: loading && data ? 0.6 : 1, transition: 'opacity .2s' }}>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <div style={{ padding: 20 }}><SkeletonRows rows={5} /></div> : items.length === 0 ? (
          <EmptyState icon={CalendarDays} title={tx('No appointments here')}>{date ? tx(
            'Nothing on this date for the selected status. Try another day or “All dates”.'
          ) : tx('Appointments matching this status will appear here.')}</EmptyState>
        ) : items.map((a) => (
          <article key={a.id} className="appt-card">
            <DateBlock date={a.date} />
            <div style={{ minWidth: 0 }}>
              <div className="row wrap" style={{ '--gap': '10px' }}>
                <Avatar name={a.patient.name} size={28} />
                <strong>{a.patient.name}</strong>
                <StatusBadge status={a.status} />
                {a.patient.allergies?.length > 0 && <Badge tone="rose">{tx('Allergies:')}{' '}{a.patient.allergies.map((x) => tx(x)).join(', ')}</Badge>}
              </div>
              <div className="small muted" style={{ marginTop: 4 }}>{tx(a.reason)}</div>
              <AppointmentMeta a={a} who="patient" />
              <StatusNote a={a} />
            </div>
            <div className="appt-actions">
              {buttons(a)}
              <Button variant="ghost" size="sm" icon={Info} onClick={() => setDetail(a)}>{tx('Details')}</Button>
            </div>
          </article>
        ))}
      </section>
      <Pager pagination={data?.pagination} onChange={(n) => setParam('page', n === 1 ? '' : String(n))} />
      {dialogs}
      <AppointmentDetail a={detail} open={!!detail} onClose={() => setDetail(null)} who="patient" />
    </div>
  );
}
