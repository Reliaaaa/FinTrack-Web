import { test, expect } from '@playwright/test';

for (const width of [375, 1440]) {
  test(`login menawarkan pemulihan OTP dan rute legacy tetap 404 pada ${width} px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/v1/bootstrap', route => route.fulfill({
      status: 401,
      json: { configured: true, authOptions: { google: false } },
    }));
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Selamat datang kembali' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Masuk ke Dasbor' })).toBeVisible();
    await page.getByRole('button', { name: 'Lupa kata sandi?' }).click();
    await expect(page.getByRole('heading', { name: 'Lupa kata sandi?' })).toBeVisible();
    await expect(page.getByLabel('Alamat email')).toBeVisible();
    expect((await request.get('/reset')).status()).toBe(404);
    expect((await request.get('/reset-password')).status()).toBe(404);
    expect((await request.post('/api/v1/auth/forgot-password')).status()).toBe(404);
    expect((await request.post('/api/v1/auth/reset-password')).status()).toBe(404);
  });
}
