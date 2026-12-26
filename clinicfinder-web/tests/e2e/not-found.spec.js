// not-found.spec.js – unknown addresses and records that do not exist show the 404 screen.
import { test, expect } from '@playwright/test';
import { API_URL } from '../../playwright.config.js';

for (const path of ['/no-such-page', '/doctors/d_api_999999', '/doctors/not-a-doctor']) {
  test(`${path} shows the 404 screen`, async ({ page }) => {
    await page.goto(path);
    const screen = page.locator('[data-status="404"]');
    await expect(screen).toBeVisible();
    await expect(screen.getByText('404', { exact: true })).toBeVisible();
    await expect(screen.getByText('Error 404 – Not found')).toBeVisible();
    await expect(page).toHaveTitle(/404/);
  });
}

test('the API answers 404 for an unknown route and 405 for a wrong method', async () => {
  const unknown = await fetch(`${API_URL}/no-such-route`);
  expect(unknown.status).toBe(404);
  expect((await unknown.json()).error.code).toBe('ROUTE_NOT_FOUND');
  const wrong = await fetch(`${API_URL}/lookups`, { method: 'DELETE' });
  expect(wrong.status).toBe(405);
  expect(wrong.headers.get('allow')).toContain('GET');
});
