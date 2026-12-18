import { expect, test } from '@playwright/test';
import type { FinanceData } from '../../src/lib/finance';

const data: FinanceData = {
  name: 'Pengguna',
  wallets: [
    { id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 60_000, color: '#375534' },
    { id: 'bank', name: 'Bank', type: 'bank', openingBalance: 10_000, color: '#6b9071' },
  ],
  entries: [
    { id: 'x1', type: 'expense', title: 'Belanja Oktober', date: '2026-10-15', walletId: 'cash', amount: 5000, category: 'Belanja' },
    { id: 'x2', type: 'expense', title: 'Belanja Desember', date: '2026-12-15', walletId: 'cash', amount: 10_000, category: 'Belanja' },
    { id: 'x3', type: 'expense', title: 'Belanja akhir bulan', date: '2026-12-31', walletId: 'cash', amount: 2000, category: 'Transportasi' },
  ],
  budgets: [
    { id: 'b3', category: 'Hiburan', limit: 80_000, period: '2026-12' },
    { id: 'b1', category: 'Belanja', limit: 10_000, period: '2026-12' },
    { id: 'b4', category: 'Kesehatan', limit: 60_000, period: '2026-12' },
    { id: 'b2', category: 'Transportasi', limit: 1500, period: '2026-12' },
    { id: 'b5', category: 'Pendidikan', limit: 70_000, period: '2026-12' },
    { id: 'b6', category: 'Liburan Oktober', limit: 100_000, period: '2026-10' },
  ],
  recurring: [],
};

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 15, 12));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(value => localStorage.setItem('fintrack-demo-v1', JSON.stringify(value)), data);
});

test('dasbor mengurutkan kartu dan menunjukkan total hari dari batang yang dipilih', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/?mode=lokal');

  const headings = page.locator('.dashboard-overview h2');
  await expect(headings).toHaveText([
    'Status Anggaran', 'Transaksi Terbaru', 'Pengeluaran per Kategori',
    'Arus Kas', 'Tagihan Berikutnya', 'Simpanan & Goals',
  ]);
  const balance = page.getByRole('group', { name: 'Ringkasan saldo dan aktivitas' });
  await expect(balance.locator('.kpi-head > span:first-child')).toHaveText(['Uang Tunai', 'Uang Digital']);
  await expect(balance.locator('.dashboard-money-side').first()).toContainText('Status Anggaran');
  await expect(balance.locator('.dashboard-money-side').last()).toContainText('Transaksi Terbaru');
  const chart = page.getByRole('region', { name: 'Pengeluaran harian' });
  await expect(chart).toContainText(/Desember 2026/);
  await expect(chart).toContainText(/Rp\s*12\.000/);

  const lastDay = chart.getByRole('button', { name: /31 Des 2026/ });
  await lastDay.click();
  await expect(lastDay).toHaveAttribute('aria-pressed', 'true');
  await expect(chart.locator('output')).toContainText(/Rp\s*2\.000/);
  await lastDay.press('ArrowLeft');
  await expect(chart.getByRole('button', { name: /30 Des 2026/ })).toBeFocused();
  await expect(chart.locator('output')).toContainText(/Rp\s*0/);
});

test('kolom saldo mengisi ruang dan kartu bawah sejajar di Web desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/?mode=lokal');
  const summary = page.getByRole('group', { name: 'Ringkasan saldo dan aktivitas' });
  const budgetList = summary.locator('.dashboard-budget-status .budget-mini-list');
  await expect(budgetList.locator('.budget-title > span')).toHaveText([
    'Transportasi', 'Belanja', 'Hiburan', 'Kesehatan', 'Pendidikan',
  ]);
  const rows = await budgetList.locator('.budget-mini').evaluateAll(items =>
    items.map(item => item.getBoundingClientRect().top)
  );
  expect(rows.slice(0, 3)).toEqual([rows[0], rows[0], rows[0]]);
  expect(rows[3]).toBeGreaterThan(rows[0]);
  expect(rows[4]).toBe(rows[3]);

  const [cash, digital, budget, recent] = await Promise.all([
    summary.locator('.kpi-card').filter({ hasText: 'Uang Tunai' }).boundingBox(),
    summary.locator('.digital-money-card').boundingBox(),
    summary.locator('.dashboard-budget-status').boundingBox(),
    summary.locator('.dashboard-compact-card').boundingBox(),
  ]);

  expect(cash && digital && budget && recent).toBeTruthy();
  expect(budget!.x).toBeCloseTo(cash!.x);
  expect(recent!.x).toBeCloseTo(digital!.x);
  expect(cash!.x).toBeLessThan(digital!.x);
  expect(budget!.y - (cash!.y + cash!.height)).toBeGreaterThan(0);
  expect(recent!.y - (digital!.y + digital!.height)).toBeCloseTo(budget!.y - (cash!.y + cash!.height));
  expect(budget!.y + budget!.height).toBeCloseTo(recent!.y + recent!.height);
});

