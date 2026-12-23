// Before the browser tests: refill the test database with the fixed test accounts (clinicfinder-api
// scripts/e2e-seed.js) and empty the saved-emails folder.
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { API_DIR, OUTBOX } from '../../playwright.config.js';

export default function globalSetup() {
  if (!process.env.E2E_DATABASE_URL) throw new Error('Set E2E_DATABASE_URL to a test database whose name ends in _test (see README → Automated tests).');
  rmSync(OUTBOX, { recursive: true, force: true });
  const r = spawnSync('node', ['scripts/e2e-seed.js'], { cwd: API_DIR, stdio: 'inherit', env: process.env, shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error('Could not prepare the test database (scripts/e2e-seed.js failed).');
}
