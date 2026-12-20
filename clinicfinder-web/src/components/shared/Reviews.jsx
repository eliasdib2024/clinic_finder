// Ratings & reviews: star display, star picker, the review form, the summary and the list.
import { tx, getLocale } from '../../lib/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Star, MessageSquareText, Pencil, Trash2, EyeOff, PenLine } from 'lucide-react';
import { Button, Field, Modal, Textarea, EmptyState, ErrorState, SkeletonRows, Badge } from '../ui';
import { useToast } from '../../context/ToastContext';
import { saveReview, deleteReview, publicReviews, myReviews } from '../../services/api/reviewsApi';
import { formatDate } from '../../lib/dates';

const LABELS = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };
const average = (n) => new Intl.NumberFormat(getLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);

/** ★★★★☆ – value may be a decimal (4.3 → 4 full stars + a 30 % star) */
export function Stars({ value = 0, size = 16, label }) {
  return (
    <span className="stars" role="img" aria-label={label ?? tx('{0} out of 5 stars', { 0: average(value) })} style={{ '--star': `${size}px` }}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className="star" aria-hidden>
            <Star className="star-bg" />
            <span className="star-fill" style={{ width: `${fill * 100}%` }}><Star /></span>
          </span>
        );
      })}
    </span>
  );
}

/** Accessible 1–5 picker (radio group: click, or arrow keys) */
export function StarInput({ value, onChange, invalid }) {
  const [hover, setHover] = useState(0);
  const refs = useRef([]);
  const shown = hover || value || 0;
  const onKey = (e) => {
    const rtl = document.documentElement.dir === 'rtl' ? -1 : 1;   // in Arabic the stars run right to left
    const next = { ArrowRight: rtl, ArrowLeft: -rtl, ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!next) return;
    e.preventDefault();
    const v = Math.min(5, Math.max(1, (value || 0) + next));
    onChange(v); refs.current[v - 1]?.focus();
  };
  return (
    <div className="star-input-wrap">
      <div className={`star-input${invalid ? ' is-invalid' : ''}`} role="radiogroup" aria-label={tx('Your rating')} onMouseLeave={() => setHover(0)} onKeyDown={onKey}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} ref={(el) => { refs.current[i - 1] = el; }} type="button" role="radio" aria-checked={value === i}
            tabIndex={value ? (value === i ? 0 : -1) : (i === 1 ? 0 : -1)} aria-label={tx('{0} out of 5 stars', { 0: i }) + ` – ${tx(LABELS[i])}`}
            className={i <= shown ? 'on' : ''} onMouseEnter={() => setHover(i)} onClick={() => onChange(i)}>
            <Star aria-hidden />
          </button>
        ))}
      </div>
      <span className="star-input-label" aria-hidden>{shown ? tx(LABELS[shown]) : tx('Tap a star')}</span>
    </div>
  );
}

