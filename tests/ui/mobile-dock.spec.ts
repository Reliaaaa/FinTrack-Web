import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('dock mengizinkan swipe, pencarian bawah, dan pintasan tahan', async ({ page, context }) => {
  await page.goto('/');
  const dock = page.getByRole('navigation', { name: 'Navigasi utama' });
  await expect(dock).toBeVisible();
  const touch = await context.newCDPSession(page);
  async function swipe(x: number, end: number) {
    const y = 220;
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: end, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  await swipe(300, 95);
  await expect(page).toHaveURL(/\/transactions$/);
  await swipe(40, 280);
  await expect(page).toHaveURL(/\/$/);

  await dock.getByRole('button', { name: 'Buka pencarian transaksi' }).tap();
  await expect(page.getByRole('textbox', { name: 'Cari transaksi' })).toBeFocused();

  const add = dock.getByRole('button', { name: 'Catat Transaksi' });
  const box = await add.boundingBox();
  if (!box) throw new Error('Tombol Tambah tidak terlihat');
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  await expect(add).toHaveAttribute('aria-expanded', 'true');
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(dock.getByRole('button', { name: 'Tambah anggaran' })).toBeVisible();
});

test('digit dasbor berubah sebentar dan nilai asli tetap tersedia', async ({ page }) => {
  await page.addInitScript(() => {
    let frames = 0;
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(records => {
        frames += records.filter(record => (record.target as HTMLElement).dataset.scramble).length;
        document.documentElement.dataset.testFrames = String(frames);
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-scramble'] });
    });
  });

  async function countFrames() {
    return page.evaluate(() => Number(document.documentElement.dataset.testFrames ?? 0));
  }

  await page.goto('/');
  const amount = page.locator('.kpi-value').first();
  await expect(amount).toHaveCSS('font-variant-numeric', 'tabular-nums');
  await expect.poll(countFrames).toBeGreaterThan(0);
  const actual = await amount.textContent();
  await expect(amount).not.toHaveAttribute('data-scramble', /./);
  await expect(amount).toHaveText(actual!);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(amount).toHaveText(actual!);
  expect(await countFrames()).toBe(0);
});
