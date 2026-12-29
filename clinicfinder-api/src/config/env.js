// env.js – the ONLY file that reads process.env. Every value is checked at start-up,
// so a missing or wrong variable stops the server with a clear message instead of failing later.
import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().startsWith('postgresql://', 'must start with postgresql://'),
  CORS_ORIGIN: z.string().default('http://localhost:5173')
    .refine((v) => !v.split(',').some((o) => o.trim() === '*'), 'must list the website addresses: "*" is not allowed with sign-in cookies'),
  // The sign-in cookie is sent over HTTPS only (Secure). Browsers also accept it on http://localhost.
  // Set false ONLY for a local test over plain http on another host name – never in production.
  COOKIE_SECURE: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  // How many proxies (load balancers) sit in front of the API. 0 = none: X-Forwarded-For is ignored.
  // Set 1 only on AWS behind the load balancer, so rate limits see the real client IP.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  // Behind CloudFront: the secret value CloudFront adds to every request it forwards (custom origin header
  // X-Origin-Verify). Requests without it are refused, so nobody can reach the server around CloudFront.
  ORIGIN_VERIFY_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),

  // Capacity (see src/server.js and src/middleware/overload.js)
  //  WEB_CONCURRENCY: worker processes. Empty = one per CPU core (2 on t4g.micro / t4g.small).
  //  DB_POOL_MAX: database connections per worker. Workers × DB_POOL_MAX must stay under the database's
  //    limit (about 80 on db.t4g.micro); keep room for migrations and your own psql session.
  //  MAX_IN_FLIGHT: requests one worker handles at once; more get 503 "busy" instead of slowing everyone.
  //  MAX_EVENT_LOOP_DELAY_MS: a worker this far behind answers 503 until it catches up.
  WEB_CONCURRENCY: z.coerce.number().int().min(1).max(32).optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  MAX_IN_FLIGHT: z.coerce.number().int().min(5).max(10000).default(50),
  MAX_EVENT_LOOP_DELAY_MS: z.coerce.number().int().min(50).max(10000).default(400),

  // Password hashing: bcrypt cost + a secret "pepper" mixed into every password before hashing.
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  PASSWORD_PEPPER: z.string().min(32, 'must be at least 32 characters'),

  // Sign-in tokens (JWT)
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  JWT_REMEMBER_EXPIRES_IN: z.string().default('30d'),
  // Sign-in session: signed out after this many minutes without any request from the user (1440 = one day)
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(1).max(43200).default(1440),

  // First administrator, created by the seed script (npm run db:seed)
  ADMIN_NAME: z.string().default('ClinicFinder Admin'),
  ADMIN_EMAIL: z.email().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  ADMIN_PHONE: z.string().default('+9611000000'),

  // Support contact. SUPPORT_EMAIL is the real inbox that receives messages;
  // SUPPORT_EMAIL_DISPLAY is the address shown on clickable links (which open SUPPORT_EMAIL).
  SUPPORT_EMAIL: z.email('must be an email address').default('mauriceyaacoub22@gmail.com'),
  SUPPORT_EMAIL_DISPLAY: z.email('must be an email address').default('support@clinicfinder.lb'),

  // Address of the frontend, used for links inside emails
  APP_URL: z.url('must be a full URL, e.g. http://localhost:5173').default('http://localhost:5173'),

  // Email (password reset codes, security notices)
  //   console = print emails in the API terminal (development only, nothing is sent)
  //   smtp    = send through an SMTP server: Amazon SES, SendGrid, Mailgun, Gmail…
  MAIL_TRANSPORT: z.enum(['console', 'smtp']).default('console'),
  // Automated browser tests only (MAIL_TRANSPORT=console): every email is also saved as a JSON file in this
  // folder, so the tests can read sign-up and password-reset codes. Leave empty otherwise.
  MAIL_OUTBOX_DIR: z.string().trim().optional(),
  // Optional. With Gmail leave it empty: Gmail only sends "from" the account you sign in with
  // (SMTP_USER), and a different address is rewritten or sent to spam.
  MAIL_FROM: z.string().trim().optional(),
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.stringbool().default(false),   // true for port 465, false for 587 (STARTTLS)
  SMTP_USER: z.string().trim().optional(),
  // Google shows app passwords as "abcd efgh ijkl mnop": the spaces are removed here
  SMTP_PASS: z.string().transform((s) => s.replace(/\s+/g, '')).optional(),
}).superRefine((env, ctx) => {
  if (env.MAIL_TRANSPORT === 'smtp') {
    for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) {
      if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'required when MAIL_TRANSPORT=smtp' });
    }
  }
  // Secrets copied from .env.example are public (they are in the repository): never accept them in production
  const placeholder = (v) => !v || /^(replace-with|change[-_ ]?me|your[-_.])/i.test(v) || /^abcd ?efgh ?ijkl ?mnop$/.test(v);
  if (env.NODE_ENV === 'production') {
    for (const key of ['JWT_SECRET', 'PASSWORD_PEPPER']) {
      if (placeholder(env[key])) ctx.addIssue({ code: 'custom', path: [key], message: 'still the example value: generate a new random secret (see README)' });
    }
    if (env.MAIL_TRANSPORT === 'smtp' && placeholder(env.SMTP_PASS)) ctx.addIssue({ code: 'custom', path: ['SMTP_PASS'], message: 'still the example value' });
    if (env.ADMIN_PASSWORD === 'Change-Me-Now#2026') ctx.addIssue({ code: 'custom', path: ['ADMIN_PASSWORD'], message: 'still the example value' });
    if (/:(password|change_me|postgres)@/.test(env.DATABASE_URL)) ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'uses an example / default database password' });
    if (env.JWT_SECRET && env.JWT_SECRET === env.PASSWORD_PEPPER) ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'must be different from PASSWORD_PEPPER' });
    if (/localhost|127\.0\.0\.1/.test(env.APP_URL)) ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'must be the public website address (e.g. https://dxxxx.cloudfront.net)' });
    if (env.CORS_ORIGIN.split(',').some((o) => /localhost|127\.0\.0\.1/.test(o))) ctx.addIssue({ code: 'custom', path: ['CORS_ORIGIN'], message: 'must be the public website address (e.g. https://dxxxx.cloudfront.net)' });
    if (!env.ORIGIN_VERIFY_SECRET) ctx.addIssue({ code: 'custom', path: ['ORIGIN_VERIFY_SECRET'], message: 'required in production: the secret CloudFront sends in X-Origin-Verify (see deploy/AWS-DEPLOYMENT.md)' });
  }
  if (env.NODE_ENV === 'production' && env.MAIL_TRANSPORT === 'console') {
    ctx.addIssue({ code: 'custom', path: ['MAIL_TRANSPORT'], message: 'must be smtp in production (console only prints emails)' });
  }
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`\nInvalid environment variables (check your .env file):\n${lines}\n`);
  process.exit(1);
}

