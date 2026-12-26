# ClinicFinder

Find doctors and clinics in Lebanon, book appointments and manage digital prescriptions.

This is the React frontend for the three ClinicFinder roles: **patient**, **doctor** and **administrator**. It works with
**clinicfinder-api**: every account, record and list (specialties, insurers, languages, governorates and cities, clinics,
clinic types, blood types, genders, medicines, frequencies) comes from the API's PostgreSQL database – except the
prescription durations and the allergy dictionary, which are kept in the code on purpose. There is no demo data and no offline mode: without the API the website shows "Can't reach the
ClinicFinder server" with a *Try again* button.

---

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

Requires Node 18+ (tested on Node 22).

### Accounts

There are no built-in accounts. Sign in with the administrator created by the API's `npm run db:seed` (`ADMIN_EMAIL` /
`ADMIN_PASSWORD` in the API's `.env`), and create patients and doctors with *Create an account*. For local testing the API
can also add fictional, ready-to-book doctors: `npm run test-doctors:add` in clinicfinder-api.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 5173 |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Unit and translation tests (Vitest, 42 tests – pure functions, no API needed) |
| `npm run test:e2e` | End-to-end tests in a real browser, against the real API and a test database (Playwright, 30 tests) |

### Environment variables

Copy `.env.example` to `.env`:

| Variable | Description |
|---|---|
| `VITE_API_URL` | **Required.** Base URL of clinicfinder-api, e.g. `http://localhost:3000/api/v1`. Same site as the website (use `localhost` for both): the sign-in cookie is SameSite=Strict. Also used for the Content Security Policy of the build. |
| `VITE_ROUTER` | Set to `hash` for hash-based routing on static hosts (GitHub Pages, S3…) |
| `VITE_BASE` | Public base path of the build (default `/`; use `./` for relative hosting) |

### Production build

```bash
npm run build                                   # standard SPA (needs history fallback to index.html)
VITE_ROUTER=hash npm run build                  # static hosts without rewrites
VITE_ROUTER=hash VITE_BASE=./ npm run build     # hosted under an unknown sub-path
```

Each role's area is code-split. The 3D library (~240 kB gzipped) loads only when the hero scene actually renders, and charts load only on pages that use them.

---

## Testing

```bash
npm test
```

* `tests/unit/schedule.test.js`: the slot engine (slot length, breaks, blocked dates, disabled days, occupied slots, the 15-minute lead time, the 21-day "next available" search, weekly capacity, schedule validation).
* `tests/unit/validators.test.js`: Lebanese phone numbers, password policy and strength, license numbers, lifecycle transitions, allergy conflicts, RX code format.
* `tests/unit/allergies.test.js`: the allergy rule in English, French and Arabic.
* `tests/unit/api-messages.test.js`: every error message clinicfinder-api can send has a French and an Arabic translation. It reads the API's source from the folder next to this one (`../clinicfinder-api`, or `../api`; set `E2E_API_DIR` for another place) and is skipped when it isn't found. Add the translation to `fr.js` and `ar.js` whenever the API gets a new message.
* `tests/unit/i18n.test.js`: translation lookups and English fallback, placeholders, translated variables, dates stored in notifications rendered in the reader's language, time/currency formats per language, and that the French and Arabic dictionaries contain the same keys with matching placeholders.

### Automated tests (browser, real API)

The browser tests drive the real website against the real API. They need a **separate test database**, which is
emptied and refilled on every run with fixed, fictional accounts (clinicfinder-api `scripts/e2e-seed.js`). Your
normal database is never touched: the script refuses any database whose name does not end in `_test`.

```bash
npx playwright install chromium                       # once
# the API folder is expected next to this one (../clinicfinder-api or ../api); otherwise set E2E_API_DIR
E2E_DATABASE_URL="postgresql://postgres:PASSWORD@localhost:5432/clinicfinder_test" npm run test:e2e
```

* The test database is created if it does not exist, and the migrations are applied (`prisma migrate deploy`).
* Playwright starts the API itself on port 3100 (`NODE_ENV=test`: no rate limits; emails are saved to a temp folder
  so the tests can read the sign-up and reset codes) and the website on port 5179, so your `npm run dev` is not affected.
* Test accounts all use the password `E2e#Pass2026` (e.g. `rana@test.clinicfinder.invalid`, patient;
  `karim@test.clinicfinder.invalid`, doctor; `e2e.admin@test.clinicfinder.invalid`, admin).
