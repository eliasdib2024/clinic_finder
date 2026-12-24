import { LIMITS } from '../../lib/limits';
// Moderation of patients' reviews: hide an abusive one (with a reason) or show it again.
import { tx } from '../../lib/i18n';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, Search, EyeOff, Eye } from 'lucide-react';
import { Button, ConfirmDialog, EmptyState, ErrorState, Input, Segmented, SkeletonRows, Badge } from '../../components/ui';
import { Stars } from '../../components/shared/Reviews';
import { useAsync, useDebounce, useDocumentTitle } from '../../hooks';
import { useToast } from '../../context/ToastContext';
import { adminReviews, setReviewVisibility } from '../../services/api/reviewsApi';
import { formatDate, toISODate } from '../../lib/dates';

export default function AdminReviews() {
  useDocumentTitle(tx('Reviews'));
  const toast = useToast();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const dq = useDebounce(q, 300);
  const [pageNo, setPageNo] = useState(1);
  const [hide, setHide] = useState(null);
  const { data, loading, error, reload } = useAsync(
    () => adminReviews({ hidden: filter === 'all' ? undefined : filter === 'hidden', q: dq.trim() || undefined, page: pageNo }),
    [filter, dq, pageNo],
  );
  const show = async (r) => {
    try { await setReviewVisibility(r.id, { hidden: false }); toast.success(tx('Review visible again')); reload(); }
    catch (e) { toast.error(tx('Not saved'), { body: e.message }); }
  };
  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>{tx('Reviews')}</h1><p>{tx('Patients’ ratings of doctors. Hide a review that is abusive or shares private information: it is no longer shown nor counted.')}</p></div>
      </div>
      <div className="row wrap" style={{ '--gap': '12px' }}>
        <div className="grow" style={{ minWidth: 220, maxWidth: 420 }}>
          <Input icon={Search} type="search" value={q} onChange={(e) => { setQ(e.target.value); setPageNo(1); }} placeholder={tx('Search doctor, patient or text')} aria-label={tx('Search reviews')} />
        </div>
        <Segmented label={tx('Show')} value={filter} onChange={(v) => { setFilter(v); setPageNo(1); }}
          options={[{ value: 'all', label: 'All' }, { value: 'visible', label: 'Visible' }, { value: 'hidden', label: 'Hidden' }]} />
      </div>
      <section className="panel panel-flush">
        {error ? <ErrorState error={error} onRetry={reload} /> : loading && !data ? <div style={{ padding: 20 }}><SkeletonRows rows={4} /></div>
          : data.items.length === 0 ? <EmptyState icon={Star} title={tx('No reviews found')}>{tx('Reviews appear here as soon as patients rate their doctors.')}</EmptyState>
          : (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>{tx('Rating')}</th><th>{tx('Comment')}</th><th>{tx('Doctor')}</th><th>{tx('Patient')}</th><th>{tx('Date')}</th><th /></tr></thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id} className={r.hidden ? 'is-muted' : ''}>
                    <td data-label={tx('Rating')} className="nowrap"><Stars value={r.rating} size={13} /></td>
                    <td data-label={tx('Comment')} style={{ maxWidth: 380 }}>
                      {r.comment ? <span className="small">{r.comment}</span> : <span className="tiny muted">{tx('No comment')}</span>}
                      {r.hidden && <div style={{ marginTop: 4 }}><Badge tone="amber" icon={EyeOff}>{tx('Hidden')}</Badge> <span className="tiny muted">{r.hiddenReason}</span></div>}
                    </td>
                    <td data-label={tx('Doctor')} className="small">{r.doctor.name}<div className="tiny muted">{tx(r.doctor.specialty)}</div></td>
                    <td data-label={tx('Patient')} className="small"><Link to={`/admin/patients/${r.patient.userId}`}>{r.patient.name}</Link></td>
                    <td data-label={tx('Date')} className="tiny muted nowrap">{formatDate(toISODate(new Date(r.createdAt)), { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                    <td data-label="">
                      {r.hidden
                        ? <Button size="sm" variant="secondary" icon={Eye} onClick={() => show(r)}>{tx('Show')}</Button>
                        : <Button size="sm" variant="danger-soft" icon={EyeOff} onClick={() => setHide(r)}>{tx('Hide')}</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
      </section>
      {data?.pages > 1 && (
        <div className="row" style={{ justifyContent: 'center', '--gap': '10px' }}>
          <Button variant="secondary" size="sm" disabled={pageNo <= 1} onClick={() => setPageNo((p) => p - 1)}>{tx('Previous')}</Button>
          <span className="small muted">{tx('Page {0} of {1}', { 0: pageNo, 1: data.pages })}</span>
          <Button variant="secondary" size="sm" disabled={pageNo >= data.pages} onClick={() => setPageNo((p) => p + 1)}>{tx('Next')}</Button>
        </div>
      )}
      <ConfirmDialog open={!!hide} onClose={() => setHide(null)} title={tx('Hide this review?')} confirmLabel={tx('Hide review')}
        description={hide ? tx('It will no longer be shown on {0}’s profile nor counted in their rating. The patient is told why.', { 0: hide.doctor.name }) : ''}
        withReason reasonLabel="Reason" reasonPlaceholder={tx('e.g. Insulting language, or shares a phone number')} minReason={LIMITS.hideReason.min} maxReason={LIMITS.hideReason.max}
        onConfirm={async (reason) => { await setReviewVisibility(hide.id, { hidden: true, reason }); toast.success(tx('Review hidden')); reload(); }} />
    </div>
  );
}
