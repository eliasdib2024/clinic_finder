import { HttpError } from '../errors/http-error.js';
import { openapi } from '../docs.js';

// The API's own list of routes and their methods, from docs/openapi.yaml (kept in step with the routers:
// npm run lint:api and the tests check it). '/doctors/{id}' → /^\/api\/v1\/doctors\/[^/]+$/
const BASE = '/api/v1';
const ROUTES = Object.entries(openapi.paths).map(([path, ops]) => ({
  pattern: new RegExp(`^${BASE}${path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/]+')}/?$`),
  methods: Object.keys(ops).filter((m) => ['get', 'post', 'put', 'patch', 'delete'].includes(m)).map((m) => m.toUpperCase()),
}));

// Nothing handled the request:
//  • the address exists but not with this method → 405 Method Not Allowed + Allow header (e.g. PUT /auth/me)
//  • the address does not exist → 404, in the same format as every other error
export function notFoundHandler(req, res, next) {
  const path = req.originalUrl.split('?')[0];
  const allowed = [...new Set(ROUTES.filter((r) => r.pattern.test(path)).flatMap((r) => r.methods))];
  if (allowed.length && !allowed.includes(req.method)) {
    const allow = allowed.includes('GET') ? [...allowed, 'HEAD'] : allowed;
    res.set('Allow', allow.join(', '));
    return next(new HttpError(405, 'METHOD_NOT_ALLOWED', `${req.method} is not allowed here. Use ${allowed.join(' or ')}.`));
  }
  next(new HttpError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${path} not found`));
}
