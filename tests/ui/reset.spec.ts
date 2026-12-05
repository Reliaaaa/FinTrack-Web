import { test, expect } from '@playwright/test';

for (const width of [375, 1440]) {
  test(`login tetap tersedia tanpa pemulihan kata sandi pada ${width} px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route('**/api/v1/bootstrap', route => route.fulfill({
      status: 401,
      json: { configured: true, authOptions: { google: false } },
    }));
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Selamat datang kembali' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Masuk ke Dasbor' })).toBeVisible();
    await expect(page.getByText(/lupa kata sandi/i)).toHaveCount(0);
    expect((await request.get('/reset')).status()).toBe(404);
    expect((await request.get('/reset-password')).status()).toBe(404);
  });
}
