import { tx } from '../../lib/i18n';
import { Home, Search } from 'lucide-react';
import { Button } from '../ui/Button';
import { PulseLine } from '../ui/misc';
import { useAuth, homeFor } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks';

/** Is this error "the thing does not exist"? A 404 from the API, or an id in the page address that is not valid. */
export const isNotFound = (error) => error?.status === 404
  || (error?.status === 422 && /_INVALID_PATH_PARAMETER$/.test(error?.code ?? ''))
  || error?.code === 'NOT_FOUND';

/**
 * The 404 screen: an unknown address (the router's catch-all route) and a page whose record does not exist
 * (a deleted doctor, a prescription id that is not there…) both show it, with the status code on screen.
 */
export function NotFoundView({ title, body }) {
  useDocumentTitle(`404 · ${tx('Page not found')}`);
  const { user } = useAuth() ?? {};
  return (
    <div className="not-found" role="alert" aria-labelledby="not-found-title" data-status="404">
      <div style={{ maxWidth: 520 }}>
        <div className="big" aria-hidden>404</div>
        <PulseLine width={520} height={50} />
        <p className="small muted" style={{ marginTop: 8 }}>{tx('Error 404 – Not found')}</p>
        <h1 id="not-found-title" style={{ fontSize: 26, marginTop: 6 }}>{title ?? tx('We couldn’t find that page')}</h1>
        <p className="muted" style={{ marginTop: 8 }}>{body ?? tx('The link may be outdated, or the page has moved.')}</p>
        <div className="row wrap" style={{ justifyContent: 'center', marginTop: 22 }}>
          <Button to={user ? homeFor(user.role) : '/'} icon={Home}>{user ? tx('Go to my dashboard') : tx('Go to home page')}</Button>
          <Button to="/find" variant="secondary" icon={Search}>{tx('Find a doctor')}</Button>
        </div>
      </div>
    </div>
  );
}
