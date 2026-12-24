import { expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUTBOX } from '../../playwright.config.js';

// The fixed accounts created by clinicfinder-api scripts/e2e-seed.js (all fictional)
export const PASSWORD = 'E2e#Pass2026';
const at = (name) => `${name}@test.clinicfinder.invalid`;
export const ACCOUNTS = {
  Patient: at('rana'),          // Rana Khoury – allergic to penicillin, has visits and a prescription
  Doctor: at('karim'),          // Dr. Karim Nassar – General Practice, two pending requests
  Rami: at('rami'),             // Dr. Rami Haddad – Cardiology, one pending request
  Admin: at('e2e.admin'),
  Nadine: at('nadine'),         // suspended by a test
  ResetMe: at('reset.me'),      // changes its password in a test
  // these tests save another language to the account, so they never share an account with other tests
  LangPatient: at('lang.patient'), LangDoctor: at('lang.doctor'),
  LayoutEn: at('layout.en'), LayoutAr: at('layout.ar'), AdminAr: at('admin.ar'),
};

/** After sign-up the API may first ask for what is still missing (Settings, ?welcome=1) – both are fine */
export const AFTER_SIGNUP = { patient: /\/patient(\/settings\?tab=health&welcome=1)?$/, doctor: /\/doctor(\/profile\?welcome=1)?$/ };

export async function signIn(page, email, password = PASSWORD) {
  if (!new URL(page.url() === 'about:blank' ? 'http://x/' : page.url()).pathname.startsWith('/login')) await page.goto('/login');
  // by field type, so it works whatever language the page is in
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('form button[type="submit"]').first().click();
}

export async function loginAs(page, role) {
  await signIn(page, ACCOUNTS[role]);
  await expect(page).toHaveURL(new RegExp(`/${role.toLowerCase()}$`));
}

export async function toast(page, text) {
  await expect(page.getByRole('region', { name: 'Notifications' }).getByText(text).first()).toBeVisible();
}

/** The 6-digit code in the latest email the API sent to `to` (saved in the outbox folder) */
export async function emailCode(to, { since = 0 } = {}) {
  let found = null;
  await expect.poll(() => {
    let files = [];
    try { files = readdirSync(OUTBOX).filter((f) => f.endsWith('.json')).sort(); } catch { /* not created yet */ }
    const mails = files.map((f) => JSON.parse(readFileSync(join(OUTBOX, f), 'utf8')))
      .filter((m) => m.to === to && Date.parse(m.at) >= since);
    found = mails.at(-1)?.text.match(/\b(\d{6})\b/)?.[1] ?? null;
    return found;
  }, { message: `an email with a code to ${to}`, timeout: 15_000 }).not.toBeNull();
  return found;
}

/** Type a 6-digit code into the code boxes */
export async function typeCode(page, code) {
  await page.getByLabel('Digit 1').focus();
  await page.keyboard.type(code);
}

/** Sign-up step 1 + the emailed code: lands on the next step (/welcome for patients, /doctor for doctors) */
export async function confirmEmail(page, email, since) {
  await expect(page).toHaveURL(/\/verify-email/);
  await typeCode(page, await emailCode(email, { since }));
  await page.getByRole('button', { name: 'Confirm email' }).click();
}

/** A doctor's profile id ('d_api_7'), found through the public search */
export async function doctorId(page, name) {
  await page.goto(`/find?q=${encodeURIComponent(name)}`);
  const link = page.locator('.doc-card h3 a', { hasText: name }).first();
  await expect(link).toBeVisible();
  return (await link.getAttribute('href')).split('/').pop();
}

/** Step 2 of patient sign-up: fill the health profile and land on the dashboard. */
export async function completeHealthProfile(page, { allergies = [] } = {}) {
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByLabel('Date of birth').fill('1992-03-14');
  await page.getByLabel('Governorate').selectOption('beirut');
  await page.getByLabel('City').selectOption('Hamra');
  if (allergies.length) {
    for (const a of allergies) { await page.getByLabel('Allergies', { exact: true }).fill(a); await page.getByLabel('Allergies', { exact: true }).press('Enter'); }
  } else {
    await page.getByLabel('I have no known allergies').check();
  }
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page).toHaveURL(AFTER_SIGNUP.patient);
}
