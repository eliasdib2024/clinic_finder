// /terms and /privacy – the Terms of Use and the Privacy Policy, in the reader's language.
import { tx } from '../../lib/i18n';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { Printer, FileText, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui';
import { useI18n } from '../../context/I18nContext';
import { useDocumentTitle } from '../../hooks';
import { LEGAL, UPDATED } from '../../lib/legal';
import { formatDate } from '../../lib/dates';
import { SUPPORT_EMAIL, SUPPORT_EMAIL_DISPLAY } from '../../lib/constants';

/** Text with {email} turned into a mailto link */
function Text({ children }) {
  const parts = String(children).split('{email}');
  return parts.map((p, i) => (
    <Fragment key={i}>{p}{i < parts.length - 1 && <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr">{SUPPORT_EMAIL_DISPLAY}</a>}</Fragment>
  ));
}

export default function Legal({ doc }) {
  const { lang } = useI18n();
  const page = LEGAL[doc][lang] || LEGAL[doc].en;
  useDocumentTitle(page.title);
  const other = doc === 'terms' ? { to: '/privacy', label: LEGAL.privacy[lang]?.title || LEGAL.privacy.en.title, icon: ShieldCheck } : { to: '/terms', label: LEGAL.terms[lang]?.title || LEGAL.terms.en.title, icon: FileText };

  return (
    <div className="container legal-page">
      <header className="legal-head">
        <h1 className="display">{page.title}</h1>
        <p className="small muted">{tx('Last updated: {0}', { 0: formatDate(UPDATED, { day: 'numeric', month: 'long', year: 'numeric' }) })}</p>
        <p className="legal-intro">{page.intro}</p>
        <div className="row wrap no-print" style={{ '--gap': '10px' }}>
          <Button variant="secondary" size="sm" icon={Printer} onClick={() => window.print()}>{tx('Print')}</Button>
          <Button variant="ghost" size="sm" icon={other.icon} to={other.to}>{other.label}</Button>
        </div>
      </header>
      <div className="legal-layout">
        <nav className="legal-toc no-print" aria-label={tx('On this page')}>
          <div className="tiny strong muted">{tx('On this page')}</div>
          <ol>{page.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol>
        </nav>
        <article className="legal-body">
          {page.sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`}><span className="legal-num">{i + 1}.</span> {s.title}</h2>
              {s.body.map((b, j) => (b.list
                ? <ul key={j}>{b.list.map((item, k) => <li key={k}><Text>{item}</Text></li>)}</ul>
                : <p key={j}><Text>{b}</Text></p>))}
            </section>
          ))}
          <p className="small muted legal-foot">
            {doc === 'terms' ? tx('See also how we handle your data in the') : tx('See also the rules for using ClinicFinder in the')}{' '}
            <Link to={other.to}>{other.label}</Link>.
          </p>
        </article>
      </div>
    </div>
  );
}
