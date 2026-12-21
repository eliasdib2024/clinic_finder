import { tx } from '../../lib/i18n';
import { useParams } from 'react-router-dom';
import { ArrowLeft, CalendarCheck, CalendarClock, FileText, Stethoscope, AlertTriangle, Mail, Phone, HeartPulse, User } from 'lucide-react';
import { Avatar, Badge, Button, ErrorState, Skeleton, StatusBadge, EmptyState } from '../../components/ui';
import { getPatientProfile } from '../../services/adminService';
import { useAsync, useDocumentTitle } from '../../hooks';
import { formatDate, formatTime } from '../../lib/dates';
import { formatLebanesePhone } from '../../lib/validators';

// Admin → Users → a patient: the account, the health profile and the history of visits and prescriptions.
const ACCOUNT_TONE = { active: 'teal', suspended: 'rose', deactivated: 'slate' };
const LANGUAGES = { en: 'English', fr: 'French', ar: 'Arabic' };
const age = (dob) => (dob ? Math.floor((Date.now() - new Date(dob)) / (365.25 * 86400000)) : null);
const day = (iso) => formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric' });

function Row({ label, children }) {
  return <><dt>{tx(label)}</dt><dd>{children ?? <span className="muted">{tx('Not provided')}</span>}</dd></>;
}

