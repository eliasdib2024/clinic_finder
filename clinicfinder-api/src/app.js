// app.js – assembles the application (exported so tests can import it without opening a port)
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { config } from './config/env.js';
import { prisma } from './config/prisma.js';
import { httpLogger } from './loggers/http-logger.js';
import { requestId } from './middleware/request-id.js';
import { notFoundHandler } from './middleware/not-found.js';
import { errorHandler } from './middleware/error-handler.js';
import { csrfProtection } from './middleware/csrf.js';
import { cacheControl } from './middleware/cache-control.js';
import { originVerify } from './middleware/origin-verify.js';
import { overloadGuard } from './middleware/overload.js';
import { apiRouter } from './routes/index.js';
import { mountDocs } from './docs.js';

export const app = express();

app.set('trust proxy', config.trustProxy); // 0 locally; 1 behind CloudFront on AWS (TRUST_PROXY): req.ip = the visitor
app.use(helmet());                         // security headers
// credentials: the website's requests carry the sign-in cookie. Only the addresses in CORS_ORIGIN may
// read the answers ("*" is refused at start-up); X-CSRF-Token is exposed so the website can send it back.
app.use(cors({
  origin: config.corsOrigins,
  credentials: true,
  allowedHeaders: ['Content-Type', 'Accept', 'Accept-Language', 'X-CSRF-Token', 'X-Activity', 'X-Request-Id'],
  exposedHeaders: ['X-Request-Id', 'Location', 'X-CSRF-Token', 'Retry-After', 'RateLimit', 'RateLimit-Policy'],
}));
app.use(compression());                    // gzip answers
app.use(requestId);
app.use(overloadGuard);                    // too busy → 503 + Retry-After instead of slowing down or crashing (before the logger: refusing costs almost nothing)
app.use(httpLogger);
app.use(originVerify);                     // on AWS: only requests forwarded by our CloudFront (ORIGIN_VERIFY_SECRET)
app.set('etag', 'weak');                   // ETag on every answer → If-None-Match → 304 Not Modified (Express default, kept explicit)
app.use('/api/v1', csrfProtection);        // state-changing requests: same-site origin and JSON only
app.use('/api/v1', cacheControl);          // GET: private, no-cache (revalidate → 304); changes: no-store
app.use(express.json({ limit: '100kb' }));
app.get('/', (req, res) => {
  res.json({ name: 'ClinicFinder API', version: 'v1', health: '/health', docs: '/docs' });
});
// Health check (release.sh, monitoring): is the API up and can it reach the database?
app.get('/health', async (req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: 'ok', uptime: Math.round(process.uptime()) });
});

mountDocs(app);                            // GET /docs (Swagger UI), GET /docs/openapi.yaml
app.use('/api/v1', apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);
