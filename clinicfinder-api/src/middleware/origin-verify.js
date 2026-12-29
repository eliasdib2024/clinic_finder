// origin-verify.js – on AWS the API is reached ONLY through CloudFront.
//
// CloudFront adds a secret header to every request it forwards (X-Origin-Verify, set as a custom origin header
// in the distribution). The EC2 security group already lets in only CloudFront's addresses; this check also
// refuses another person's CloudFront distribution pointed at this server, which would come from the same
// addresses. Off when ORIGIN_VERIFY_SECRET is not set (local development and tests).
import { timingSafeEqual } from 'node:crypto';
import { config } from '../config/env.js';
import { HttpError } from '../errors/http-error.js';

const expected = config.originVerifySecret ? Buffer.from(config.originVerifySecret) : null;

export function originVerify(req, res, next) {
  if (!expected || req.path === '/health') return next();   // /health: for checks run on the server itself
  const sent = Buffer.from(req.get('X-Origin-Verify') ?? '');
  if (sent.length === expected.length && timingSafeEqual(sent, expected)) return next();
  req.log?.warn({ path: req.originalUrl }, 'request that did not come through CloudFront refused');
  return next(new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Open ClinicFinder from its website address.'));
}