export default function AdminPatientProfile() {
  const { id } = useParams();
  const { data, loading, error, reload } = useAsync(() => getPatientProfile(id), [id]);
  useDocumentTitle(data ? data.user.name : tx('Patient'));
  const back = <Button to="/admin/users" variant="ghost" size="sm" icon={ArrowLeft}>{tx('All users')}</Button>;

  if (error) return <div className="stack">{back}<ErrorState error={error} onRetry={reload} /></div>;
  if (loading || !data) return <div className="stack">{back}<div className="panel panel-pad stack"><Skeleton h={60} /><Skeleton h={140} /><Skeleton h={200} /></div></div>;

  const { user: u, stats, appointments, prescriptions } = data;
  const p = u.patient || {};
  const kpis = [
    { icon: CalendarCheck, tone: 'tone-teal', value: stats.appointments, label: 'Appointments', sub: stats.upcoming ? tx('{0} upcoming', { 0: stats.upcoming }) : null },
    { icon: CalendarClock, tone: 'tone-blue', value: stats.byStatus.completed ?? 0, label: 'Completed visits' },
    { icon: AlertTriangle, tone: 'tone-amber', value: (stats.byStatus['no-show'] ?? 0) + stats.lateCancellations, label: 'No-shows and late cancellations' },
    { icon: FileText, tone: 'tone-rose', value: stats.prescriptions, label: 'Prescriptions', sub: tx(stats.doctors === 1 ? '{0} doctor seen' : '{0} doctors seen', { 0: stats.doctors }) },
  ];

  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div>{back}</div>

      <section className="panel panel-pad row wrap between" style={{ '--gap': '16px' }}>
        <div className="row" style={{ '--gap': '14px' }}>
          <Avatar name={u.name} size={56} />
          <div>
            <h1 style={{ fontSize: 22, margin: 0 }}>{u.name}</h1>
            <div className="row wrap small muted" style={{ '--gap': '14px', marginTop: 4 }}>
              <span className="row" style={{ '--gap': '6px' }}><Mail size={14} aria-hidden />{u.email}</span>
              {u.phone && <span className="row" style={{ '--gap': '6px' }}><Phone size={14} aria-hidden /><bdi dir="ltr">{formatLebanesePhone(u.phone)}</bdi></span>}
            </div>
          </div>
        </div>
        <div className="row wrap" style={{ '--gap': '8px' }}>
          <Badge tone={ACCOUNT_TONE[u.status]} dot>{tx(u.status[0].toUpperCase() + u.status.slice(1))}</Badge>
          <Badge tone={u.emailVerified ? 'teal' : 'amber'}>{u.emailVerified ? tx('Email verified') : tx('Email not verified')}</Badge>
        </div>
        {u.status !== 'active' && u.statusReason && <p className="small" style={{ width: '100%', margin: 0 }}><strong>{tx('Reason:')}</strong> {u.statusReason}</p>}
      </section>

      <div className="grid grid-4" style={{ '--gap': '14px' }}>
        {kpis.map(({ icon: Icon, tone, value, label, sub }) => (
          <div key={label} className="panel kpi">
            <div className="kpi-top"><span className={`kpi-ic ${tone}`}><Icon aria-hidden /></span>{sub && <span className="tiny muted">{sub}</span>}</div>
            <div><div className="kpi-value">{value}</div><div className="kpi-label">{tx(label)}</div></div>
          </div>
        ))}
      </div>

      <div className="grid grid-2">
        <section className="panel panel-pad stack" aria-label={tx('Personal details')}>
          <h2 className="row" style={{ fontSize: 16, '--gap': '8px' }}><User size={18} aria-hidden />{tx('Personal details')}</h2>
          <dl className="kv">
            <Row label="Gender">{u.gender ? tx(u.gender.name) : null}</Row>
            <Row label="Date of birth">{p.dob ? `${day(p.dob)} · ${tx('{0} years', { 0: age(p.dob) })}` : null}</Row>
            <Row label="Location">{p.city ? `${tx(p.city.name)}${p.governorate ? `, ${tx(p.governorate.name)}` : ''}` : null}</Row>
            <Row label="Language">{tx(LANGUAGES[u.language] || u.language)}</Row>
            <Row label="Emergency contact">{p.emergencyContact || null}</Row>
            <Row label="Member since">{day(u.createdAt.slice(0, 10))}</Row>
            <Row label="Health profile">{['done', 'completed'].includes(p.onboarding) ? tx('Completed') : tx('Not completed yet')}</Row>
          </dl>
        </section>
        <section className="panel panel-pad stack" aria-label={tx('Health profile')}>
          <h2 className="row" style={{ fontSize: 16, '--gap': '8px' }}><HeartPulse size={18} aria-hidden />{tx('Health profile')}</h2>
          <dl className="kv">
            <Row label="Blood type">{p.bloodType?.name || null}</Row>
            <Row label="Allergies">{p.allergies?.length
              ? <span className="chips">{p.allergies.map((a) => <Badge key={a} tone="rose">{tx(a)}</Badge>)}</span>
              : p.noKnownAllergies ? tx('No known allergies') : null}</Row>
            <Row label="Insurance">{p.insurance?.name ? `${tx(p.insurance.name)}${p.insuranceNumber ? ` · ${p.insuranceNumber}` : ''}` : null}</Row>
          </dl>
        </section>
      </div>

      <section className="panel panel-flush" aria-label={tx('Appointments')}>
        <h2 className="row" style={{ fontSize: 16, padding: '16px 20px 12px', '--gap': '8px' }}><CalendarCheck size={18} aria-hidden />{tx('Appointments')}
          {stats.appointments > appointments.length && <span className="tiny muted">{tx('latest {0}', { 0: appointments.length })}</span>}</h2>
        {appointments.length ? (
          <div className="table-wrap">
            <table className="table responsive">
              <thead><tr><th>{tx('Date')}</th><th>{tx('Doctor')}</th><th>{tx('Type')}</th><th>{tx('Status')}</th></tr></thead>
              <tbody>
                {appointments.map((a) => (
                  <tr key={a.id}>
                    <td className="cell-main nowrap">{day(a.date)} · {formatTime(a.time)}</td>
                    <td data-label={tx('Doctor')}><span className="row" style={{ '--gap': '8px' }}><Stethoscope size={14} aria-hidden /><span>{a.doctor.name}{a.doctor.specialty && <span className="tiny muted" style={{ display: 'block' }}>{tx(a.doctor.specialty)}</span>}</span></span></td>
                    <td data-label={tx('Type')}>{a.type === 'video' ? tx('Video') : tx('In person')}</td>
                    <td data-label={tx('Status')}><span className="row wrap" style={{ '--gap': '6px' }}><StatusBadge status={a.status} />{a.lateCancellation && <Badge tone="amber">{tx('Late cancellation')}</Badge>}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={CalendarCheck} title={tx('No appointments yet')} />}
      </section>

      <section className="panel panel-flush" aria-label={tx('Prescriptions')}>
        <h2 className="row" style={{ fontSize: 16, padding: '16px 20px 12px', '--gap': '8px' }}><FileText size={18} aria-hidden />{tx('Prescriptions')}</h2>
        {prescriptions.length ? (
          <div className="table-wrap">
            <table className="table responsive">
              <thead><tr><th>{tx('Code')}</th><th>{tx('Date')}</th><th>{tx('Doctor')}</th><th>{tx('Diagnosis')}</th><th>{tx('Medications')}</th></tr></thead>
              <tbody>
                {prescriptions.map((rx) => (
                  <tr key={rx.id}>
                    <td className="cell-main"><code>{rx.code}</code></td>
                    <td data-label={tx('Date')} className="nowrap">{day(rx.date)}</td>
                    <td data-label={tx('Doctor')}>{rx.doctor}</td>
                    <td data-label={tx('Diagnosis')}><bdi>{rx.diagnosis}</bdi></td>
                    <td data-label={tx('Medications')} className="tnum">{rx.medications}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={FileText} title={tx('No prescriptions yet')} />}
      </section>
    </div>
  );
}
