import { test, expect } from '@playwright/test';

test('public home, login and register expose crawlable legal links', async ({ page }) => {
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ configured: true, error: 'Masuk untuk melanjutkan' }) }));
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ['/', '/login']) {
      await page.goto(path);
      const legalLinks = page.locator('.public-legal-notice');
      await expect(legalLinks.locator('a[href="/privacy"]')).toBeVisible();
      await expect(legalLinks.locator('a[href="/terms"]')).toBeVisible();
      await legalLinks.locator('a[href="/privacy"]').click();
      await expect(page).toHaveURL(/\/privacy$/);
    }

    await page.goto('/login');
    await page.getByRole('button', { name: 'Daftar gratis' }).click();
    await expect(page.getByRole('heading', { name: 'Daftar akun FinTrack' })).toBeVisible();
    const registerLinks = page.locator('.public-legal-notice');
    await expect(registerLinks.locator('a[href="/privacy"]')).toBeVisible();
    await expect(registerLinks.locator('a[href="/terms"]')).toBeVisible();
    await registerLinks.locator('a[href="/terms"]').click();
    await expect(page).toHaveURL(/\/terms$/);

  }
});

test('privacy and terms remain readable on mobile in light and dark themes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: 'dark' });
  for (const [path, title] of [['/privacy', 'Kebijakan Privasi'], ['/terms', 'Ketentuan Layanan']]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await page.evaluate(() => localStorage.setItem('fintrack-theme', 'dark'));
    await page.reload();
    await expect.poll(() => page.locator('html').getAttribute('data-theme')).toBe('dark');
    const darkStyle = await page.locator('.legal-page').evaluate(element => ({
      background: getComputedStyle(element).backgroundColor,
      width: document.documentElement.scrollWidth,
      viewport: innerWidth,
    }));
    expect(darkStyle.width).toBeLessThanOrEqual(darkStyle.viewport);
    await page.evaluate(() => localStorage.setItem('fintrack-theme', 'light'));
    await page.reload();
    await expect.poll(() => page.locator('html').getAttribute('data-theme')).toBe('light');
    const lightBackground = await page.locator('.legal-page').evaluate(element => getComputedStyle(element).backgroundColor);
    expect(darkStyle.background).not.toBe(lightBackground);
  }
});

test('signed-in settings has legal links without adding a footer to app sections', async ({ page }) => {
  const user = { id: '550e8400-e29b-41d4-a716-446655440000', name: 'FinTrack QA' };
  const data = { name: user.name, wallets: [], entries: [], budgets: [], recurring: [] };
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ json: { configured: true, user, version: '1', data } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user } }));
  await page.route('**/api/v1/auth/account', route => route.fulfill({ json: { accountId: user.id, hasPassword: true } }));
  await page.route('**/api/v1/auth/accounts', route => route.fulfill({ json: { googleLinked: false, googleEmail: null, passwordEnabled: true } }));

  for (const path of ['/settings', '/transactions', '/wallets']) {
    await page.goto(path);
    await expect(page.locator('.public-legal-notice')).toHaveCount(0);
    if (path === '/settings') {
      await expect(page.getByRole('heading', { name: 'Legal' })).toBeVisible();
      const legalSection = page.getByRole('navigation', { name: 'Dokumen hukum FinTrack' });
      await expect(legalSection.getByRole('link', { name: 'Ketentuan Layanan' })).toBeVisible();
      await expect(legalSection.getByRole('link', { name: 'Kebijakan Privasi' })).toBeVisible();
      await legalSection.getByRole('link', { name: 'Kebijakan Privasi' }).click();
      await expect(page).toHaveURL(/\/privacy$/);
      await page.goBack();
      await expect(page.getByRole('heading', { name: 'Legal' })).toBeVisible();
    }
  }
});

test('public home legal notice follows authentication and client section navigation', async ({ page }) => {
  const user = { id: '550e8400-e29b-41d4-a716-446655440000', name: 'FinTrack QA' };
  const data = { name: user.name, wallets: [], entries: [], budgets: [], recurring: [] };
  let signedIn = true;
  await page.route('**/api/v1/bootstrap', route => signedIn
    ? route.fulfill({ json: { configured: true, user, version: '1', data } })
    : route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ configured: true, error: 'Masuk untuk melanjutkan' }) }));
  await page.route('**/api/v1/auth/me', route => signedIn ? route.fulfill({ json: { user } }) : route.fulfill({ status: 401, json: { error: 'unauthenticated' } }));
  await page.route('**/api/v1/auth/account', route => route.fulfill({ json: { accountId: user.id, hasPassword: true } }));
  await page.route('**/api/v1/auth/accounts', route => route.fulfill({ json: { googleLinked: false, googleEmail: null, passwordEnabled: true } }));

  await page.goto('/');
  await expect(page.locator('.public-legal-notice')).toHaveCount(0);
  await page.getByRole('button', { name: 'Pengaturan', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Legal' })).toBeVisible();
  await expect(page.locator('a[href="/privacy"]')).toHaveCount(1);
  await expect(page.locator('.public-legal-notice')).toHaveCount(0);

  signedIn = false;
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Masuk' })).toBeVisible();
  await expect(page.locator('.public-legal-notice')).toBeVisible();
  await page.goto('/');
  await expect(page.locator('.public-legal-notice')).toBeVisible();
});
