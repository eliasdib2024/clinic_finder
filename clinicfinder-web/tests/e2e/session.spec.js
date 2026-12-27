// session.spec.js – one server-side session per account, signed out after a day without activity.
import { test, expect } from '@playwright/test';
import { signIn, toast } from './helpers.js';
import { API_URL } from '../../playwright.config.js';

const EMAIL = 'session.web@test.clinicfinder.invalid';
const DAY = 24 * 60 * 60 * 1000;
// The sign-in token is in an HttpOnly cookie: the page cannot read it, only the browser context can
const sessionCookie = async (page) => (await page.context().cookies()).find((c) => /cf_session$/.test(c.name));
const token = async (page) => { const c = await sessionCookie(page); return c && `${c.name}=${c.value}`; };
const meWith = (cookie) => fetch(`${API_URL}/auth/me`, { headers: { Cookie: cookie, Accept: 'application/json' } });

// The tests share one account, and each sign-in replaces the previous session: one at a time
test.describe.configure({ mode: 'serial' });

test('the sign-in token is in an HttpOnly, Secure, SameSite=Strict cookie that scripts cannot read', async ({ page }) => {
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/patient/);
  const c = await sessionCookie(page);
  expect(c.name).toBe('__Host-cf_session');
  expect(c.httpOnly).toBe(true);
  expect(c.secure).toBe(true);
  expect(c.sameSite).toBe('Strict');
  expect(await page.evaluate(() => document.cookie)).not.toContain('cf_session');
  // nothing that looks like a token in the page's storage
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toContain(c.value);
  expect(stored).not.toMatch(/eyJ[\w-]+\.[\w-]+\./);
});

test('a script typed into a name is shown as text, never run', async ({ page }) => {
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/patient/);
  let alerted = false;
  page.on('dialog', async (d) => { alerted = true; await d.dismiss(); });
  const payload = 'Session <img src=x onerror=alert(1)>';
  const r = await page.evaluate(async ([url, name]) => {
    const me = await fetch(`${url}/auth/me`, { credentials: 'include' });
    const res = await fetch(`${url}/users/me`, { method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.headers.get('X-CSRF-Token') }, body: JSON.stringify({ name }) });
    return res.status;
  }, [API_URL, payload]);
  expect(r).toBe(200);
  await page.reload();
  await expect(page.getByText(payload).first()).toBeVisible();
  expect(await page.locator('img[src="x"]').count()).toBe(0);
  expect(alerted).toBe(false);
  await page.evaluate(async (url) => {   // put the name back
    const me = await fetch(`${url}/auth/me`, { credentials: 'include' });
    await fetch(`${url}/users/me`, { method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.headers.get('X-CSRF-Token') }, body: JSON.stringify({ name: 'Session Browser' }) });
  }, API_URL);
});

test('a page on another site cannot use the session (SameSite cookie, Origin check)', async ({ page }) => {
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/patient/);
  // the request a malicious page would make: same browser, signed in, but from another origin
  const r = await page.evaluate(async (url) => {
    const res = await fetch(`${url}/users/me`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{"language":"fr"}' });
    return res.status;
  }, API_URL);
  expect(r).toBe(403);   // no CSRF token → refused, even from the website itself
  const forged = await fetch(`${API_URL}/auth/login`, { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: 'E2e#Pass2026' }) });
  expect(forged.status).toBe(403);
});

test('a day without activity signs the website out, with the reason', async ({ page }) => {
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/patient/);
  const old = await token(page);
  // the browser last saw the user more than a day ago
  await page.evaluate((t) => localStorage.setItem('clinicfinder_last_activity', String(t)), Date.now() - DAY - 60_000);
  await page.reload();
  await expect(page).toHaveURL(/\/login/);
  await toast(page, 'You were signed out after a day without activity. Please sign in again.');
  // …and the session was ended on the server too
  const r = await meWith(old);
  expect(r.status).toBe(401);
  expect((await r.json()).error.code).toBe('AUTH_SESSION_ENDED');
});

test('signing in on another device signs this one out', async ({ page, browser }) => {
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/patient/);

  const other = await browser.newContext();
  const phone = await other.newPage();
  await signIn(phone, EMAIL);
  await expect(phone).toHaveURL(/\/patient/);

  await page.getByRole('link', { name: /appointments/i }).first().click();   // the next request is refused
  await expect(page).toHaveURL(/\/login/);
  await toast(page, 'Your account was signed in on another device, so you were signed out here. Please sign in again.');
  await other.close();
});

test('signing out ends the session on the server', async ({ page }) => {
  await signIn(page, EMAIL);
  await expect(page).toHaveURL(/\/patient/);
  const old = await token(page);
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  const r = await meWith(old);
  expect(r.status).toBe(401);
  expect((await r.json()).error.code).toBe('AUTH_SESSION_ENDED');
});

test('two open tabs stay in sync without a request loop', async ({ browser }) => {
  const ctx = await browser.newContext();
  let me = 0;
  ctx.on('request', (r) => { if (r.url().endsWith('/auth/me')) me += 1; });
  const tab1 = await ctx.newPage();
  const tab2 = await ctx.newPage();
  await tab2.goto('/');                     // a tab left open from earlier
  await signIn(tab1, EMAIL);
  await expect(tab1).toHaveURL(/\/patient/);
  me = 0;
  await tab1.waitForTimeout(5000);
  expect(me).toBeLessThanOrEqual(3);        // was hundreds: the tabs kept waking each other up
  // signing in in one tab signed in the other…
  await tab2.goto('/patient');
  await expect(tab2).toHaveURL(/\/patient/);
  // …and signing out in one tab signs out the other
  await tab1.getByRole('button', { name: 'Account menu' }).click();
  await tab1.getByRole('menuitem', { name: 'Sign out' }).click();
  await tab1.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(tab1).toHaveURL(/\/login/);
  await expect(tab2).toHaveURL(/\/login/);
  me = 0;
  await tab1.waitForTimeout(3000);
  expect(me).toBeLessThanOrEqual(2);
  await ctx.close();
});
