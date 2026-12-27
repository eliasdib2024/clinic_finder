import { LIMITS } from '../../lib/limits';
import { tx } from '../../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Users, Search, Ban, RotateCcw, Trash2 } from 'lucide-react';
import { Avatar, Badge, Button, ConfirmDialog, EmptyState, ErrorState, Input, Pager, Select, SkeletonRows, Tabs, VerificationBadge } from '../../components/ui';
import { useAsync, useDebounce, useDocumentTitle } from '../../hooks';
import { listUsers, setUserStatus, deleteUser } from '../../services/adminService';
import { useToast } from '../../context/ToastContext';
import { formatDate, toISODate } from '../../lib/dates';
import { formatLebanesePhone } from '../../lib/validators';

const STATUS_TONE = { active: 'teal', suspended: 'rose', deactivated: 'slate' };

// Sort choices → the API's sortBy / order (the database sorts; ties are broken by id so pages never overlap)
const SORTS = {
  'name-asc': { sortBy: 'name', order: 'asc', label: 'Name (A–Z)' },
  'name-desc': { sortBy: 'name', order: 'desc', label: 'Name (Z–A)' },
  newest: { sortBy: 'createdAt', order: 'desc', label: 'Newest first' },
  oldest: { sortBy: 'createdAt', order: 'asc', label: 'Oldest first' },
  'email-asc': { sortBy: 'email', order: 'asc', label: 'Email (A–Z)' },
};
const DEFAULT_SORT = 'name-asc';
const PAGE_SIZE = 10;

