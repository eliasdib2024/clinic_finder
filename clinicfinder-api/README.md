# ClinicFinder API

REST API for **ClinicFinder**, a web application that helps patients in Lebanon find doctors and clinics by specialty, location, fees, languages, insurance and availability, book appointments, and receive digital prescriptions.

This folder holds the **backend** only. The React frontend lives in its own folder (`clinicfinder-web`).

---

## Tech stack

| Layer | Technology |
|---|---|
| Runtime | Node.js ≥ 22.18 (ES modules) |
| Web framework | Express *(next stage)* |
| ORM | Prisma ORM 7 with the `@prisma/adapter-pg` driver adapter |
| Database | PostgreSQL 16+ |
| Validation | Zod *(next stage)* |
| Logging | Pino *(next stage)* |
| Deployment | AWS Elastic Beanstalk (API) + AWS RDS (PostgreSQL) |

---

## Prerequisites

- **Node.js 22.18 or newer.** Prisma 7 generates its client as TypeScript, and Node 22.18+ can import it directly. Check with `node -v`.
- **PostgreSQL 16 or newer**, running locally, plus `psql` or pgAdmin.
- **npm** (bundled with Node.js).

---

## Getting started

### 1. Create the database

Open `psql` as the `postgres` user and run:

```sql
CREATE USER clinicfinder_user WITH PASSWORD 'change_me';
ALTER USER clinicfinder_user CREATEDB;   -- prisma migrate dev needs to create a temporary "shadow" database
CREATE DATABASE clinicfinder OWNER clinicfinder_user;
ALTER DATABASE clinicfinder SET timezone TO 'UTC';
```

### 2. Install dependencies

```bash
npm install
```

The `postinstall` script runs `prisma generate` automatically, which builds the Prisma client into `src/generated/prisma`.

### 3. Configure environment variables

```bash
cp .env.example .env        # Windows: copy .env.example .env
```

Then edit `.env`:

| Variable | Description | Example |
|---|---|---|
| `NODE_ENV` | `development`, `production` or `test` | `development` |
| `PORT` | Port the API listens on | `3000` |
| `LOG_LEVEL` | `error`, `warn`, `info` or `debug` | `info` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://clinicfinder_user:change_me@localhost:5432/clinicfinder?schema=public` |
| `COOKIE_SECURE` | `false` only for a local tool that refuses Secure cookies over http (ignored in production) | `true` |
| `SESSION_IDLE_TIMEOUT_MINUTES` | Sign out after this many minutes without using the account (optional) | `1440` (one day) |
| `SUPPORT_EMAIL` | Real support inbox (error messages, reply-to, where support links lead) | `mauriceyaacoub22@gmail.com` |
| `SUPPORT_EMAIL_DISPLAY` | Address shown on clickable support links | `support@clinicfinder.lb` |
| `APP_URL` | Frontend address, used for links in emails | `http://localhost:5173` |
| `MAIL_TRANSPORT` | `console` (print emails in the terminal, development) or `smtp` (send them) | `console` |
| `MAIL_FROM` | Sender shown in the inbox | `ClinicFinder <no-reply@clinicfinder.lb>` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | SMTP server, only for `MAIL_TRANSPORT=smtp` | see `.env.example` |

> URL-encode special characters in the password (`@` → `%40`, `#` → `%23`, `/` → `%2F`).
> **Never commit `.env`.** Only `.env.example` belongs in Git.

### 4. Create the tables

```bash
npm run db:migrate
```

This applies every migration in `prisma/migrations`:

- `..._init` creates the 28 tables, enums, indexes and foreign keys.
- `..._check_constraints` adds the business rules Prisma cannot express in the schema, such as slot length 15–60 minutes, rating 0–5, and a follow-up date after the prescription date.
- `..._locations` adds GPS coordinates to cities, clinics and own practices (for "near me"), and removes the invented clinics older versions seeded.

Then fill the reference data and import the real clinics:

```bash
npm run db:seed          # specialties, cities (with their coordinates), insurances… and the first administrator
npm run clinics:import   # real hospitals, clinics, doctors' offices and dental clinics of Lebanon from OpenStreetMap
```

`clinics:import` downloads the data from the public Overpass API (it retries other servers when one is busy – that
can take a few minutes). Run it again at any time to refresh the list: each place is matched by its OpenStreetMap id.
Options: `-- --dry-run` (show the changes only), `-- --save osm.json` (keep a copy), `-- --file osm.json` (import a saved copy).
The clinic data is © OpenStreetMap contributors (ODbL); the website credits it next to the map.

### 5. Check the connection

```bash
npm run db:test
```

