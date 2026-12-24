import { test, expect } from '@playwright/test';
import { loginAs, signIn, ACCOUNTS } from './helpers';

// Double validation: bad input is stopped in the website, before any request reaches the API
// (the API checks the same rules again – see clinicfinder-api).
async function recordWrites(page) {
  const writes = [];
  page.on('request', (r) => { if (r.url().includes('/api/v1/') && !['GET', 'OPTIONS'].includes(r.method())) writes.push(`${r.method()} ${r.url()}`); });
  return writes;
}

test('admin catalog: a 1-letter name is refused in the page', async ({ page }) => {
  await loginAs(page, 'Admin');
  await page.goto('/admin/catalog');
  const writes = await recordWrites(page);
  await page.getByRole('textbox', { name: /new specialty/i }).fill('R');
  await page.getByRole('button', { name: /add specialty/i }).click();
  await expect(page.getByText('Enter a name (2+ characters).')).toBeVisible();
  expect(writes).toEqual([]);
});

test('doctor declining a request needs a message, checked before sending', async ({ page }) => {
  await signIn(page, ACCOUNTS.Rami);
  await expect(page).toHaveURL(/\/doctor$/);
  await page.goto('/doctor/appointments?tab=pending');
  const writes = await recordWrites(page);
  await page.locator('.appt-card').first().getByRole('button', { name: 'Decline' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill('no');
  await dialog.getByRole('button', { name: 'Decline request' }).click();
  await expect(dialog.getByText('Please enter at least 3 characters.')).toBeVisible();
  expect(writes).toEqual([]);
  // typing is capped at the API's 300 characters
  await dialog.getByRole('textbox').fill('x'.repeat(400));
  await expect(dialog.getByRole('textbox')).toHaveValue('x'.repeat(300));
});

test('prescription: a follow-up in the past is refused in the page', async ({ page }) => {
  await loginAs(page, 'Doctor');
  await page.goto('/doctor/prescriptions/new');
  await page.getByRole('combobox', { name: 'Patient' }).selectOption({ label: 'Rana Khoury' });
  const writes = await recordWrites(page);
  await page.getByLabel('Primary diagnosis').fill('Sore throat');
  await page.getByLabel('Medication 1', { exact: true }).fill('Paracetamol 500 mg');
  await page.getByLabel('Dose', { exact: true }).fill('1 tablet');
  await page.getByLabel('Frequency', { exact: true }).selectOption('Twice daily');
  await page.getByLabel('Duration', { exact: true }).selectOption('5 days');
  await page.getByLabel('Schedule a follow-up visit').check();
  await page.getByLabel('Follow-up date', { exact: true }).fill('2020-01-01');
  await page.getByRole('button', { name: 'Sign & issue' }).click();
  await expect(page.getByText('The follow-up must be after today.')).toBeVisible();
  expect(writes).toEqual([]);
});