export default function AdminUsers() {
  useDocumentTitle(tx('Users'));
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const role = params.get('role') || 'all';
  const status = params.get('status') || 'all';
  const [q, setQ] = useState('');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const sort = SORTS[params.get('sort')] ? params.get('sort') : DEFAULT_SORT;
  const dq = useDebounce(q, 300);
  const [action, setAction] = useState(null);
  // Role, status, search (name, email, phone), sort and page are applied by the API: each page (‹ ›) asks for
  // the next 10 users only – GET /users?page=2&pageSize=10&sortBy=name&order=asc…
  const { sortBy, order } = SORTS[sort];
  const { data, loading, error, reload } = useAsync(
    () => listUsers({ role, status, q: dq, sortBy, order, page, pageSize: PAGE_SIZE }),
    [role, status, dq, sortBy, order, page],
  );
  // Changing a filter goes back to the first page
  const setParam = (k, v) => {
    const n = new URLSearchParams(params);
    if (v && v !== 'all' && !(k === 'page' && v === '1') && !(k === 'sort' && v === DEFAULT_SORT)) n.set(k, v); else n.delete(k);
    if (k !== 'page') n.delete('page');
    setParams(n, { replace: true });
  };
  const firstSearch = useRef(true);
  useEffect(() => { if (firstSearch.current) { firstSearch.current = false; return; } if (params.get('page')) setParam('page', ''); /* eslint-disable-next-line */ }, [dq]);
  const items = data?.items ?? [];

  const apply = async (reason) => {
    const u = action.user;
    const next = action.kind === 'suspend' ? 'suspended' : 'active';
    const res = await setUserStatus(u.id, next, reason);
    toast.success(next === 'suspended' ? tx('{0} suspended', {
      0: u.name
    }) : tx('{0} reactivated', {
      0: u.name
    }), { body: next === 'suspended' ? tx(res.cancelled === 1 ? '1 upcoming booking was cancelled.' : '{0} upcoming bookings were cancelled.', { 0: res.cancelled }) : tx('They can sign in again.') });
    reload();
  };

  const remove = async () => {
    const u = action.user;
    await deleteUser(u.id);
    toast.success(tx('{0} deleted', { 0: u.name }), { body: tx('The account, its bookings and its prescriptions were removed.') });
    reload();
  };

  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div className="page-head" style={{ marginBottom: 0 }}><div><h1>{tx('Users')}</h1><p>{tx('Patients and doctors registered on ClinicFinder.')}</p></div></div>
      <Tabs label={tx('Role')} value={role} onChange={(v) => setParam('role', v)} tabs={[{ id: 'all', label: 'Everyone' }, { id: 'patient', label: 'Patients' }, { id: 'doctor', label: 'Doctors' }]} />
      <div className="row wrap" style={{ '--gap': '10px' }}>
        <div className="grow" style={{ minWidth: 220, maxWidth: 420 }}><Input icon={Search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search name, email or phone')} aria-label={tx('Search users')} /></div>
        <Select aria-label={tx('Status')} value={status} onChange={(e) => setParam('status', e.target.value)} options={[{ value: 'all', label: 'Any status' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'deactivated', label: 'Deactivated' }]} style={{ width: 180 }} />
        <Select aria-label={tx('Sort by')} value={sort} onChange={(e) => setParam('sort', e.target.value)} options={Object.entries(SORTS).map(([value, o]) => ({ value, label: o.label }))} style={{ width: 180 }} />
        {data && <span className="small muted">{tx(data.total === 1 ? '{0} user' : '{0} users', { 0: data.total })}</span>}
      </div>
      <section className="panel panel-flush" aria-live="polite" style={{ opacity: loading && data ? 0.6 : 1, transition: 'opacity .2s' }}>
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <div style={{ padding: 20 }}><SkeletonRows rows={6} /></div> : items.length === 0 ? (
          <EmptyState icon={Users} title={tx('No users match')}>{tx('Try another search or clear the filters.')}</EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table responsive">
              <thead><tr><th>{tx('User')}</th><th>{tx('Role')}</th><th>{tx('Phone')}</th><th>{tx('Status')}</th><th>{tx('Bookings')}</th><th>{tx('Joined')}</th><th><span className="sr-only">{tx('Actions')}</span></th></tr></thead>
              <tbody>
                {items.map((u) => (
                  <tr key={u.id}>
                    <td className="cell-main"><span className="row" style={{ '--gap': '10px' }}><Avatar name={u.name} size={34} /><span>{u.role === 'patient'
                      ? <Link to={`/admin/patients/${u.id}`} className="strong person-link" style={{ display: 'block' }} title={tx('Open {0}’s profile', { 0: u.name })}>{u.name}</Link>
                      : <span className="strong" style={{ display: 'block' }}>{u.name}</span>}<span className="tiny muted">{u.email}</span></span></span></td>
                    <td data-label={tx('Role')}><span className="row wrap" style={{ '--gap': '6px' }}><Badge tone={u.role === 'doctor' ? 'blue' : 'slate'}>{u.role === 'doctor' ? tx('Doctor') : tx('Patient')}</Badge>{u.verification && u.verification !== 'approved' && <VerificationBadge status={u.verification} />}</span>{u.specialty && <div className="tiny muted" style={{ marginTop: 2 }}>{tx(u.specialty)}</div>}</td>
                    <td data-label={tx('Phone')} className="nowrap"><bdi dir="ltr">{formatLebanesePhone(u.phone)}</bdi></td>
                    <td data-label={tx('Status')}><Badge tone={STATUS_TONE[u.status]} dot>{tx(u.status[0].toUpperCase() + u.status.slice(1))}</Badge></td>
                    <td data-label={tx('Bookings')} className="tnum"><span>{u.appointments}{u.upcoming ? <span className="tiny muted"> · {tx('{0} upcoming', { 0: u.upcoming })}</span> : null}</span></td>
                    <td data-label={tx('Joined')} className="nowrap">{formatDate(toISODate(new Date(u.createdAt)), { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                    <td data-label="">
                      <span className="row" style={{ '--gap': '6px', flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                      {u.status === 'active'
                        ? <Button size="sm" variant="danger-soft" icon={Ban} onClick={() => setAction({ kind: 'suspend', user: u })} aria-label={tx('Suspend {0}', {
                        0: u.name
                      })}>{tx('Suspend')}</Button>
                        : <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => setAction({ kind: 'reactivate', user: u })} aria-label={tx('Reactivate {0}', {
                        0: u.name
                      })}>{tx('Reactivate')}</Button>}
                      <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setAction({ kind: 'delete', user: u })} aria-label={tx('Delete {0}', { 0: u.name })} title={tx('Delete account')} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Pager pagination={data?.pagination} onChange={(n) => setParam('page', String(n))} />
      <ConfirmDialog open={action?.kind === 'suspend'} onClose={() => setAction(null)} title={tx('Suspend {0}?', {
        0: action?.user?.name
      })} confirmLabel={tx('Suspend user')}
        description={action?.user ? tx('They’ll be signed out and can’t sign in. {0}', {
          0: action.user.upcoming ? `Their ${action.user.upcoming} upcoming booking${action.user.upcoming > 1 ? 's' : ''} will be cancelled.` : 'They have no upcoming bookings.'
        }) : ''}
        withReason minReason={LIMITS.suspendReason.min} maxReason={LIMITS.suspendReason.max} reasonLabel={tx('Internal reason')} reasonPlaceholder={tx('e.g. Repeated no-shows, reported abuse…')} onConfirm={apply} />
      <ConfirmDialog open={action?.kind === 'reactivate'} onClose={() => setAction(null)} tone="primary" title={tx('Reactivate {0}?', {
        0: action?.user?.name
      })} confirmLabel={tx('Reactivate')}
        description={tx('They can sign in again. Cancelled bookings are not restored.')} onConfirm={() => apply('')} />
      <ConfirmDialog open={action?.kind === 'delete'} onClose={() => setAction(null)} title={tx('Delete {0}?', { 0: action?.user?.name })}
        confirmLabel={tx('Delete for good')} onConfirm={remove}
        description={action?.user ? tx('This permanently deletes the account, its profile, its {0} bookings and its prescriptions. It cannot be undone. To keep the history, suspend the account instead.', { 0: action.user.appointments }) : ''} />
    </div>
  );
}