Expected output:

```
Connected to PostgreSQL — server time 2026-11-20 17:42:06.89+00 (UTC)
users: 0
```

---

## npm scripts

| Script | What it does |
|---|---|
| `npm run db:validate` | Checks `prisma/schema.prisma` for errors |
| `npm run db:migrate` | Development only: applies pending migrations, or creates a new one after a schema change (`npm run db:migrate -- --name <change_name>`) |
| `npm run db:generate` | Rebuilds the Prisma client after editing the schema |
| `npm run db:deploy` | Production: applies existing migrations and never creates new ones |
| `npm run db:studio` | Opens Prisma Studio, a browser UI to view and edit the data |
| `npm run db:test` | Checks that the database connection works |
| `npm run db:check` | Checks the database is in step with the code: every migration applied, the generated client reads every table, the reference data is seeded. Prints the command to run for anything missing |
| `npm run lint:api` | Checks `docs/openapi.yaml` (valid OpenAPI 3.1, every `$ref` resolves) |
| `npm run clinics:import` | Imports / refreshes the real clinics of Lebanon from OpenStreetMap |
| `npm run mail:test -- you@example.com` | Sends one test email with the `.env` mail settings |
| `npm run db:e2e` | Automated browser tests only: empties a **test** database (`E2E_DATABASE_URL`, its name must end in `_test`) and fills it with fixed test accounts. Run by the website's `npm run test:e2e` |

---

## Project structure

```
clinicfinder-api/
├── prisma/
│   ├── schema.prisma            # data model (from the final class diagram)
│   ├── check_constraints.sql    # source of the CHECK-constraints migration
│   └── migrations/              # SQL migrations (committed to Git)
├── scripts/
│   └── test-db.js               # database connection check
├── src/
│   ├── config/
│   │   └── prisma.js            # shared Prisma client (with the pg adapter)
│   └── generated/prisma/        # generated Prisma client (not in Git)
├── prisma.config.ts             # Prisma CLI config (schema path, migrations, DATABASE_URL)
├── .env.example
├── .gitignore
└── package.json
```

### Planned layers (next stage)

The API follows a layered architecture. Each layer only calls the layer below it:

```
src/
├── config/        env loading + Zod validation, Prisma client, Pino logger
├── routes/        URL → middlewares → controller        (/api/v1/...)
├── middlewares/   auth (JWT), requireRole, validate(zodSchema), rate limit, request logging
├── validators/    Zod schemas per feature
├── controllers/   read the request, call a service, send the response
├── services/      business rules (availability, cancellations, prescriptions…)
├── repositories/  the only layer that uses Prisma
├── errors/        AppError classes + global error handler
├── utils/         helpers (dates, pagination, responses)
├── app.js         builds the Express app
└── server.js      starts the HTTP server
```

---

## Email verification

Every new patient or doctor gets a 6-digit code by email right after sign-up. The account works straight away; the code confirms the address.

| Step | Endpoint | Auth | Body | Success |
|---|---|---|---|---|
| Confirm the address | `POST /auth/verify-email` | Bearer token | `{ code }` | `200 { message, user }` (`user.emailVerified: true`) |
| Get a new code | `POST /auth/resend-verification` | Bearer token | – | `202 { message, expiresInMinutes, resendAfterSeconds }` |

`user.emailVerified` is in every user object (`/auth/me`, sign-in, sign-up), so the frontend knows when to show the code screen.

**Rules**

- The code is valid for **15 minutes**, **5 attempts**. A new code replaces the old one; codes are at least **60 seconds** apart (`429` with the wait time) and at most 5 per hour per account.
- Only an HMAC of the code is stored (`users.email_verification_code`). The HMAC includes the purpose, so a password reset code never works as a verification code.
- Errors: `422` wrong / expired / too many attempts (message under `errors[0]` for the `code` field), `409` already verified on resend. Verifying an already verified address answers `200`.
- **A completed password reset also verifies the address**: the reset code was read from the same inbox.
- **An admin cannot approve a doctor** whose email is not verified (`409`). Doctor applications show `user.emailVerified`.
- For future routes that need a confirmed address (e.g. booking), add `requireVerifiedEmail` after `authenticate`. It answers `403` with `errors[0].field = "emailVerified"`.

**Database:** `user_email_verified`, `user_email_verified_at`, `email_verification_code`, `email_verification_expiry`, `email_verification_attempts` on `users` (migration `email_verification_code`). Administrators are verified by the seed script.

**Files:** `routes/auth.routes.js` → `controllers/email-verification.controller.js` → `services/email-verification.service.js` → `repositories/users.repository.js`, plus `emails/templates.js` and `middleware/authenticate.js` (`requireVerifiedEmail`).

