import { HttpError } from '../errors/http-error.js';
import { resourceOf } from '../errors/resources.js';
import { logger } from '../loggers/logger.js';

const TITLES = {
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict',
  405: 'Method Not Allowed', 413: 'Content Too Large', 415: 'Unsupported Media Type', 422: 'Unprocessable Content', 429: 'Too Many Requests', 500: 'Internal Server Error',
  502: 'Bad Gateway', 503: 'Service Unavailable',
};

// Database errors that are the caller's fault get a proper 4xx instead of a 500 – with a code of the
// resource being changed (CLINIC_DUPLICATE, USER_NOT_FOUND…). The database's own wording, table and
// constraint names are never sent.
function fromPrisma(err, prefix) {
  if (err?.code === 'P2002') {
    const fields = [].concat(err.meta?.target ?? err.meta?.driverAdapterError?.cause?.constraint?.fields ?? []);
    return new HttpError(409, `${prefix}_DUPLICATE`, 'This value is already in use.', fields.map((f) => ({ field: String(f), message: 'Already in use.' })));
  }
  if (err?.code === 'P2025') return new HttpError(404, `${prefix}_NOT_FOUND`, 'Record not found');
  if (err?.code === 'P2003') return new HttpError(409, `${prefix}_IN_USE`, 'This record is still referenced by other data.');
  return null;
}

// Every database connection busy for 5 s (pool timeout), or the database unreachable for a moment
// (restarting, being resized):
// a temporary 503 "busy" with Retry-After, not a 500.
const DB_BUSY = /timeout exceeded when trying to connect|Connection terminated|ECONNREFUSED|too many clients|remaining connection slots/i;
// Prisma: P1001 database unreachable, P1002/P1008 timed out, P1017 connection closed,
// P2024 no free connection in the pool, P2037 too many connections.
const DB_BUSY_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2037']);
function fromOverload(err) {
  if (DB_BUSY_CODES.has(err?.code)) return new HttpError(503, 'SERVER_BUSY', 'ClinicFinder is very busy right now. Please try again in a few seconds.');
  const text = `${err?.message ?? ''} ${err?.cause?.message ?? ''} ${err?.meta?.driverAdapterError?.cause?.originalMessage ?? ''}`;
  if (DB_BUSY.test(text)) return new HttpError(503, 'SERVER_BUSY', 'ClinicFinder is very busy right now. Please try again in a few seconds.');
  return null;
}

// Errors of the JSON body parser (express.json)
function fromBodyParser(err) {
  if (err?.type === 'entity.parse.failed') return new HttpError(400, 'REQUEST_BODY_INVALID_JSON', 'The request body is not valid JSON.');
  if (err?.type === 'entity.too.large') return new HttpError(413, 'REQUEST_BODY_TOO_LARGE', 'The request body is too large.');
  if (err?.type === 'encoding.unsupported' || err?.type === 'charset.unsupported') {
    return new HttpError(415, 'REQUEST_BODY_UNSUPPORTED_ENCODING', 'The request body must be UTF-8 encoded JSON.');
  }
  if (err?.type === 'request.aborted' || err?.type === 'request.size.invalid') return new HttpError(400, 'REQUEST_BODY_INCOMPLETE', 'The request body was incomplete.');
  return null;
}

// One JSON shape for every error (Content-Type application/problem+json):
//   success: false
//   error:   { code, message, details }   ← what the frontend reads
//   RFC 9457 "problem details" members (type, title, status, detail, instance), plus errors and requestId
// details / errors: the field errors [{ in, field, message }], or null. Nothing internal is ever included:
// no stack trace, no database message, no SQL, no file names.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const { prefix, failure } = resourceOf(req);
  const known = err instanceof HttpError ? err : (fromBodyParser(err) ?? fromPrisma(err, prefix) ?? fromOverload(err));
  const status = known?.status ?? 500;
  const code = known?.code ?? `${prefix}_INTERNAL_ERROR`;
  const message = status >= 500 && !known ? failure : known.message;
  const details = known?.errors?.length ? known.errors : null;

  if (!known) logger.error({ err, requestId: req.id, code }, 'unhandled error');
  else if (code === 'SERVER_BUSY') logger.warn({ requestId: req.id, code }, 'busy: request refused');
  else if (status >= 500) logger.error({ err, requestId: req.id, code }, 'server error');

  res.set('Cache-Control', 'no-store');   // an error is never kept in a cache
  if (status === 503 && !res.get('Retry-After')) res.set('Retry-After', '5');
  res.status(status).type('application/problem+json').json({
    success: false,
    error: { code, message, details },
    type: 'about:blank',
    title: TITLES[status] ?? 'Error',
    status,
    code,
    detail: message,
    instance: req.originalUrl,
    ...(details && { errors: details }),
    requestId: req.id,
  });
}