const env = parsed.data;

if (env.NODE_ENV !== 'production' && env.JWT_SECRET === env.PASSWORD_PEPPER) {
  console.warn('Warning: JWT_SECRET and PASSWORD_PEPPER are the same. Use two different secrets (required in production).');
}

export const config = Object.freeze({
  nodeEnv: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  port: env.PORT,
  logLevel: env.LOG_LEVEL,
  databaseUrl: env.DATABASE_URL,
  trustProxy: env.TRUST_PROXY,
  originVerifySecret: env.ORIGIN_VERIFY_SECRET ?? null,
  capacity: {
    workers: env.WEB_CONCURRENCY ?? null,
    dbPoolMax: env.DB_POOL_MAX,
    maxInFlight: env.MAX_IN_FLIGHT,
    maxEventLoopDelayMs: env.MAX_EVENT_LOOP_DELAY_MS,
  },
  corsOrigins: env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
  password: { rounds: env.BCRYPT_ROUNDS, pepper: env.PASSWORD_PEPPER },
  jwt: { secret: env.JWT_SECRET, expiresIn: env.JWT_EXPIRES_IN, rememberExpiresIn: env.JWT_REMEMBER_EXPIRES_IN },
  session: { idleTimeoutMs: env.SESSION_IDLE_TIMEOUT_MINUTES * 60_000 },
  // "__Host-" makes the browser refuse the cookie unless it is Secure, for this host only, on path "/"
  cookie: {
    secure: env.NODE_ENV === 'production' ? true : env.COOKIE_SECURE,
    name: env.NODE_ENV === 'production' || env.COOKIE_SECURE ? '__Host-cf_session' : 'cf_session',
  },
  admin: { name: env.ADMIN_NAME, email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD, phone: env.ADMIN_PHONE },
  appUrl: env.APP_URL.replace(/\/$/, ''),
  supportEmail: env.SUPPORT_EMAIL,
  supportEmailDisplay: env.SUPPORT_EMAIL_DISPLAY,
  mail: {
    transport: env.MAIL_TRANSPORT,
    from: env.MAIL_FROM
      || (env.MAIL_TRANSPORT === 'smtp' ? `ClinicFinder <${env.SMTP_USER}>` : 'ClinicFinder <no-reply@clinicfinder.lb>'),
    smtp: { host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, user: env.SMTP_USER, pass: env.SMTP_PASS },
    outboxDir: env.MAIL_TRANSPORT === 'console' ? env.MAIL_OUTBOX_DIR || null : null,   // never with smtp
  },
  // Password reset rules (kept here so they are easy to find and the same everywhere)
  passwordReset: {
    codeTtlMinutes: 10,        // the emailed code expires after 10 minutes
    maxAttempts: 5,            // wrong codes allowed before a new code is needed
    resendCooldownSeconds: 60, // minimum gap between two codes for the same account
    sessionTtlMinutes: 10,     // time to choose the new password once the code is verified
  },
  // Email verification rules (code emailed at sign-up)
  emailVerification: {
    codeTtlMinutes: 15,        // the emailed code expires after 15 minutes
    maxAttempts: 5,            // wrong codes allowed before a new code is needed
    resendCooldownSeconds: 60, // minimum gap between two codes for the same account
  },
});
