import { NotFoundView } from '../../components/shared/NotFoundView';

// Every address the website does not know (the router's catch-all route): the 404 screen
export default function NotFound() {
  return <NotFoundView />;
}
