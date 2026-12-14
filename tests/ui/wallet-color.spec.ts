import { expect, test } from '@playwright/test';

test('editor warna bertingkat memisahkan pratinjau, batal, dan penyimpanan dompet', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/wallets?mode=lokal');

  const opener = page.getByRole('button', { name: 'Tambah Dompet', exact: true });
  await opener.click();
  const wallet = page.getByRole('dialog', { name: 'Tambah Dompet' });
  await wallet.getByLabel('Nama dompet').fill('Dompet warna QA');
  await expect.poll(async () => {
    const panel = await wallet.locator('.modal').boundingBox();
    return panel ? Math.abs(page.viewportSize()!.height - panel.y - panel.height) : Infinity;
  }).toBeLessThan(2);

  const color = wallet.getByRole('button', { name: 'Pilih warna dompet' });
  const picker = page.getByRole('dialog', { name: 'Warna dompet' });
  await expect(color).toContainText('#10B981');
  await color.click();
  await picker.getByRole('button', { name: 'Biru' }).click();
  await expect(picker.getByLabel('Kode warna')).toHaveText('#3B82F6');
  const wheel = picker.locator('.wallet-color-wheel');
  const bounds = (await wheel.boundingBox())!;
  await wheel.click({ position: { x: bounds.width / 2, y: bounds.height / 5 } });
  await expect(picker.getByLabel('Kode warna')).not.toHaveText('#3B82F6');
  await page.keyboard.press('Escape');
  await expect(picker).not.toBeVisible();
  await expect(color).toBeFocused();
  await expect(color).toContainText('#10B981');

  await color.click();
  await picker.getByRole('button', { name: 'Ungu' }).click();
  await picker.getByRole('button', { name: 'Simpan warna' }).click();
  await expect(wallet).toBeVisible();
  await expect(color).toContainText('#7C3AED');
  await expect(page.getByRole('heading', { name: 'Dompet warna QA' })).toHaveCount(0);
  await wallet.getByRole('button', { name: 'Simpan Dompet' }).click();
  await expect(wallet).not.toBeVisible();
  await expect(opener).toBeFocused();

  const walletCard = page.locator('.wallet-card').filter({ has: page.getByRole('heading', { name: 'Dompet warna QA' }) });
  await expect(walletCard.locator('.wallet-card-icon')).toHaveCSS('color', 'rgb(124, 58, 237)');
  await page.reload();
  await expect(walletCard.locator('.wallet-card-icon')).toHaveCSS('color', 'rgb(124, 58, 237)');
});
