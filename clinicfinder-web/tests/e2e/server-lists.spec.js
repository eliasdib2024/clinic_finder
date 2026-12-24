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

test('an invalid page size is refused by the API with a specific code and the field', async ({ page }) => {
  await loginAs(page, 'Doctor');
  const res = await page.request.get('http://localhost:3100/api/v1/directory/doctors?pageSize=500');
  expect(res.status()).toBe(422);
  const body = await res.json();
  expect(body.success).toBe(false);
  expect(body.error.code).toBe('DOCTOR_SEARCH_INVALID_QUERY');
  expect(body.error.details[0].field).toBe('pageSize');
});