---

## Sign-in sessions (JWT)

Every sign-in creates a **server-side session**, and every token belongs to one.

- **Each token is unique.** It is signed with `JWT_SECRET` (HS256) and carries the user id (`sub`), the role, a random `jti`, and `sid`, a random 256-bit session id. It travels only in the HttpOnly sign-in cookie (next section), never in a response body.
- **The session is stored in the database.** `users.user_session_id` holds an HMAC of `sid`, never `sid` itself, so reading the table does not let anyone rebuild a token. `users.user_session_last_seen_at` holds the last time the session was used. Both columns come from migration `20261226120000_user_session`; no table was added.
- **One session per account.** Signing in again (on another device or browser) replaces the session, and the previous token gets `401 AUTH_SESSION_REPLACED`.
- **Signed out after one day without activity.** If more than `SESSION_IDLE_TIMEOUT_MINUTES` (default `1440`, one day) passes between two requests, the session ends and the next request gets `401 AUTH_SESSION_IDLE`. This also applies with "keep me signed in". Every request counts as activity, recorded at most once a minute, except requests sent with `X-Activity: background`, which the website uses for its 20-second notification check. An open but unused tab is therefore still signed out.
- **Sign out:** `POST /auth/logout` returns 204 and ends the session on the server. The token stops working at once (`401 AUTH_SESSION_ENDED`).
- **Other events that end the session:**
  - a password reset (sign in again);
  - a password change in Settings (this device gets a new token and every other device is signed out);
  - an administrator suspending or deactivating the account.
- **Token lifetime still applies.** `JWT_EXPIRES_IN` (1 day) or `JWT_REMEMBER_EXPIRES_IN` (30 days) is the longest a token can ever work, even if it is used every day.
- **The website** forgets the token and returns to the sign-in page with the reason whenever the API answers with one of these codes. It also tracks the last click or key press in the browser, so an idle tab is signed out after one day without waiting for its next request.

## Browser security (cookies, CSRF, XSS)

**Sign-in cookie.** Sign-in, sign-up and password change answer with:

```
Set-Cookie: __Host-cf_session=<JWT>; Path=/; HttpOnly; Secure; SameSite=Strict[; Max-Age=…]
```

| Flag | Protects against |
|---|---|
| `HttpOnly` | Scripts (`document.cookie`) cannot read the token. An injected script has no token to steal or send elsewhere. |
| `Secure` | The cookie is sent over HTTPS only. Browsers also allow `http://localhost` during development. |
| `SameSite=Strict` | Requests started by another site (links, forms, images, scripts) never carry the cookie. This is the first CSRF defence. |
| `__Host-` prefix | The browser only accepts the cookie when it is `Secure`, has `Path=/` and no `Domain`, so no other sub-domain can plant or overwrite it. |
| `Max-Age` | Only with "keep me signed in" (30 days). Otherwise the cookie is removed when the browser closes. |

- The response body is `{ user, csrfToken }`. The JWT is never in a body, and `Authorization: Bearer` is not accepted.
- `POST /auth/logout`, account deletion and every ended session (`401 AUTH_SESSION_*`) remove the cookie from the browser.
- `COOKIE_SECURE=false` drops `Secure` and the prefix (the cookie is then named `cf_session`). Use it only for a local tool that refuses Secure cookies over plain http. It is ignored in production.

**CSRF.** Every `POST`, `PUT`, `PATCH` and `DELETE` must pass four checks:

1. **Same site:** the `SameSite=Strict` cookie described above.
2. **Origin check** (`src/middleware/csrf.js`): a browser's `Origin` (or `Referer`) must be one of `CORS_ORIGIN` or the API's own address (Swagger UI), otherwise the answer is `403 CSRF_ORIGIN_REJECTED`. This also covers public requests such as sign-in and sign-up, so another site cannot sign a visitor into an attacker's account.
3. **JSON only:** a request body must be `application/json`, otherwise the answer is `415 REQUEST_UNSUPPORTED_MEDIA_TYPE`. An HTML form on another site cannot send JSON, and a cross-site JSON request needs a CORS preflight, which CORS refuses.
4. **CSRF token:** signed-in changes need the `X-CSRF-Token` header, otherwise the answer is `403 CSRF_TOKEN_INVALID`.
   - The value is an HMAC of the session id. It changes with every sign-in.
   - It is sent in the `csrfToken` field of the sign-in answer and in the `X-CSRF-Token` header of every signed-in answer.
   - The website keeps it in memory only.

**CORS** allows credentials for the addresses in `CORS_ORIGIN` only. `*` is refused at start-up.

