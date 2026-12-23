import { expect, test, type Page } from '@playwright/test';

const user = { id: '550e8400-e29b-41d4-a716-446655440000', name: 'QA Google' };
const password = 'ValidPassword123!';

async function openGoogleLinkSettings(page: Page) {
  const data = { name: user.name, wallets: [], entries: [], budgets: [], recurring: [] };
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ json: { configured: true, user, version: '1', data } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user } }));
  await page.route('**/api/v1/auth/account', route => route.fulfill({ json: { accountId: user.id, hasPassword: true } }));
  await page.route('**/api/v1/auth/accounts', route => route.fulfill({ json: { googleLinked: false, googleEmail: null, passwordEnabled: true } }));
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Hubungkan Akun Google' }).click();
  const dialog = page.getByRole('dialog', { name: 'Konfirmasi kata sandi' });
  await dialog.getByLabel('Kata sandi').fill(password);
  return dialog;
}

test('Google link submits once as same-origin JSON, validates and opens Google URL', async ({ page }) => {
  let requests = 0;
  let submitted: unknown;
  await page.route('**/api/v1/auth/accounts/google/link', async route => {
    requests += 1;
    submitted = route.request().postDataJSON();
    await new Promise(resolve => setTimeout(resolve, 150));
    await route.fulfill({ json: { url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=fixture' } });
  });
  await page.route('https://accounts.google.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: 'Google mock' }));
  const dialog = await openGoogleLinkSettings(page);
  await dialog.getByRole('button', { name: 'Lanjutkan ke Google' }).dblclick();
  await expect(page).toHaveURL(/https:\/\/accounts\.google\.com\//);
  expect(requests).toBe(1);
  expect(submitted).toEqual({ password, callbackURL: '/settings?auth=google_linked' });
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
  let dialogAfterBack = page.getByRole('dialog', { name: 'Konfirmasi kata sandi' });
  if (!(await dialogAfterBack.isVisible())) {
    await page.getByRole('button', { name: 'Hubungkan Akun Google' }).click();
    dialogAfterBack = page.getByRole('dialog', { name: 'Konfirmasi kata sandi' });
  }
  await expect(dialogAfterBack.getByLabel('Kata sandi')).toHaveValue('');
});

test('Google link shows a retry wait from 429 Retry-After', async ({ page }) => {
  await page.route('**/api/v1/auth/accounts/google/link', route => route.fulfill({ status: 429, headers: { 'Retry-After': '125' }, json: { error: 'rate_limited' } }));
  const dialog = await openGoogleLinkSettings(page);
  await dialog.getByRole('button', { name: 'Lanjutkan ke Google' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Terlalu banyak permintaan. Coba lagi dalam 3 menit.');
  await expect(page).toHaveURL(/\/settings$/);
});

test('Google link rejects a redirect outside the Google origin', async ({ page }) => {
  let externalRequest = false;
  await page.route('**/api/v1/auth/accounts/google/link', route => route.fulfill({ json: { url: 'https://evil.example/path' } }));
  await page.route('https://evil.example/**', route => { externalRequest = true; return route.abort(); });
  const dialog = await openGoogleLinkSettings(page);
  await dialog.getByRole('button', { name: 'Lanjutkan ke Google' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Tautan Google tidak valid. Silakan coba lagi.');
  expect(externalRequest).toBe(false);
  await expect(page).toHaveURL(/\/settings$/);
});

test('Google link rejects unexpected HTTP redirects without following them', async ({ page }) => {
  let externalRequest = false;
  await page.route('**/api/v1/auth/accounts/google/link', route => route.fulfill({ status: 303, headers: { Location: 'https://evil.example/path' } }));
  await page.route('https://evil.example/**', route => { externalRequest = true; return route.abort(); });
  const dialog = await openGoogleLinkSettings(page);
  await dialog.getByRole('button', { name: 'Lanjutkan ke Google' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Gagal menghubungkan akun Google. Coba lagi.');
  expect(externalRequest).toBe(false);
  await expect(page).toHaveURL(/\/settings$/);
});

test('Google callback errors are mapped to safe Indonesian messages and removed from the URL', async ({ page }) => {
  const data = { name: user.name, wallets: [], entries: [], budgets: [], recurring: [] };
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ json: { configured: true, user, version: '1', data } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user } }));
  await page.route('**/api/v1/auth/account', route => route.fulfill({ json: { accountId: user.id, hasPassword: true } }));
  await page.route('**/api/v1/auth/accounts', route => route.fulfill({ json: { googleLinked: false, googleEmail: null, passwordEnabled: true } }));
  await page.goto('/settings?auth=google_link_error&reason=google_cancelled');
  await expect(page.locator('p[role="alert"]')).toHaveText('Proses Google dibatalkan. Anda dapat mencoba lagi.');
  await expect(page).toHaveURL(/\/settings$/);
});
