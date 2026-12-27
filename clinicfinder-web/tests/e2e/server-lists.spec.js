// server-lists.spec.js – the pages ask the API for one page at a time, with the search, filters and sort,
// and never download a whole list to page, search, filter or sort it in the browser.
import { test, expect } from '@playwright/test';
import { loginAs } from './helpers';

const LISTS = /\/api\/v1\/(appointments|prescriptions|users|doctors|admin\/clinics|directory\/doctors|doctors\/me\/patients|reviews)\?/;

/** Every list request the page makes: { path, params } */
function watchLists(page) {
  const seen = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (r.method() === 'GET' && LISTS.test(r.url())) seen.push({ path: url.pathname.replace('/api/v1', ''), params: url.searchParams });
  });
  return seen;
}
// the page's own list request (the sidebar's badge also asks for a count, with pageSize=1)
const last = (seen, path) => [...seen].reverse().find((s) => s.path === path && s.params.get('pageSize') !== '1');
const pageSizeOk = (seen) => seen.every((s) => !s.params.get('pageSize') || Number(s.params.get('pageSize')) <= 100);

test('find a doctor: search, filters, sort and page go to the API', async ({ page }) => {
  const seen = watchLists(page);
  // (other specs rename doctors, so this searches by city)
  await page.goto('/find?q=Hamra&sort=fee-asc');
  await expect(page.getByRole('link', { name: /View profile and book/ }).first()).toBeVisible();
  const r = last(seen, '/directory/doctors');
  expect(r.params.get('q')).toBe('Hamra');
  expect(r.params.get('sortBy')).toBe('fee');
  expect(r.params.get('order')).toBe('asc');
  expect(r.params.get('page')).toBe('1');
  expect(r.params.get('pageSize')).toBe('12');
  // a search with no match: the API answers an empty page, the page says so
  await page.goto('/find?q=zzzz-nobody');
  await expect(page.getByText(/no doctors/i).first()).toBeVisible();
  expect(last(seen, '/directory/doctors').params.get('q')).toBe('zzzz-nobody');
  expect(pageSizeOk(seen)).toBe(true);
});

test('doctor appointments: the status tab and the search are sent to the API', async ({ page }) => {
  const seen = watchLists(page);
  await loginAs(page, 'Doctor');
  await page.goto('/doctor/appointments');
  await expect(page.getByRole('tab', { name: /Pending/ })).toBeVisible();
  await page.getByRole('tab', { name: /Pending/ }).click();
  await expect.poll(() => last(seen, '/appointments')?.params.get('status')).toBe('pending');
  expect(last(seen, '/appointments').params.get('sortBy')).toBe('date');
  await page.getByRole('searchbox').first().fill('Rana');
  await expect.poll(() => last(seen, '/appointments')?.params.get('q')).toBe('Rana');
  await expect(page).toHaveURL(/tab=pending/);   // the tab stays in the address
  expect(pageSizeOk(seen)).toBe(true);
});

test('patient appointments: each tab is one server scope with its own count', async ({ page }) => {
  const seen = watchLists(page);
  await loginAs(page, 'Patient');
  await page.goto('/patient/appointments?tab=past');
  await expect.poll(() => last(seen, '/appointments')?.params.get('scope')).toBe('past');
  await page.getByRole('tab', { name: /Cancelled/ }).click();
  await expect.poll(() => last(seen, '/appointments')?.params.get('scope')).toBe('cancelled');
  expect(last(seen, '/appointments').params.get('pageSize')).toBe('20');
  expect(pageSizeOk(seen)).toBe(true);
});

test('admin users and clinics: role, status and search are applied by the API', async ({ page }) => {
  const seen = watchLists(page);
  await loginAs(page, 'Admin');
  await page.goto('/admin/users?role=doctor');
  await expect.poll(() => last(seen, '/users')?.params.get('role')).toBe('doctor');
  await page.getByRole('searchbox').first().fill('Karim');
  await expect.poll(() => last(seen, '/users')?.params.get('q') || last(seen, '/users')?.params.get('search')).toBe('Karim');
  await expect(page.getByText('karim@test.clinicfinder.invalid')).toBeVisible();   // matched by email, whatever the name
  await page.goto('/admin/clinics');
  await expect.poll(() => last(seen, '/admin/clinics')?.params.get('page')).toBe('1');
  await page.getByRole('searchbox').first().fill('zzzz-none');
  await expect.poll(() => last(seen, '/admin/clinics')?.params.get('q')).toBe('zzzz-none');
  await expect(page.getByText('No clinics match')).toBeVisible();
  expect(pageSizeOk(seen)).toBe(true);
});

test('admin users: 10 per page, name A–Z by default; ‹ › and the sort menu load each page from the API', async ({ page }) => {
  const seen = watchLists(page);
  await loginAs(page, 'Admin');
  await page.goto('/admin/users');
  await expect.poll(() => last(seen, '/users')?.params.get('pageSize')).toBe('10');
  let p = last(seen, '/users').params;
  expect([p.get('page'), p.get('sortBy'), p.get('order')]).toEqual(['1', 'name', 'asc']);
  const rows = page.locator('table tbody tr');
  await expect(rows).toHaveCount(10);
  // names without the "Dr." title
  const namesOf = async () => rows.evaluateAll((trs) => trs.map((tr) => tr.querySelector('td .strong').textContent.replace(/^Dr\.?\s+/, '').trim()));
  const page1 = await namesOf();
  // the API sorts by the name without "Dr.", capitals ignored
  const collator = { compare: (a, b) => { const x = a.toLowerCase(); const y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; } };
  expect(page1).toEqual([...page1].sort(collator.compare));
  await expect(page.getByText(/^1–10 of \d+$/)).toBeVisible();

  // › asks the API for the next 10, nothing more
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect.poll(() => last(seen, '/users')?.params.get('page')).toBe('2');
  await expect(page).toHaveURL(/[?&]page=2/);
  await expect(page.getByText(/^11–20 of \d+$/)).toBeVisible();
  const page2 = await namesOf();
  expect(page2.some((n) => page1.includes(n))).toBe(false);
  expect(collator.compare(page1.at(-1), page2[0])).toBeLessThanOrEqual(0);

  // ‹ goes back to the first 10
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect.poll(() => last(seen, '/users')?.params.get('page')).toBe('1');
  await expect.poll(namesOf).toEqual(page1);

  // another sort starts again from page 1, sorted by the API
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect.poll(() => last(seen, '/users')?.params.get('page')).toBe('2');
  await page.getByLabel('Sort by').selectOption('name-desc');
  await expect.poll(() => last(seen, '/users')?.params.get('order')).toBe('desc');
  p = last(seen, '/users').params;
  expect([p.get('page'), p.get('sortBy')]).toEqual(['1', 'name']);
  await expect(page).toHaveURL(/[?&]sort=name-desc/);
  const desc = await namesOf();
  expect(desc).toEqual([...desc].sort(collator.compare).reverse());
  expect(pageSizeOk(seen)).toBe(true);
});

test('an invalid page size is refused by the API with a specific code and the field', async ({ page }) => {
  await loginAs(page, 'Doctor');
  const res = await page.request.get('http://localhost:3100/api/v1/directory/doctors?pageSize=500');
  expect(res.status()).toBe(422);
  const body = await res.json();
  expect(body.success).toBe(false);
  expect(body.error.code).toBe('DOCTOR_SEARCH_INVALID_QUERY');
  expect(body.error.details[0].field).toBe('pageSize');
});
