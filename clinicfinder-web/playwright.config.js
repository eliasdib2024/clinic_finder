import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';

// Browser tests run against the REAL API and a dedicated test database – there is no demo data any more.
//   E2E_DATABASE_URL  a PostgreSQL database whose name ends in _test (it is emptied and refilled on every run)
//   E2E_API_DIR       where clinicfinder-api is (default: the folder next to this one named clinicfinder-api, else api)
// The API is started on port 3100 with NODE_ENV=test (no rate limits) and its emails saved to a folder,
// so the tests can read sign-up and password-reset codes. See README → "Automated tests".
// Uses an installed Chrome if CHROME_PATH is set, otherwise Playwright's bundled Chromium
// (run `npx playwright install chromium` once).
const executablePath = process.env.CHROME_PATH || undefined;
export const API_DIR = resolve(process.env.E2E_API_DIR || ['../clinicfinder-api', '../api'].find((d) => existsSync(join(d, 'src', 'server.js'))) || '../clinicfinder-api');
export const OUTBOX = join(tmpdir(), 'clinicfinder-e2e-outbox');
const API_PORT = 3100;
export const API_URL = `http://localhost:${API_PORT}/api/v1`;
const WEB = 'http://localhost:5179';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.js',
  use: {
    baseURL: WEB,
    viewport: { width: 1360, height: 900 },
    launchOptions: { executablePath },
    trace: 'retain-on-failure',
    // Reduced motion swaps the WebGL hero for its static fallback and shortens animations,
    // which keeps parallel runs fast on CI machines without a GPU.
    reducedMotion: 'reduce',
  },
  // An account has ONE sign-in session (a new sign-in signs out the previous one), so the tests that use
  // the shared seeded accounts (Rana, Dr. Karim, Dr. Rami, the admin) run one at a time; tests with
  // accounts of their own still run in parallel.
  projects: [
    {
      name: 'shared-accounts',
      testMatch: /(admin|auth|doctor|patient|server-lists|validation|mobile-nav|navigation)\.spec\.js$/,
      workers: 1,
    },
    { name: 'own-accounts', testIgnore: /(admin|auth|doctor|patient|server-lists|validation|mobile-nav|navigation)\.spec\.js$/ },
  ],
  webServer: [
    {
      command: 'node src/server.js',
      cwd: API_DIR,
      url: `http://localhost:${API_PORT}/health`,
      reuseExistingServer: false,
      env: {
        NODE_ENV: 'test', PORT: String(API_PORT), DATABASE_URL: process.env.E2E_DATABASE_URL || '', LOG_LEVEL: 'warn',
        CORS_ORIGIN: WEB, APP_URL: WEB, MAIL_TRANSPORT: 'console', MAIL_OUTBOX_DIR: OUTBOX, TRUST_PROXY: '0',
      },
      timeout: 60_000,
    },
    {
      command: 'npx vite --port 5179 --strictPort',
      url: WEB,
      reuseExistingServer: false,
      env: { VITE_API_URL: `http://localhost:${API_PORT}/api/v1` },
      timeout: 60_000,
    },
  ],
});