test('peringatan anggaran persis 100% tetap kuning di dasbor dan tab Anggaran', async ({ page }) => {
  await page.goto('/?mode=lokal');
  const status = page.locator('.dashboard-budget-status');
  await expect(status.locator('.status-pill.amber')).toContainText('100%');
  await expect(status.locator('.status-pill.rose')).toContainText('Melebihi batas');

  await page.goto('/budgets?mode=lokal');
  await expect(page.locator('.budget-card').filter({ hasText: 'Belanja' }).locator('.status-pill.amber')).toHaveText('Mendekati batas');
  await expect(page.locator('.budget-card').filter({ hasText: 'Transportasi' }).locator('.status-pill.rose')).toHaveText('Melebihi batas');
});

test('transaksi terbaru bisa diubah atau dihapus dari dasbor', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/?mode=lokal');
  const edit = page.getByRole('button', { name: 'Ubah Belanja akhir bulan', exact: true });
  await edit.click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Judul transaksi').fill('Belanja setelah diubah');
  await editor.getByRole('button', { name: 'Simpan Transaksi' }).click();
  const remove = page.getByRole('button', { name: 'Hapus Belanja setelah diubah', exact: true });
  await expect(remove).toBeVisible();

  page.once('dialog', dialog => dialog.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await remove.click();
  await expect(remove).toHaveCount(0);
  await page.reload();
  await expect(remove).toHaveCount(0);
});

test('nominal rupiah kartu ringkasan Tagihan dan Laporan memakai ukuran yang sama', async ({ page }) => {
  const fontSize = (element: Element) => getComputedStyle(element).fontSize;
  await page.goto('/recurring?mode=lokal');
  const recurringAmounts = page.locator('.recurring-stats .lead-finance-value .number-motion > span:first-child');
  await expect(recurringAmounts).toHaveCount(2);
  const amountSize = await recurringAmounts.first().evaluate(fontSize);
  expect(await recurringAmounts.last().evaluate(fontSize)).toBe(amountSize);

  await page.goto('/reports?mode=lokal');
  const reportAmounts = page.locator('.report-stats .lead-finance-value .number-motion > span:first-child');
  await expect(reportAmounts).toHaveCount(2);
  expect(await reportAmounts.first().evaluate(fontSize)).toBe(amountSize);
  expect(await reportAmounts.last().evaluate(fontSize)).toBe(amountSize);
});

test('laporan memakai bulan penuh dan transaksi terbesar mengikuti preset aktif', async ({ page }) => {
  await page.goto('/reports?mode=lokal');
  await expect(page.getByLabel('Tanggal mulai laporan')).toHaveValue('2026-12-01');
  await expect(page.getByLabel('Tanggal akhir laporan')).toHaveValue('2026-12-31');
  await expect(page.locator('.report-chart .section-heading')).toContainText('Rincian harian');
  await expect(page.locator('.top-spend-list')).not.toContainText('Belanja Oktober');
  const totalExpense = page.locator('.report-stats .card').filter({ hasText: 'Total pengeluaran' });
  await expect(totalExpense).toContainText(/Rp\s*12\.000/);

  await page.getByRole('button', { name: /3 bulan/ }).click();
  await expect(page.getByLabel('Tanggal mulai laporan')).toHaveValue('2026-10-01');
  await expect(page.getByLabel('Tanggal akhir laporan')).toHaveValue('2026-12-31');
  await expect(page.locator('.report-chart .section-heading')).toContainText(/Ringkasan mingguan.*1 Okt 2026.*31 Des 2026/);
  await expect(page.locator('.top-spend-list')).toContainText('Belanja Oktober');
  await expect(totalExpense).toContainText(/Rp\s*17\.000/);

  await page.getByRole('button', { name: /6 bulan/ }).click();
  await expect(page.locator('.report-chart .section-heading')).toContainText('Ringkasan bulanan');
});
