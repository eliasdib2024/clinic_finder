// overload.js – when a worker is overloaded it says "busy, try again in a few seconds" (503 + Retry-After)
// instead of accepting more work, slowing every visitor down and finally running out of memory.
//
// Two signals, checked for every request:
//  • in flight: requests this worker is handling right now (MAX_IN_FLIGHT);
//  • event-loop delay: how late this worker runs its timers (MAX_EVENT_LOOP_DELAY_MS) – high when the
//    CPU cannot keep up.
// A refusal must cost almost nothing, or refusing would itself keep the server overloaded: the answer is
// prepared once, it is mounted before the request logger, and refusals are logged as one line every 10 s.
// /health is never refused, so the health check sees the process alive.
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { config } from '../config/env.js';
import { logger } from '../loggers/logger.js';

const { maxInFlight, maxEventLoopDelayMs } = config.capacity;

const MESSAGE = 'ClinicFinder is very busy right now. Please try again in a few seconds.';
const BODY = JSON.stringify({
  success: false,
  error: { code: 'SERVER_BUSY', message: MESSAGE, details: null },
  type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'SERVER_BUSY', detail: MESSAGE,
});

let inFlight = 0;
let loopDelayMs = 0;
let refused = 0;

const histogram = monitorEventLoopDelay({ resolution: 20 });
histogram.enable();
setInterval(() => {
  loopDelayMs = histogram.mean / 1e6;   // nanoseconds → ms, over the last second
  histogram.reset();
}, 1000).unref();
setInterval(() => {
  if (refused) logger.warn({ refused, inFlight, eventLoopDelayMs: Math.round(loopDelayMs) }, 'busy: requests refused in the last 10 s');
  refused = 0;
}, 10_000).unref();

export function overloadGuard(req, res, next) {
  if (req.path === '/health') return next();
  if (inFlight >= maxInFlight || loopDelayMs > maxEventLoopDelayMs) {
    refused += 1;
    res.writeHead(503, {
      'Content-Type': 'application/problem+json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '5',
      'X-Request-Id': req.id ?? '',
    });
    return res.end(BODY);
  }
  inFlight += 1;
  let done = false;
  const finish = () => { if (!done) { done = true; inFlight -= 1; } };
  res.on('finish', finish);
  res.on('close', finish);
  return next();
}
