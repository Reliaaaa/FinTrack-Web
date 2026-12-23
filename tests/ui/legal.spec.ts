import { test, expect } from '@playwright/test';

test('public home, login and register expose crawlable legal links; settings links remain visible', async ({ page }) => {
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

    await page.goto('/settings?mode=lokal');
    await expect(page.getByRole('heading', { name: 'Pengaturan' })).toBeVisible();
    const settingsLinks = page.locator('.public-legal-notice');
    await expect(settingsLinks.locator('a[href="/privacy"]')).toBeVisible();
    await expect(settingsLinks.locator('a[href="/terms"]')).toBeVisible();
    await settingsLinks.locator('a[href="/privacy"]').click();
    await expect(page).toHaveURL(/\/privacy$/);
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