**XSS.**
- **Output encoding:** the API answers JSON only, with `X-Content-Type-Options: nosniff` and Helmet's `Content-Security-Policy`. The website shows every value as React text. Email templates escape every value they insert. Map popups and tooltips are escaped.
- **Links built from data** (a clinic's website, OpenStreetMap links) must be `http(s)`. A `javascript:` or `data:` address is dropped (`web/src/lib/safe-url.js`). Admin input and the OSM import also only accept http(s).
- **Input clean-up** (`src/utils/clean-text.js`, in `validate()`): control characters and text-direction override characters (U+202A–U+202E, U+2066–U+2069) are removed from every text field except passwords. Arabic joiners are kept. Text such as `<b>` is stored as typed and shown as text; it is never turned into HTML.
- **Content Security Policy of the built website:** `script-src 'self'` (no inline scripts, no eval, no other domains), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and `connect-src` limited to the site and the API.

**Deployment requirements**
- **Same site:** the website and the API must be on the same site, because SameSite=Strict cookies are not sent between different sites.
  - Same domain: `clinicfinder.lb` and `api.clinicfinder.lb`, or one domain with `/api` routed to the API.
  - Both over HTTPS.
  - `CORS_ORIGIN=https://clinicfinder.lb`.
- **In development, always use `localhost`** for both (http://localhost:5173 and http://localhost:3000). `127.0.0.1` and `localhost` are different sites to the browser.
- **The website's host** (CloudFront, S3, nginx…) should also send `Content-Security-Policy: frame-ancestors 'none'` (or `X-Frame-Options: DENY`) and `Strict-Transport-Security`. A `<meta>` tag cannot set these headers.

## Requests and answers (status codes, lists, caching, SQL)

**Status codes:** every answer uses the code that fits the result exactly. Errors always have the same JSON shape (`success: false`, `error.code`, `error.message`, `error.details`), sent as `application/problem+json`.

| Code | When |
|---|---|
| `200` | Read or updated (the body is the data) |
| `201` + `Location` | Created (sign-up, appointment, prescription, clinic…) |
| `202` | Accepted for later (an emailed code) |
| `204` | Done, nothing to send (delete, sign out) |
| `304` | Not Modified: the client's cached copy is still current (see below) |
| `400` | Malformed request (invalid JSON) |
| `401` | Not signed in, or the session ended (`AUTH_*`) |
| `403` | Wrong role, suspended account, CSRF check failed |
| `404` | Unknown route (`ROUTE_NOT_FOUND`) or a record that does not exist (`DOCTOR_NOT_FOUND`…) |
| `405` + `Allow` | The address exists but not with this method (`PUT /auth/me` → `Allow: GET, HEAD`) |
| `409` | Conflict with the current state (duplicate, slot already taken…) |
| `415` | The body is not JSON |
| `422` | Invalid fields, query or path values, with one message per field |
| `429` | Rate limit, with `Retry-After` |
| `500` / `502` | Server or mail-server failure, with no internals |

`tests/http.test.js` and `tests/errors.test.js` check these codes.

**Lists are paged, searched, filtered and sorted by the database.**
- The client sends `page`, `pageSize` (or `limit`), `q`, filters, `sortBy` and `order` as query parameters.
- The database returns only that slice (`LIMIT`/`OFFSET`, or Prisma `skip`/`take`) plus the totals: `{ items, total, pagination: { page, pageSize, total, totalPages, hasNextPage, hasPreviousPage } }`.
- `sortBy` must be one of a fixed list for each endpoint, and `pageSize` has a maximum (usually 100). Anything else gets 422.
- The doctor's clinic picker uses `GET /lookups/clinics?q=…&page=…`. `/lookups` itself only carries the small reference lists: with 600 clinics in the database it dropped from 141 KB to 9 KB.
- The website never downloads a whole table. Each page asks for what it shows: counts use `pageSize=1` and read `total`, and the admin's users, clinics, reviews and patients load one page when opened.

**Caching (ETag → 304 Not Modified).**
- Every GET answer has an ETag. Signed-in data is sent with `Cache-Control: private, no-cache` and `Vary: Cookie`, so the browser keeps its own copy but checks it every time with `If-None-Match`.
- Unchanged data gets `304 Not Modified` with no body, and the browser reuses its copy. On a second visit to the admin pages every request was a 304.
- Changed data gets `200` with the new data and a new ETag.
- Public lists (lookups, directory, nearby clinics) set their own `Cache-Control`. Changes (`POST`/`PUT`/`PATCH`/`DELETE`) and errors are `no-store`.
- The website sends its requests with `cache: 'no-cache'` so the browser always revalidates, and requests that two parts of a page make at the same moment share one call.
- `src/middleware/cache-control.js` sets these headers.

**Parameterized SQL.**
- Every query goes through Prisma, which binds each value as a parameter.
- The few raw SQL queries use Prisma's tagged templates (`` prisma.$queryRaw`… ${value}` `` and `Prisma.sql`), which also send values as parameters, never as SQL text.
- Only `ASC`/`DESC` and sort expressions from a fixed list are inserted as SQL, and the request cannot choose anything else.
- `%`, `_` and `\` in searches are escaped, so they match literally.
- `tests/http.test.js` sends injection attempts (`' OR '1'='1`, `'; DROP TABLE users; --`…) to every search box. They match nothing and change nothing.

## Change password (Settings)

`PATCH /users/me/password` (Bearer token) with `{ currentPassword, newPassword }` → `200 { message, token }`.

- The current password must be correct (`422` on `currentPassword`), and the new one must follow the sign-up rules and **differ from the current one** (`422` on `newPassword`, checked against the stored hash).
- Saved as `bcrypt(HMAC-SHA256(password, PASSWORD_PEPPER))` in `users.user_password_hash`, in an update that only succeeds if the old hash is still there. A pending "forgot password" code is cancelled.
- **Every other session is signed out.** This device gets a new sign-in cookie (same "keep me signed in" lifetime) and a new `csrfToken` in the response.
- Email ("changed from your account settings"), in-app notification and admin activity entry. 10 wrong current passwords per 15 minutes per account.

---

## Forgot password

Three public endpoints under `/api/v1/auth`. The frontend's 3-step "Forgot password" page calls them in order.

| Step | Endpoint | Body | Success |
|---|---|---|---|
| 1. Ask for a code | `POST /auth/forgot-password` | `{ email }` | `202` with the same message for every email |
| 2. Check the code | `POST /auth/verify-reset-code` | `{ email, code }` | `200 { resetToken, expiresInMinutes }` |
| 3. New password | `POST /auth/reset-password` | `{ resetToken, password }` | `200 { message }` |

**How it is protected**

- **No account discovery.** Step 1 gives the same answer, in the same time, for known, unknown, suspended or rate-limited emails (emails are sent in the background). Step 2 uses one message for a wrong, expired, used-up or unknown code.
- **The code.** 6 digits from `crypto.randomInt`, emailed, valid for **10 minutes**, **5 attempts**. Only an HMAC-SHA256 of it (keyed with `PASSWORD_PEPPER`) is stored in `users.reset_code`, and it is compared in constant time. Requesting a new code replaces the old one; a second request within 60 seconds keeps the current code.
- **The reset token.** Returned once the code is correct, valid for 10 minutes, and only able to set a new password. It is signed with a separate key, so it can't be used as a sign-in token (and the reverse), and it is tied to the code, so it works once.
- **The new password.** Same rules as sign-up, must differ from the current one, stored as `bcrypt(HMAC-SHA256(password, PASSWORD_PEPPER))`. The code is cleared in the same database update, so two requests can't both use it.
- **Every session is signed out.** Sign-in tokens carry a fingerprint of the password hash; after the change, all older tokens get `401 Your password was changed`.
- **Rate limits.** Code requests: 10 per 15 min per IP and 5 per hour per email. Wrong codes: 20 per 15 min per IP. New-password attempts: 10 per 15 min per IP.
- **Notices.** A "your password was changed" email, an in-app notification, and an entry in the admin activity log.
- **Logs.** Codes, reset tokens and passwords are redacted. With `MAIL_TRANSPORT=console` (development only, refused in production) the email itself is printed so you can test without a mail account.

**Files:** `routes/auth.routes.js` → `validation/auth.schemas.js` → `controllers/password-reset.controller.js` → `services/password-reset.service.js` → `repositories/users.repository.js`, plus `services/mail.service.js`, `emails/templates.js` (English, French, Arabic), `config/mailer.js`, `utils/one-time-code.js` and `utils/jwt.js`.

**Try it:** the *FORGOT PASSWORD* section of `requests.http`. With `MAIL_TRANSPORT=console`, copy the code from the API terminal.

---

## Profiles (Settings and practice profile)

Every profile form saves to the database. Each one is validated twice: in the frontend before sending,
and again here with Zod (+ checks that every id exists). Errors use the same problem-details format.

| Form | Endpoint | Columns written |
|---|---|---|
| Settings → Profile (all roles) | `PATCH /users/me` | `user_full_name`, `user_email`, `user_phone`, `gender_id` (a new email sets `user_email_verified = false` and sends a code to the new address) |
| Settings → Language / Notifications | `PATCH /users/me` | `user_language`, `notify_*` |
| Patient sign-up step 2 | `PUT /patients/me/health-profile` | `patient_dob`, `city_id`, `blood_id`, `insurance_id`, `patient_insurance_number`, `patient_no_known_allergies`, `patient_allergies` rows, **`patient_onboarding = done`** |
| Settings → Health & insurance | `PATCH /patients/me/health-profile` | the same columns + `patient_emergency_contact` |
| Settings → Password | `PATCH /users/me/password` | `user_password_hash` |
| Settings → Delete account | `DELETE /users/me` | deletes the `users` row with its profile, `appointments` and `prescriptions` |
| Doctor → Practice profile | `PATCH /doctors/me` | `clinic_id`, `practice_name`, `practice_address`, `practice_phone`, `practice_latitude` / `practice_longitude` (own practice pin), `city_id`, `doctor_fee`, `doctor_experience`, `doctor_bio`, `doctor_video_consult`, `doctor_languages`, `doctor_insurances`, `doctor_educations` rows |
| Doctor → Re-submit application | `POST /doctors/me/verification` | `doctor_license`, `verification_status = pending`, `verification_resubmitted`, `verification_note` |

`patient_onboarding` is `pending` from sign-up until the patient saves the health-profile step, then `done`.
While it is `pending`, the frontend keeps the patient on the "Complete your profile" page.

`GET /lookups` also returns `genders` and `clinics` (imported by `npm run clinics:import`), with the coordinates of every clinic and city.

**Near me** (public): `GET /nearby/clinics?lat=&lng=&radiusKm=&type=&q=` (`q` = part of the clinic's name) and `GET /nearby/doctors?lat=&lng=&radiusKm=&specialtyId=`

**Clinic map pins:** an admin must pin every clinic on the map (`location` in `POST/PUT /admin/clinics`), and may add a website and opening hours.
Doctors who choose a listed clinic are shown at that pin in every map and distance search. `clinic_osm_id` and
`clinic_imported_at` stay empty for clinics added by an admin: they only record clinics imported from OpenStreetMap
(`npm run clinics:import`). A clinic created before pins were required is shown at the centre of its town
(`locationApprox: true`) until an admin edits it and drops a pin; Admin → Clinics lists these with a "No map pin" badge.
return the closest places / verified doctors, nearest first, with their distance in km. The position is never stored.

**Find a doctor** (public): `GET /directory/doctors` lists the verified doctors with optional filters (specialty, area, fee,
languages, insurances, rating, experience, video) and, given `lat`/`lng`, their distance (nearest first). `GET /directory/doctors/:id`
returns one public profile, with the doctor's week, the times already booked and the next free slot.

**Booking and care** (everything the website shows now comes from the database):

| Area | Endpoints |
|------|-----------|
| Doctor's week | `GET/PUT /doctors/me/schedule` (working hours, breaks, slot length, auto-confirm, days off) |
| Free slots (public) | `GET /directory/doctors/:id/slots?date=`, `GET /directory/doctors/:id/availability?days=` |
| Appointments | `GET/POST /appointments`, `GET /appointments/:id`, `PATCH /appointments/:id/reschedule`, `POST /appointments/:id/cancel`, `PATCH /appointments/:id/status` |
| Prescriptions | `GET/POST /prescriptions`, `GET /prescriptions/:id`, `POST /prescriptions/:id/email` (doctor: email it to the patient as a PDF), public `GET /prescriptions/verify/:code` |
| Doctor's patients | `GET /doctors/me/patients`, `GET /doctors/me/patients/:id` |
| Notifications | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` |
| Admin | `GET /admin/patients/:id` (a patient's profile), `GET /admin/places`, `POST/PUT/DELETE /admin/governorates…`, `POST /admin/governorates/:id/cities`, `PUT/DELETE /admin/cities/:id`, `GET /admin/stats`, `GET/POST /admin/clinics`, `PUT/DELETE /admin/clinics/:id`, `GET /admin/catalog`, `POST /admin/catalog/:kind`, `PUT/DELETE /admin/catalog/:kind/:id` |

Booking rules are checked on the server (`src/utils/slots.js`, the same engine as the website's slot picker):
14-day window, working hours and breaks, days off, at least 15 minutes ahead, no overlap for the doctor or the patient.
Governorates and cities are seeded once, on a new database; after that admins manage them (Admin → Places) and `npm run db:seed` leaves them as they are. A city used by a doctor, clinic or patient cannot be deleted.
Emailed prescriptions are PDFs built on the server with PDFKit (`src/pdf/prescription-pdf.js`), using the DejaVu Sans fonts in `assets/fonts` so French accents and Arabic names print correctly. They go through the same mail settings as the other emails (`MAIL_TRANSPORT`, `SMTP_*`); with `MAIL_TRANSPORT=console` the PDF is saved in the temp folder instead and its path is printed.
A booking takes a PostgreSQL advisory lock per doctor and per patient, so two people can never take the same slot.
"Today" and "now" are Lebanon's (Asia/Beirut), whatever time zone the server runs in.
Suspending an account (admin) or deleting it (admin, or the user from Settings) cancels its future visits and notifies the other side.

## Rate limits (brute-force protection)

Counted per account where a person is identified, so one person being paused never blocks another
(the limits are off when `NODE_ENV=test`). All windows are fixed: the pause ends when the window ends.

| Request | Limit | Counted per | What counts |
|---|---|---|---|
| `POST /auth/login` | 10 / 15 min | account (email) + network | wrong email or password only (401) |
| `POST /auth/login` | 50 / 15 min | network (IP) | wrong email or password only – stops one password tried on many accounts |
| `POST /patients`, `POST /doctors` (sign-up) | 10 / hour | network | accounts created |
| `POST /auth/forgot-password` | 10 / 15 min · 5 / hour | network · email | every request |
| `POST /auth/verify-reset-code` | 20 / 15 min | network | wrong codes |
| `POST /auth/reset-password` | 10 / 15 min | network | failed attempts |
| `POST /auth/verify-email` | 20 / 15 min | account | wrong codes |
| `POST /auth/resend-verification` | 5 / hour | account | codes sent |
| `PATCH /users/me/password` | 10 / 15 min | account | wrong current password |
| `DELETE /users/me` | 10 / 15 min | account | wrong password |
| `POST /prescriptions/:id/email` | 3 / 15 min · 30 / hour | prescription · doctor | emails sent |
| `GET /prescriptions/verify/:code` | 30 / 15 min | network | codes that match nothing |

A refused request answers `429` with the wait in the `RateLimit` / `RateLimit-Policy` headers. The counters live in
the API's memory: with several API instances on AWS, use a shared store (e.g. Redis) so they count together.

## API documentation (Swagger UI)

The whole API is described in **`docs/openapi.yaml`** (OpenAPI 3.1): every endpoint, its request body,
every status code it can return, and the shared schemas (`User`, `Problem`…).

| URL | What |
|---|---|
| http://localhost:3000/docs | Swagger UI – read the docs and try every endpoint |
| http://localhost:3000/docs/openapi.yaml | The raw document (import it into Postman or Insomnia) |

To call a protected endpoint: run `POST /auth/login` in Swagger UI, copy the `token`, click **Authorize**,
paste it. The token is kept after a page reload.

When you add or change an endpoint, update `docs/openapi.yaml` in the same commit, then check it:

```bash
npm run lint:api     # OK: ClinicFinder API v1.0.0 – 22 paths, 27 operations
```

## Database conventions

- **Tables** are plural and snake_case: `users`, `doctor_languages`, `appointment_histories`.
- **Columns** are snake_case and follow the class diagram: `user_full_name`, `prescription_follow_up_date`, `reviewed_by_id`.
- **In code**, Prisma models are PascalCase and singular, and fields are camelCase. They map to the database names with `@@map` / `@map`:

  ```js
  const doctors = await prisma.doctor.findMany({
    where: { verificationStatus: "approved", cityId: 3 },
    include: { specialty: true, languages: { include: { language: true } } },
  });
  ```

- **Timestamps** are stored as `timestamptz` and the database runs in **UTC**. The frontend converts them to the user's local time.
- **Deleting records**:
  - Deleting a user removes their patient or doctor profile and their notifications.
  - Appointments and prescriptions are **protected** (`RESTRICT`), so medical records can't be deleted by accident.
  - Lookup rows (cities, specialties, insurances…) can't be deleted while they are still in use.

### Reference data comes from the database

Every list the website offers (specialties, insurances, languages, governorates and cities, clinic types, blood types,
genders, medicines, frequencies) is a table, seeded by `npm run db:seed` and served by `GET /lookups`. Two exceptions
stay in the code, on purpose, with no table: the prescription **durations** (the website's `lib/constants.js`) and the
**allergy dictionary** (`src/utils/allergies.js`, with the same copy in the website's `lib/allergies.js`).
`slotLengths` in `/lookups` is a rule of the booking engine (`src/utils/slots.js`): the website gets it from the API so
both always agree.

### Changing the schema

1. Edit `prisma/schema.prisma`.
2. Run `npm run db:migrate -- --name describe_the_change`. This creates and applies a new migration.
3. Commit both the schema and the new folder in `prisma/migrations/`.

Never edit a migration that has already been applied or shared. Create a new one instead.

---

## Deployment (AWS)

The step-by-step guide is the ClinicFinder – AWS deployment guide document. Here is what it uses:

- **Architecture:** CloudFront serves the website from a private S3 bucket and forwards `/api/*` to this API on an EC2 server (port 3000). The database is RDS PostgreSQL in private subnets. There is no load balancer and no NAT gateway.
- **Secrets:** all settings come from SSM Parameter Store (`/clinicfinder/prod/*`), read with the server's IAM role. There is no `.env` file on the server.
- **Production-only settings:**
  - `ORIGIN_VERIFY_SECRET`: CloudFront's secret `X-Origin-Verify` header. Requests without it get 403, except `/health`.
  - `TRUST_PROXY=1`.
  - `DATABASE_URL` with `sslmode=verify-full&sslrootcert=/opt/clinicfinder/rds-global-bundle.pem`.
  - `MIGRATE_DATABASE_URL` for the Prisma CLI, which `release.sh` builds for you.
- **Files in `deploy/`:**

| File | Used |
|---|---|
| `setup-server.sh` | once, on a new Amazon Linux 2023 server: Node 22, swap, user, RDS certificates, systemd service |
| `release.sh` | each update, on the server: download, `npm ci`, migrations, switch, restart, health check |
| `run.sh` | one-off commands with the production settings (`node prisma/seed.js`, `npm run clinics:import`) |
| `load-secrets.sh`, `secrets-to-env.py` | run by the service at each start: SSM parameters into memory |
| `clinicfinder-api.service` | the systemd service, with its hardening |
| `package.ps1` | on Windows: zip the API and upload it to the deploy bucket |
| `ec2-role-policy.json`, `s3-bucket-policy.json`, `cloudfront-spa-function.js` | pasted into IAM, S3 and CloudFront |

**Capacity:** `src/server.js` runs one worker per CPU core; the rate-limit counts are shared through the main process (`@express-rate-limit/cluster-memory-store`). An overloaded worker answers 503 `SERVER_BUSY` with `Retry-After` (`src/middleware/overload.js`), and the website retries page loads once. The settings are `WEB_CONCURRENCY`, `DB_POOL_MAX`, `MAX_IN_FLIGHT` and `MAX_EVENT_LOOP_DELAY_MS`; see the guide's "Capacity and scaling".

The production checks in `src/config/env.js` refuse to start the API with example secrets, a localhost `APP_URL` or `CORS_ORIGIN`, or a missing `ORIGIN_VERIFY_SECRET`.

## Testing email verification and forgot password

See [TESTING.md](TESTING.md) for the full checklist (console mode, real Gmail emails, edge cases).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Environment variable not found: DATABASE_URL` | `.env` is missing or not in the project root. Copy it from `.env.example`. |
| Prisma does not print `Loaded Prisma config from prisma.config.ts` | The config file must be named exactly `prisma.config.ts`, in the project root. |
| `permission denied to create database` during `db:migrate` | Run `ALTER USER clinicfinder_user CREATEDB;` (needed for the shadow database). |
| `Can't reach database server at localhost:5432` | PostgreSQL isn't running, or the host, port or password in `DATABASE_URL` is wrong. |
| `Cannot find module '../generated/prisma/client.ts'` | Run `npm run db:generate`. |
| `SyntaxError` when importing `client.ts` | Upgrade Node.js to 22.18 or newer. |
| No reset email arrives (development) | With `MAIL_TRANSPORT=console` nothing is sent: the email and its code are printed in the API terminal. |
| No reset email arrives (SMTP) | Check the API log for `email could not be sent`. On SES, the sender domain must be verified and the account out of the sandbox. With Gmail, use an app password, not your normal password. |
| `401 You were signed out after a day without activity.` | The session was not used for `SESSION_IDLE_TIMEOUT_MINUTES` (one day). Sign in again. |
| `401 Your account was signed in on another device…` | An account has one session: the newest sign-in wins. |
| `401 Your password was changed. Please sign in again.` | Expected after a password reset: every older session is signed out. Sign in again. |
| Raw query times are off by 2 hours | Run `ALTER DATABASE clinicfinder SET timezone TO 'UTC';` and reconnect. |

---

## Related

- Frontend: `../clinicfinder-web` (React + Vite)
- Data model: `ClinicFinder-ClassDiagram-FINAL.drawio` (class diagram + system architecture)