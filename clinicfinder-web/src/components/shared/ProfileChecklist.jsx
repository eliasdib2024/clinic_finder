// "Complete your profile" card: what is still missing after sign-up, with a link to each place to fill it in.
// Shown on the dashboard and on the pages where those details are entered. Hidden once nothing is missing.
import { tx } from '../../lib/i18n';
import { useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Circle, Sparkles, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { missingItems, onProfileChange } from '../../lib/profileCompletion';

export function ProfileChecklist() {
  const { user, refresh } = useAuth();
  const { pathname, search } = useLocation();
  const [params] = useSearchParams();
  useEffect(() => onProfileChange(() => { refresh().catch(() => {}); }), [refresh]);

  const completion = user?.profileCompletion;
  const missing = missingItems(user);
  if (!completion || !missing.length) return null;

  const welcome = params.get('welcome') === '1';
  const here = (link) => { const [p, q] = link.split('?'); return p === pathname && (!q || search.includes(q)); };
  const pct = Math.round((completion.done / completion.total) * 100);
  return (
    <section className="panel profile-checklist no-print" aria-labelledby="pc-h">
      <div className="pc-head">
        <div className="pc-icon"><Sparkles aria-hidden /></div>
        <div className="grow">
          <h2 id="pc-h">{welcome ? tx('Welcome! Let’s finish your profile') : tx('Complete your profile')}</h2>
          <p className="small muted">{user.role === 'doctor'
            ? tx('Patients trust complete profiles, and they can only find you once they know where and when you work.')
            : tx('Doctors see these details before your visit, so they can care for you faster.')}</p>
        </div>
        <div className="pc-progress" aria-label={tx('{0} of {1} done', { 0: completion.done, 1: completion.total })}>
          <strong>{pct}%</strong><span className="tiny muted">{tx('{0} of {1} done', { 0: completion.done, 1: completion.total })}</span>
        </div>
      </div>
      <div className="pc-bar" aria-hidden><span style={{ width: `${pct}%` }} /></div>
      <ul className="pc-items">
        {missing.map((m) => (
          <li key={m.key} className={here(m.link) ? 'is-here' : ''}>
            <Circle aria-hidden />
            {here(m.link)
              ? <span>{tx(m.label)} <span className="tiny muted">· {tx('on this page')}</span></span>
              : <Link to={m.link}>{tx(m.label)}<ArrowRight size={14} aria-hidden /></Link>}
          </li>
        ))}
        {completion.done > 0 && <li className="is-done"><CheckCircle2 aria-hidden /><span className="muted">{tx(completion.done === 1 ? '1 detail done' : '{0} details done', { 0: completion.done })}</span></li>}
      </ul>
    </section>
  );
}
