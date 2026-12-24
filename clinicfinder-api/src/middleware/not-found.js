import { HttpError } from '../errors/http-error.js';

// Any route that no router handled → 404 in the same format as every other error
export function notFoundHandler(req, res, next) {
  next(new HttpError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.originalUrl.split('?')[0]} not found`));
}
