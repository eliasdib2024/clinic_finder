// The doctor's reviews: score, breakdown and every review (including those an administrator hid).
import { tx } from '../../lib/i18n';
import { useState } from 'react';
import { Star } from 'lucide-react';
import { Button, EmptyState, ErrorState, SkeletonRows } from '../../components/ui';
import { ReviewSummary, ReviewItem } from '../../components/shared/Reviews';
import { useAsync, useDocumentTitle } from '../../hooks';
import { receivedReviews } from '../../services/api/reviewsApi';
import { isApiConfigured } from '../../services/http';

export default function DoctorReviews() {
  useDocumentTitle(tx('Reviews'));
  const [pageNo, setPageNo] = useState(1);
  const { data, loading, error, reload } = useAsync(() => (isApiConfigured() ? receivedReviews({ page: pageNo, pageSize: 20 }) : Promise.resolve(null)), [pageNo]);
  return (
    <div className="stack" style={{ '--gap': '20px' }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>{tx('Reviews')}</h1><p>{tx('What your patients say after their visits. Your score is the average of the visible reviews.')}</p></div>
      </div>
      {!isApiConfigured() ? <div className="panel"><EmptyState icon={Star} title={tx('Reviews need the ClinicFinder server')} /></div>
        : error ? <ErrorState error={error} onRetry={reload} />
        : loading && !data ? <div className="panel panel-pad"><SkeletonRows rows={4} /></div>
        : data.summary.count === 0 && data.total === 0 ? (
          <div className="panel"><EmptyState icon={Star} title={tx('No reviews yet')}>{tx('Patients can rate you after a visit you marked as completed. They get a reminder when you do.')}</EmptyState></div>
        ) : (
          <>
            <section className="panel panel-pad"><ReviewSummary summary={data.summary} /></section>
            <section className="panel panel-pad reviews-feed" aria-label={tx('Reviews')}>
              {data.items.map((r) => <ReviewItem key={r.id} r={r} showHidden />)}
            </section>
            {data.pages > 1 && (
              <div className="row" style={{ justifyContent: 'center', '--gap': '10px' }}>
                <Button variant="secondary" size="sm" disabled={pageNo <= 1} onClick={() => setPageNo((p) => p - 1)}>{tx('Previous')}</Button>
                <span className="small muted">{tx('Page {0} of {1}', { 0: pageNo, 1: data.pages })}</span>
                <Button variant="secondary" size="sm" disabled={pageNo >= data.pages} onClick={() => setPageNo((p) => p + 1)}>{tx('Next')}</Button>
              </div>
            )}
          </>
        )}
    </div>
  );
}