* To use an installed Chrome instead of downloading Chromium, add `CHROME_PATH=/usr/bin/google-chrome`.

The e2e suite (`tests/e2e`) covers: route protection and redirect-back, role isolation, fast navigation never leaving a page invisible, choosing French before signing in and switching to Arabic (RTL), patient and doctor registration, the forgot-password code flow, logout, URL-persisted search filters, the full booking flow (including the booked slot disappearing), reschedule then cancel, prescription printing and public verification, a doctor accepting and declining (with a required reason), issuing a prescription past an allergy warning, availability changes with the unsaved-changes guard, admin approve and reject, suspension blocking sign-in, catalog changes reaching filters, and clinic creation with validation.

---

## Features

### Public site
* Landing page with a procedural 3D hero (a beating heart inside a DNA helix, with mouse-follow), hero search, live stats, a specialty grid with doctor counts, a four-step "how it works", top-rated doctors, patient and doctor benefits.
* `/find`: public doctor search; `/doctors/:id`: public profile (booking asks guests to sign in and returns them to the profile afterwards).
* `/verify/:code`: public prescription verification by RX code. It shows only non-sensitive details.
* Language switcher: English, Français, العربية. The whole interface is translated, and Arabic switches to a right-to-left layout.

### Authentication
Sign in with "keep me signed in", patient and doctor sign-up (doctors add specialty, Order of Physicians license number, governorate and city in a second step), forgot password (email → 6-digit code with paste and keyboard support → new password), password strength meter, enforced password policy, Lebanese phone validation, role-based guards and redirect-back.

