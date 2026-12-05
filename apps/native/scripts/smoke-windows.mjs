import { chromium, expect } from '@playwright/test';

const fintrack = 'https://fintrack-web671.vercel.app';
const endpoint = 'http://127.0.0.1:9222';
const browser = await chromium.connectOverCDP(endpoint);
try {
  const context = browser.contexts()[0];
  const local = context?.pages().find(page => page.url().includes('tauri.localhost') || page.url().startsWith('tauri:'));
  if (!local) throw new Error('The packaged FinTrack local window was not available.');
  const sidebar = local.getByRole('navigation', { name: 'Navigasi utama' });
  await expect(sidebar.getByRole('button', { name: 'Investasi' })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'Tagihan Berulang' })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'Laporan & Analitik' })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'Pengaturan' })).toBeVisible();

  const [account] = await Promise.all([
    context.waitForEvent('page', { timeout: 15000 }),
    local.getByRole('button', { name: 'Masuk ke akun web' }).click(),
  ]).catch(async error => {
    const toast = await local.locator('.toast').textContent().catch(() => null);
    throw new Error(toast || error.message);
  });
  await account.waitForURL(`${fintrack}/login`, { timeout: 15000 });
  await expect(account.getByLabel('Alamat email')).toBeVisible({ timeout: 20000 });
  console.log('Packaged Windows WebView opened the production login from the local app.');
} finally {
  await browser.close();
}