/** Write / edit / delete my review of a doctor. doctor: { apiId, name } */
export function ReviewModal({ open, onClose, doctor, existing, onSaved }) {
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    if (open) { setRating(existing?.rating ?? 0); setComment(existing?.comment ?? ''); setErrors({}); setConfirmDelete(false); }
  }, [open, existing]);

  const save = async () => {
    if (!rating) { setErrors({ rating: tx('Choose a rating from 1 to 5 stars.') }); return; }
    setBusy(true);
    try {
      const res = await saveReview(doctor.apiId, { rating, comment });
      toast.success(res.created ? tx('Thank you for your review') : tx('Review updated'), { body: tx('It helps other patients choose the right doctor.') });
      onSaved?.(res); onClose();
    } catch (e) { setErrors(e.fields || { form: e.message }); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { const res = await deleteReview(doctor.apiId); toast.info(tx('Review deleted')); onSaved?.(res); onClose(); }
    catch (e) { setErrors({ form: e.message }); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={existing ? tx('Edit your review') : tx('Rate your visit')}
      description={doctor ? tx('How was your experience with {0}?', { 0: doctor.name }) : undefined}
      footer={confirmDelete ? (
        <><Button variant="secondary" onClick={() => setConfirmDelete(false)} disabled={busy}>{tx('Keep my review')}</Button><Button variant="danger" loading={busy} onClick={remove}>{tx('Delete review')}</Button></>
      ) : (
        <>
          {existing && <Button variant="ghost" icon={Trash2} onClick={() => setConfirmDelete(true)} disabled={busy} style={{ marginInlineEnd: 'auto' }}>{tx('Delete')}</Button>}
          <Button variant="secondary" onClick={onClose} disabled={busy}>{tx('Cancel')}</Button>
          <Button loading={busy} onClick={save}>{existing ? tx('Save changes') : tx('Publish review')}</Button>
        </>
      )}>
      {confirmDelete ? (
        <p>{tx('Your rating will be removed from {0}’s score. You can write a new one later.', { 0: doctor?.name })}</p>
      ) : (
        <div className="stack" style={{ '--gap': '16px' }}>
          <Field label={tx('Your rating')} error={errors.rating} required><StarInput value={rating} onChange={(v) => { setRating(v); setErrors({}); }} invalid={!!errors.rating} /></Field>
          <Field label={tx('Your review')} error={errors.comment} hint={tx('{0}/1000 · Optional. Be respectful; do not share medical or personal details.', { 0: comment.length })}>
            <Textarea value={comment} onChange={(e) => { setComment(e.target.value); setErrors({}); }} rows={4} maxLength={1000}
              placeholder={tx('Was the doctor attentive? Was the wait reasonable? Would you recommend them?')} />
          </Field>
          <p className="tiny muted">{tx('Your review is public with your first name and last initial only.')}</p>
          {existing?.hidden && <div className="banner warning small"><EyeOff aria-hidden /><div>{tx('An administrator hid this review: {0}', { 0: existing.hiddenReason || '' })}</div></div>}
          {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        </div>
      )}
    </Modal>
  );
}

/** Average, number of reviews and the 5→1 bars */
export function ReviewSummary({ summary }) {
  if (!summary) return null;
  const max = Math.max(1, ...Object.values(summary.distribution));
  return (
    <div className="review-summary">
      <div className="rs-score">
        <strong>{summary.count ? average(summary.average) : '–'}</strong>
        <Stars value={summary.average} size={18} />
        <span className="small muted">{tx(summary.count === 1 ? '1 review' : '{0} reviews', { 0: summary.count })}</span>
      </div>
      <ul className="rs-bars" aria-label={tx('Ratings breakdown')}>
        {[5, 4, 3, 2, 1].map((n) => (
          <li key={n}>
            <span className="tiny">{n}<Star size={11} aria-hidden /></span>
            <span className="rs-bar" aria-hidden><span style={{ width: `${(summary.distribution[n] / max) * 100}%` }} /></span>
            <span className="tiny muted tnum" aria-label={tx('{0} reviews with {1} stars', { 0: summary.distribution[n], 1: n })}>{summary.distribution[n]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReviewItem({ r, showHidden }) {
  return (
    <article className={`reviews-entry${r.hidden ? ' is-hidden' : ''}`}>
      <div className="row between wrap" style={{ '--gap': '8px' }}>
        <div className="row" style={{ '--gap': '10px' }}>
          <Stars value={r.rating} size={14} />
          <strong className="small">{r.author}</strong>
          {showHidden && r.hidden && <Badge tone="amber" icon={EyeOff}>{tx('Hidden by an administrator')}</Badge>}
        </div>
        <span className="tiny muted">{formatDate(r.createdAt.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}{r.edited ? ` · ${tx('edited')}` : ''}</span>
      </div>
      {r.comment ? <p className="reviews-text">{r.comment}</p> : <p className="tiny muted" style={{ margin: '6px 0 0' }}>{tx('Rated without a comment.')}</p>}
      {showHidden && r.hidden && r.hiddenReason && <p className="tiny muted" style={{ margin: '4px 0 0' }}>{tx('Reason:')} {r.hiddenReason}</p>}
    </article>
  );
}

/**
 * The "Reviews" section of a doctor's public profile.
 * apiDoctorId: database id · canReview: the signed-in user is a patient · onChanged: the doctor's score changed
 */
export function DoctorReviews({ apiDoctorId, doctorName, isPatient, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [pageNo, setPageNo] = useState(1);
  const [mine, setMine] = useState(null);       // { review?, eligible }
  const [open, setOpen] = useState(false);

  const load = useCallback(async (p = 1) => {
    setError(null);
    try {
      const res = await publicReviews(apiDoctorId, { page: p, pageSize: 5 });
      setData((d) => (p === 1 || !d ? res : { ...res, items: [...d.items, ...res.items] }));
      setPageNo(p);
    } catch (e) { setError(e); }
  }, [apiDoctorId]);
  const loadMine = useCallback(async () => {
    if (!isPatient) { setMine(null); return; }
    try {
      const r = await myReviews();
      setMine({ review: r.items.find((x) => x.doctor?.id === apiDoctorId) || null, eligible: r.reviewable.includes(apiDoctorId) });
    } catch { setMine(null); }
  }, [isPatient, apiDoctorId]);
  useEffect(() => { load(1); loadMine(); }, [load, loadMine]);

  return (
    <section className="panel panel-pad stack" aria-labelledby="rev-h" id="reviews">
      <div className="row between wrap" style={{ '--gap': '10px' }}>
        <h2 id="rev-h" style={{ fontSize: 17 }} className="row"><MessageSquareText size={17} className="muted" aria-hidden style={{ marginInlineEnd: 8 }} />{tx('Patient reviews')}</h2>
        {mine?.eligible && <Button size="sm" variant={mine.review ? 'secondary' : 'primary'} icon={mine.review ? Pencil : PenLine} onClick={() => setOpen(true)}>{mine.review ? tx('Edit your review') : tx('Write a review')}</Button>}
      </div>
      {error ? <ErrorState error={error} onRetry={() => load(1)} /> : !data ? <SkeletonRows rows={3} /> : data.summary.count === 0 ? (
        <EmptyState icon={Star} title={tx('No reviews yet')}>{isPatient && !mine?.eligible
          ? tx('Patients can rate {0} after a completed visit.', { 0: doctorName })
          : tx('Reviews come from patients after a completed visit, so every rating is from a real patient.')}</EmptyState>
      ) : (
        <>
          <ReviewSummary summary={data.summary} />
          <div className="reviews-feed">{data.items.map((r) => <ReviewItem key={r.id} r={r} />)}</div>
          {pageNo < data.pages && <Button variant="secondary" size="sm" onClick={() => load(pageNo + 1)} style={{ alignSelf: 'center' }}>{tx('Show more reviews')}</Button>}
          <p className="tiny muted">{tx('Only patients with a completed visit can leave a review.')}</p>
        </>
      )}
      <ReviewModal open={open} onClose={() => setOpen(false)} doctor={{ apiId: apiDoctorId, name: doctorName }} existing={mine?.review}
        onSaved={() => { load(1); loadMine(); onChanged?.(); }} />
    </section>
  );
}
