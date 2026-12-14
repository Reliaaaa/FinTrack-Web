import { expect, test } from '@playwright/test';
import type { FinanceData } from '../../src/lib/finance';

test('preferensi tersimpan dan saklar tetap pada keadaan lama jika penyimpanan gagal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/settings?mode=lokal');
  const theme = page.getByRole('checkbox', { name: 'Mode gelap' });
  const motion = page.getByRole('checkbox', { name: 'Animasi angka minimal' });
  await theme.check();
  await motion.check();
  await expect(page.getByText('Aktif', { exact: true })).toHaveCount(2);
  await expect(page.locator('.setting-switch-thumb').first()).toHaveCSS('transition-duration', '0s');
  await page.reload();
  await expect(theme).toBeChecked();
  await expect(motion).toBeChecked();
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'fintrack-theme') throw new DOMException('Blocked', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  });
  await theme.click();
  await expect(theme).toBeChecked();
  await expect(page.getByRole('status').filter({ hasText: 'Tema belum dapat disimpan' })).toBeVisible();
});

test('kategori hanya dihapus setelah konfirmasi dan riwayat yang memakai kategori tetap utuh', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fintrack-demo-v1', JSON.stringify({
      name: 'Tester',
      wallets: [{ id: 'wallet', name: 'Tunai', type: 'cash', openingBalance: 0 }],
      entries: [{ id: 'entry', title: 'Naik kereta', category: 'PERJALANAN', date: '2026-12-12', type: 'expense', walletId: 'wallet', amount: 50000 }],
      budgets: [{ id: 'travel', category: 'Perjalanan', limit: 100000, period: '2026-12' },
        { id: 'book', category: 'Buku digital', limit: 100000, period: '2026-12' }],
      recurring: [],
    }));
  });
  await page.goto('/settings?mode=lokal');
  await page.getByRole('button', { name: 'Hapus kategori Perjalanan', exact: true }).click();
  const used = page.getByRole('dialog', { name: 'Hapus kategori “Perjalanan”?' });
  await expect(used.getByRole('button', { name: 'Hapus kategori', exact: true })).toBeDisabled();
  await expect(used.getByText(/masih digunakan/)).toBeVisible();
  await used.getByRole('button', { name: 'Batal', exact: true }).click();

  const unusedButton = page.getByRole('button', { name: 'Hapus kategori Buku digital' });
  await unusedButton.click();
  const unused = page.getByRole('dialog', { name: 'Hapus kategori “Buku digital”?' });
  await expect(unused.getByText(/1 anggaran terkait/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(unusedButton).toBeVisible();
  await unusedButton.click();
  await unused.getByRole('button', { name: 'Hapus kategori', exact: true }).click();
  await expect(unused).toBeHidden();
  await expect(unusedButton).toHaveCount(0);
  const saved = await page.evaluate((): FinanceData => JSON.parse(localStorage.getItem('fintrack-demo-v1')!));
  expect(saved.budgets.map(({ category }) => category)).toEqual(['Perjalanan']);
  expect(saved.entries).toEqual([
    { id: 'entry', title: 'Naik kereta', category: 'PERJALANAN', date: '2026-12-12', type: 'expense', walletId: 'wallet', amount: 50000 },
  ]);
});
