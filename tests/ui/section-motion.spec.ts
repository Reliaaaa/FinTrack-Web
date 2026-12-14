import { expect, test } from '@playwright/test';
import { seedData } from '../../src/lib/finance';

test('kartu dasbor dan anggaran masuk bergiliran tanpa transisi seluruh halaman', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const view = page.getByRole('main').locator('.section-view');
  await expect(view.getByRole('heading', { name: /Selamat datang/ })).toBeVisible();
  await expect(view).toHaveCSS('animation-name', 'none');
  const dashboardCards = view.locator('.kpi-grid').first().locator('.card');
  await expect(dashboardCards.first()).toHaveCSS('animation-delay', '0s');
  await expect(dashboardCards.nth(1)).not.toHaveCSS('animation-delay', '0s');
  await expect(dashboardCards.first()).toHaveCSS('animation-duration', '0.2s');

  const nav = page.getByRole('navigation', { name: 'Navigasi utama' });
  await nav.getByRole('button', { name: 'Anggaran', exact: true }).click();
  await expect(page).toHaveURL(/\/budgets$/);
  await expect(view.getByRole('heading', { name: 'Anggaran', exact: true })).toBeVisible();
  await expect(view).toHaveCSS('animation-name', 'none');
  const budgetCard = view.locator('.budget-card').first();
  await expect(budgetCard).toHaveCSS('animation-name', 'card-enter');
  await expect(budgetCard).toHaveCSS('animation-duration', '0.2s');
  const fill = view.getByRole('progressbar').first().locator('span');
  await expect(fill).toHaveCSS('transition-property', 'width');

  await page.emulateMedia({ media: 'print' });
  await expect(budgetCard).toHaveCSS('animation-name', 'none');
  await expect(view).toHaveCSS('animation-name', 'none');
  await expect(fill).toHaveCSS('transition-duration', '0s');
});

test('navigasi ponsel dan indikator anggaran langsung tampil pada reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('button', { name: 'Anggaran' }).click();
  const view = page.getByRole('main').locator('.section-view');
  await expect(view.getByRole('heading', { name: 'Anggaran', exact: true })).toBeVisible();
  await expect(view).toHaveCSS('animation-name', 'none');
  await expect(view.locator('.budget-card').first()).toHaveCSS('animation-name', 'none');
  const fill = view.getByRole('progressbar').first().locator('span');
  await expect.poll(() => fill.evaluate(element => parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThan(.001);
});

test('grafik dasbor bergerak singkat saat periode berganti dan mengikuti preferensi gerak', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 15, 12));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');

  const charts = page.locator('.dashboard-chart-grid');
  const bar = charts.locator('.recharts-bar-rectangle .recharts-rectangle').first();
  const ring = charts.locator('.donut-ring');
  await expect(bar).toHaveCSS('animation-name', 'dashboard-bar-rise');
  await expect(bar).toHaveCSS('animation-duration', '0.24s');
  await expect(ring).toHaveCSS('animation-name', 'dashboard-donut-enter');
  await ring.evaluate(element => element.setAttribute('data-initial-ring', ''));

  await page.locator('.month-picker > button').click();
  await page.getByRole('dialog', { name: 'Pilih bulan' }).getByRole('button', { name: 'Nov', exact: true }).click();
  await expect(charts.locator('.donut-card').getByText('November 2026', { exact: true })).toBeVisible();
  await expect(charts.locator('[data-initial-ring]')).toHaveCount(0);
  await expect(bar).toHaveCSS('animation-name', 'dashboard-bar-rise');
  await expect(ring).toHaveCSS('animation-duration', '0.18s');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(bar).toHaveCSS('animation-name', 'none');
  await expect(ring).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ media: 'print', reducedMotion: 'no-preference' });
  await expect(bar).toHaveCSS('animation-name', 'none');
  await expect(ring).toHaveCSS('animation-name', 'none');
});

test('transisi mati selama tema berganti lalu aktif lagi', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.dashboard-overview')).toBeVisible();
  await page.evaluate(() => {
    const root = document.documentElement;
    const seen: string[] = [];
    Object.assign(window, { themeSeen: seen });
    new MutationObserver(() => seen.push(root.className)).observe(root, { attributes: true, attributeFilter: ['class'] });
  });
  await page.getByRole('button', { name: 'Aktifkan tema gelap' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).not.toHaveClass(/theme-switching/);
  expect(await page.evaluate(() => (window as unknown as { themeSeen: string[] }).themeSeen.some(value => value.includes('theme-switching')))).toBe(true);
});


test('animasi angka bekerja di setiap tab keuangan dan opsi minimal tersimpan', async ({ page }) => {
  const data = seedData();
  data.wallets.push({ id: 'motion-investment', type: 'investment', name: 'Simpanan uji', openingBalance: 25000, color: '#375534' });
  await page.addInitScript(data => {
    localStorage.setItem('fintrack-demo-v1', JSON.stringify(data));
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(records => {
        const number = records.find(record => (record.target as HTMLElement).dataset.scramble);
        if (number) document.documentElement.dataset.scrambledPath = location.pathname;
      }).observe(document.body, { attributes: true, attributeFilter: ['data-scramble'], subtree: true });
    });
  }, data);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  for (const path of ['/', '/transactions', '/budgets', '/investments', '/wallets', '/recurring', '/reports']) {
    await page.goto(path + '?mode=lokal');
    await expect(page.locator('html')).toHaveAttribute('data-scrambled-path', path);
    await expect(page.locator('.section-view .card').first()).toHaveCSS('animation-name', 'card-enter');
  }

  await page.goto('/settings?mode=lokal');
  await expect(page.locator('.settings-grid .card').first()).toHaveCSS('animation-name', 'card-enter');
  await page.getByRole('checkbox', { name: 'Animasi angka minimal' }).check();
  await page.goto('/wallets?mode=lokal');
  await expect(page.locator('.wallet-summary .number-motion').first()).toBeVisible();
  await expect(page.locator('.app-shell')).toHaveAttribute('data-minimal-number-motion', 'true');
  await expect(page.locator('html')).not.toHaveAttribute('data-scrambled-path', /./);
  await expect(page.locator('.wallet-summary')).toHaveCSS('animation-name', 'card-enter');
});