### Patient
Overview (greeting, next appointment, quick actions, upcoming visits, recent prescriptions, visit-history chart, health summary, recommendations matched to the patient's insurance) · **Find a doctor**: specialty, governorate → city, fee range, languages, insurers, *only my insurance*, available today / within 7 days, video visits, minimum rating and experience, six sort orders, pagination, filters stored in the URL, and a mobile filter drawer · **Doctor profile**: verification, qualifications, clinic, opening hours, insurance check, 14-day date strip, morning and afternoon slots · **Booking flow**: date and time → in-person or video plus reason → review → animated confirmation with an `.ics` calendar download · **Appointments**: upcoming / past / cancelled tabs, reschedule with live slots, cancel with a late-cancellation warning, details with status history, book again, linked prescription · **Prescriptions**: search and filter, printable document, save as PDF via the print dialog · **Settings**: profile, health and insurance (blood type, allergies, insurer and policy number, emergency contact), password, notifications, language, sign out, delete account (permanent; admins can suspend accounts).

### Doctor
Overview (today's timeline with a "now" line, booking requests to accept or decline, 7-day load calendar, KPIs, profile status) · **Appointments**: status tabs, date stepper, search, accept, decline with a message, complete, no-show, cancel · **Patients**: searchable table and a record drawer (allergies, blood type, insurance, visits, prescriptions) · **New prescription**: patient and linked appointment pre-fill, medication autocomplete, multiple rows, allergy-conflict warnings that need acknowledging, preview, sign and issue (linking a confirmed past or current visit marks it completed) · **Availability**: weekly hours, breaks, copy a day to weekdays, slot length, auto-confirm, days off, blocked dates, live weekly slot count, unsaved-changes bar and navigation guard · **Practice profile**: photo upload (cropped in the browser), bio, fee, experience, languages, insurers, video visits, listed clinic or own practice, education, verification status, and re-submission after a rejection.

### Administrator
Overview (KPIs, a stacked appointments-per-day chart with a table view, demand by specialty, doctors by governorate, status breakdown, activity feed) · **Verifications**: pending / rejected / approved, review drawer, approve, reject with a reason, re-submissions flagged · **Users**: role tabs, search, status filter, suspend (cancels future bookings and ends sessions) and reactivate · **Clinics**: create, edit, delete with validation (deletion is blocked while doctors practise there) · **Catalog**: specialties (with icons), insurers and languages. Changes immediately reach every filter and form.

---

## Business rules (enforced in `src/services` + `src/lib`)

**Appointment lifecycle** (`lib/lifecycle.js`)

| From | Allowed next |
|---|---|
| Pending | Confirmed, Declined, Cancelled |
| Confirmed | Completed, Cancelled, No-show |
| Completed / Cancelled / Declined / No-show | final |

* A booking starts as Pending, or as Confirmed when the doctor enabled auto-confirm.
* An appointment can't be marked Completed or No-show before its date.
* Rescheduling returns it to Pending (or Confirmed with auto-confirm).
* A patient can't hold two overlapping active bookings, and the doctor's slot is re-checked at booking time.

**Slot engine** (`lib/schedule.js`): slots come from the weekday's hours, stepping by the doctor's slot length. They skip breaks, blocked dates and disabled days, and remove time taken by Pending or Confirmed bookings. For today, a slot must start more than 15 minutes from now. "Next available" searches up to 21 days ahead and drives the "soonest" sort and the availability filters. Bookings open 14 days ahead.

---

## Architecture

```
src/
  main.jsx               Router (browser or hash) + providers: Toast → I18n → Catalog → Auth
  App.jsx                Route tree; every page is lazy-loaded
  routes/guards.jsx      RequireAuth(roles), GuestOnly, RoleRedirect
  context/               AuthContext, CatalogContext, ToastContext, I18nContext
  services/              The only code that touches data
    db.js                browser copy of API data (starts empty), ApiError, which copied user is signed in
    serializers.js       the shapes the pages use
    http.js              fetch wrapper for clinicfinder-api (Bearer token)
    api/                 one adapter per API area (authApi, careApi, adminApi, lookups, bridge…)
    authService, doctorService, appointmentService, prescriptionService,
    userService, adminService, catalogService
  lib/                   constants (fixed enums only – no data), dates, schedule, lifecycle,
                         validators, allergies, format, i18n
  hooks/                 useAsync, useDebounce, useFocusTrap, useUnsavedGuard, useDismiss…
  components/
    ui/                  Button, Field/Input/Select/Switch, Modal/Drawer/ConfirmDialog, Tabs,
                         Segmented, ChipSelect, CodeInput, PasswordStrength, Badges, Skeletons, PulseLine…
    layout/              PublicLayout, AuthLayout, DashboardLayout, Brand, navConfig, menus
    shared/              DoctorCard, SlotPicker, BookingFlow, PrescriptionDocument, AppointmentBits,
                         MedicationCombo, ErrorBoundary…
    3d/                  HeroScene (React Three Fiber), HeroVisual (lazy + static fallback)
  pages/{public,auth,patient,doctor,admin,common}/
  styles/globals.css     Design tokens, components, print stylesheet, reduced motion
```

### Where the data comes from

Every service reads and writes **clinicfinder-api** (PostgreSQL): accounts, profiles, the doctor's week, free slots,
appointments, prescriptions, reviews, notifications, admin figures, users, places, clinics and the catalog. The adapters
in `src/services/api/` map the API's answers to the shapes the pages use.

* **Reference lists** – `CatalogContext` loads `GET /lookups` before any page is shown, and every form and filter reads
  its options from it (`useCatalog()`). `lib/constants.js` holds the fixed values the code branches on (roles, statuses,
  weekdays) and the prescription durations; the allergy dictionary is in `lib/allergies.js`. Admins change the lists in the admin pages; the website picks them up on the next load.
* **The browser copy** (`services/db.js`) starts empty and only ever holds what the API returned (the signed-in user, the
  doctors shown, the catalog), so pages can share it. It is never the source of truth: every change goes to the API first.
* Failures are thrown as `ApiError(message, status, fields)`, so loading, error and inline-validation states work the same everywhere.
* The few checks done in the browser (required fields, phone format…) only show the message under the field before a
  request; the API checks every rule again.

---

## Design notes

* **Identity:** Instrument Serif display headings, Inter Tight body text, Noto Sans Arabic for RTL (all self-hosted through `@fontsource`, with no third-party font requests). Teal, emerald and soft blue on cool near-white.
* **Signature motif:** an animated ECG trace. It's the brand mark and the booking progress bar, and it runs under the hero heart.
* **3D:** fully procedural (no external models or HDR files). It pauses when off screen, caps the device pixel ratio, and falls back to a static SVG when reduced motion is on or WebGL is missing.
* **Charts:** a categorical palette checked for colour-vision-deficiency separation, with legends, hover tooltips and a table view.

## Security in the browser

- **Sign-in:** the API keeps the token in an `HttpOnly; Secure; SameSite=Strict` cookie (`__Host-cf_session`).
  - Nothing secret is stored in localStorage or sessionStorage. `clinicfinder_signed_in` only says "this browser has signed in".
  - Every request is sent with `credentials: 'include'` (`src/services/http.js`).
- **CSRF:** the `X-CSRF-Token` answer header is kept in memory and sent back on every POST, PUT, PATCH and DELETE. If it is missing (`403 CSRF_TOKEN_INVALID`), the website fetches it once and retries.
- **XSS:**
  - Everything is shown as React text, with no `dangerouslySetInnerHTML`.
  - Map popups and tooltips are escaped.
  - Links built from data must be http(s) (`src/lib/safe-url.js`).
  - The build (`npm run build`) adds a Content Security Policy `<meta>` tag (`vite.config.js`): scripts only from the site itself, requests only to the site and `VITE_API_URL`.
- **Your host** should also send `frame-ancestors 'none'` (or `X-Frame-Options: DENY`) and HSTS headers. See the API README, "Browser security".

## Loading data from the API

- **One request per need.** Pages ask the API for what they show: one page of a list, or only the totals.
  - Signing in loads the user, notifications and the first page's data, never a whole table.
  - The clinic picker searches the server (`GET /lookups/clinics`), so the website never holds every clinic.
- **Caching.** Requests use `cache: 'no-cache'`: the browser sends the ETag of its copy, the API answers `304 Not Modified` when nothing changed, and the copy is reused. Identical requests made at the same moment share one call (`src/services/http.js`).
- **404.** An unknown address or a record that does not exist (a deleted doctor, a wrong prescription id) shows the 404 screen (`components/shared/NotFoundView.jsx`).
  - The website's host should answer unknown files with `index.html`, which the router then shows as the 404 page.

## Localization (English, French, Arabic)

Every visible string goes through `tx()` in `src/lib/i18n.js`, which uses the **English text as the key**:

```jsx
<Button>{tx('Save changes')}</Button>
tx('{0} doctors found', { 0: total })
```

* Dictionaries: `src/lib/locales/fr.js` and `src/lib/locales/ar.js` (about 1,350 entries each). A missing entry falls back to English, so nothing breaks while a translation is pending.
* Placeholders (`{0}`, `{n}`) are checked by a unit test, which also checks that both dictionaries contain the same keys.
* Dates, times and prices follow the language: French uses 24-hour times (`14:30`) and `80 $`, Arabic uses Arabic month names, `2:30 م` and Latin digits (the usual practice in Lebanon). Arabic also flips the whole layout to right-to-left.
* Specialties, governorates, cities, statuses, weekdays, insurers, notifications and the admin activity log are translated when displayed. Notifications are stored in English with their variables, so the person who reads one sees it in their own language.
* The language chosen on a device is kept when you sign in and saved to your account; a new device uses the account's saved language.

* **Mixed-direction text in Arabic.** Latin values interpolated by `tx()` (doctor and patient names, clinics) are wrapped in Unicode isolates (U+2068…U+2069), so punctuation stays on the correct side: «مساء الخير، Nadine.» instead of «.Nadine». Free-text data rendered outside `tx()` (clinic names, addresses) is wrapped in `<bdi>`.
* **Charts in Arabic.** Recharts draws SVG text that breaks under `dir="rtl"`, so each chart sits in a `dir="ltr"` box and is mirrored instead: reversed X axis, category labels on the right, and value labels past the outer end of each bar.

**Adding a string:** write it in English inside `tx()`, then add the same key with its translation to both `fr.js` and `ar.js`.

**Checking coverage:**

```bash
# Pseudo-localization: lists any visible text that doesn't go through tx()
node scripts/i18n-audit.mjs pseudo
# Lists text that is identical in English and French (or Arabic), i.e. probably untranslated
node scripts/i18n-audit.mjs fr
node scripts/i18n-audit.mjs ar
```

The audit expects the dev server on port 5173 and Chrome at `/usr/bin/google-chrome` (or `CHROME_PATH`). You can also turn on pseudo mode by hand with `localStorage.clinicfinder_pseudo = '1'`, which wraps every translated string in ⟦…⟧.

## Accessibility

Labelled fields with inline errors (`aria-invalid`, `role="alert"`), focus-trapped modals and drawers that close with Esc and restore focus, a skip link, keyboard-navigable tabs and code input, visible focus rings, confirmation before destructive actions, skeleton loaders, empty states that suggest a next step, an error boundary per page, reduced-motion support, layouts down to 360 px, and a print stylesheet for prescriptions.

## Changes in this release

**Patient sign-up is now two steps.** After creating an account, a patient is taken to `/welcome` to complete a health profile:
date of birth, governorate → city, blood type ("I don't know" allowed), insurance with policy number, and allergies.
For allergies, the patient either lists them or ticks "I have no known allergies", so an empty list is never mistaken for "none".
Until the profile is saved, every patient page redirects to `/welcome` (guard: `RequireAuth` + `needsOnboarding`), including after a refresh.
The page offers "Sign out" instead of "Back". Existing and seeded patients are not affected. All the fields, now including governorate and city,
can be edited later in Settings → Health. Service: `userService.completeOnboarding()`, which validates server-side.

**Doctor practice profile.** The photo upload is removed, and the name is no longer editable there. It is shown read-only beside the initials,
with a link to Settings. `updateMyDoctorProfile` ignores `name` and `photo`, and any picture stored by an older version is no longer shown,
so every doctor now appears with initials.

**Live name preview (Settings → Profile).** While you type your name, the name beside the avatar is rebuilt on every keystroke and the initials
update immediately. Latin names animate letter by letter. Arabic animates word by word, because splitting Arabic per letter would break the letter joining.
A "Preview" badge shows until you save. For doctors, the preview applies the same "Dr." rule as the server. Reduced-motion settings turn the animation off.

**Prescriptions: diagnosis and follow-up.**
* *Primary diagnosis* is required (3–200 characters).
* *Follow-up* is optional: switch it on, pick a date (tomorrow to one year ahead, with quick picks for 1 week, 2 weeks, 1 month and 3 months) and add an optional note.
* Both are validated in the form and in `createPrescription`, stored on the prescription, and shown in the preview, the prescription page and the printed / PDF version.
  The follow-up box prints with its tint (`print-color-adjust: exact`).
* The prescription lists show the diagnosis (doctor: new column; patient: under the medications) and the follow-up date. Search also matches diagnoses.
* The patient's "New prescription" notification mentions the follow-up date, formatted in the reader's language (`@@date:` token).
* The public `/verify` page still shows only validity, the doctor and the date. **The diagnosis is never exposed there.**

**Also fixed:** the allergies text box (in onboarding and in Settings → Health) had no accessible label, because the label pointed at its wrapper.
In Arabic, directional arrows and chevrons are now mirrored. The linked-appointment dropdown now translates the status.

## Final UI review (fixes)

Applied on top of the animation and language release, with no change to business rules:

* **Arabic:** admin charts (demand by specialty, doctors by governorate, appointments per day) and the patient visit-history chart are mirrored, and their labels are no longer clipped. Greetings and clinic/address lines with Latin names keep their punctuation on the correct side.
* **Translations:** added the missing `to` (Availability page) and the chart tooltip units (`bookings`, `doctors`) in French and Arabic.
* **Mobile:** single-column grid breakpoints now use `minmax(0, 1fr)`. Wide scrolling children (date strip, tabs) previously stretched the doctor profile page to 1030 px on a 390 px phone.
* **Phones, frozen screen after using the menu:** inside the slide-out menu, the active-item highlight used a framer-motion shared `layoutId`. Tapping a link to another page moved that highlight while the drawer was closing, so `AnimatePresence` never finished removing the drawer's invisible full-screen overlay. It kept catching every tap (and kept page scrolling locked). The drawer now uses a plain highlight; the sliding one stays on the desktop sidebar. As a safety net, every overlay (drawer and modal) stops receiving taps as soon as it starts closing. Covered by `tests/e2e/mobile-nav.spec.js` (touch emulation, every menu link, all three roles).
* **Tests:** `tests/e2e/layout.spec.js` checks that key pages fit a phone screen in English and Arabic, and that Arabic chart labels stay inside their panel. The i18n unit test covers bidi isolation.

## Known limitations

* Text people type themselves (a doctor's edited bio, a rejection reason, a blocked-date note) stays in the language it was written in. 
* Video consultations can be booked and are flagged, but no video provider is integrated.
* SMS notifications are not sent. Emails are sent by the API (`MAIL_TRANSPORT=smtp`); in-app notifications (the bell) are live.

## Changes from the documentation

* `/` shows a public landing page to guests; the documentation redirects guests to `/login`. Signed-in users are still redirected to their role's home.
* Added public routes: `/find`, `/doctors/:id`, `/verify/:code`. Added `/patient/prescriptions/:id`, `/doctor/prescriptions/:id` and `/admin/settings`.
