import { test, expect } from '@playwright/test';

const originalData = {
  name: 'Pengguna awal',
  wallets: [{ id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 25000, color: '#10b981' }],
  entries: [],
  budgets: [],
  recurring: [],
};

const restoredData = {
  name: 'Data hasil pemulihan',
  wallets: [{ id: 'cash-restore', name: 'Tunai pemulihan', type: 'cash', openingBalance: 75000, color: '#10b981' }],
  entries: [],
  budgets: [],
  recurring: [],
};

test('backup lengkap dapat diunduh dan dipulihkan dari Pengaturan', async ({ page }) => {
  await page.addInitScript(data => {
    localStorage.setItem('fintrack-demo-v1', JSON.stringify(data));
  }, originalData);
  await page.goto('/settings?mode=lokal');

  await expect(page.getByRole('heading', { name: 'Backup & Pemulihan' })).toBeVisible();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Backup' }).click();
  expect((await downloadEvent).suggestedFilename()).toMatch(/^fintrack-backup-\d{4}-\d{2}-\d{2}\.json$/);

  const backup = {
    format: 'fintrack-web-backup',
    version: 1,
    exportedAt: '2026-12-01T10:00:00.000Z',
    theme: 'dark',
    data: restoredData,
  };
  await page.getByLabel('File backup FinTrack').setInputFiles({
    name: 'fintrack-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await expect(page.locator('.backup-preview')).toContainText('File backup valid');
  await expect(page.locator('.backup-counts')).toContainText('Dompet & simpanan');

  page.once('dialog', dialog => dialog.accept());
  const safetyDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Pulihkan Backup' }).click();
  expect((await safetyDownload).suggestedFilename()).toMatch(/^fintrack-backup-sebelum-restore-/);

  await expect(page.getByLabel('Nama tampilan')).toHaveValue('Data hasil pemulihan');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('fintrack-demo-v1') || '{}').name)).toBe('Data hasil pemulihan');
});

test('file backup rusak ditolak tanpa mengubah data', async ({ page }) => {
  await page.addInitScript(data => {
    localStorage.setItem('fintrack-demo-v1', JSON.stringify(data));
  }, originalData);
  await page.goto('/settings?mode=lokal');
  await page.getByLabel('File backup FinTrack').setInputFiles({
    name: 'rusak.json', mimeType: 'application/json', buffer: Buffer.from('{not-json'),
  });
  await expect(page.locator('.backup-error')).toContainText('File tidak dapat dibaca');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('fintrack-demo-v1') || '{}').name)).toBe('Pengguna awal');
});
