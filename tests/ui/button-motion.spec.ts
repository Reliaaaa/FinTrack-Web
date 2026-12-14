import { expect, test, type Locator } from '@playwright/test';

async function expectIndicatorAt(indicator: Locator, control: Locator) {
  await expect.poll(async () => {
    const [marker, target] = await Promise.all([indicator.boundingBox(), control.boundingBox()]);
    if (!marker || !target) return Infinity;
    return Math.max(
      Math.abs(marker.x - target.x),
      Math.abs(marker.y - target.y),
      Math.abs(marker.width - target.width),
      Math.abs(marker.height - target.height),
    );
  }).toBeLessThan(1.5);
}

test('penanda dock mengikuti halaman aktif dengan label dan ikon tetap diam', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ json: { configured: false } }));
  await page.goto('/');
  const dock = page.getByRole('navigation', { name: 'Navigasi utama' });
  const dashboard = dock.getByRole('button', { name: 'Dasbor' });
  const reports = dock.getByRole('button', { name: 'Laporan & Analitik' });
  await expect(dock).toHaveCSS('position', 'fixed');
  await expect(dock).toHaveCSS('backdrop-filter', /blur\(16px\)/);
  await expect(dock).toHaveCSS('background-color', 'rgba(244, 248, 237, 0.63)');
  await expect(page.locator('.sidebar')).toHaveCount(0);
  await expect(dashboard).toHaveAttribute('aria-current', 'page');
  const indicator = dock.locator('.dock-indicator');
  await expectIndicatorAt(indicator, dashboard);

  await reports.hover();
  const letter = reports.locator('.roll-letter').first();
  await expect(letter).toHaveCSS('transform', 'none');
  await expect(dashboard).toHaveAttribute('aria-current', 'page');

  await page.mouse.down();
  await expect(reports).toHaveCSS('scale', '0.96');
  await page.mouse.up();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(reports).toHaveAttribute('aria-current', 'page');
  await expectIndicatorAt(indicator, reports);
  await page.goBack();
  await expect(dashboard).toHaveAttribute('aria-current', 'page');
  await expectIndicatorAt(indicator, dashboard);
});

test('reduced motion tetap menandai menu aktif tanpa menggeser huruf', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const dock = page.getByRole('navigation', { name: 'Navigasi utama' });
  const wallets = dock.getByRole('button', { name: 'Dompet & Akun' });
  await wallets.focus();
  await expect(wallets.locator('.roll-letter').first()).toHaveCSS('transform', 'none');
  await expect(wallets).toHaveCSS('transition-property', 'none');
  const indicator = dock.locator('.dock-indicator');
  await expect(indicator).toHaveCSS('transition-property', 'none');
  await wallets.press('Enter');
  await expect(wallets).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveURL(/\/wallets$/);
  await expectIndicatorAt(indicator, wallets);
});

test('penanda dock mengikuti Lainnya saat layar mengecil', async ({ page }) => {
  await page.goto('/reports');
  const dock = page.getByRole('navigation', { name: 'Navigasi utama' });
  const indicator = dock.locator('.dock-indicator');
  const reports = dock.getByRole('button', { name: 'Laporan & Analitik' });
  await expect(reports).toHaveAttribute('aria-current', 'page');
  await expectIndicatorAt(indicator, reports);

  await page.setViewportSize({ width: 375, height: 844 });
  const more = dock.locator('summary');
  await expect(more).toHaveAttribute('data-current', 'true');
  await expectIndicatorAt(indicator, more);

  const transactions = dock.getByRole('button', { name: 'Transaksi', exact: true });
  await transactions.click();
  await expectIndicatorAt(indicator, transactions);

  await more.click();
  await reports.click();
  await expectIndicatorAt(indicator, more);
});

test('penanda dock melanjutkan dari posisi saat tujuan diganti sebelum animasi selesai', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const dock = page.getByRole('navigation', { name: 'Navigasi utama' });
  const reports = dock.getByRole('button', { name: 'Laporan & Analitik' });
  const wallets = dock.getByRole('button', { name: 'Dompet & Akun' });
  const indicator = dock.locator('.dock-indicator');
  await reports.click();

  const interruptedPosition = await indicator.evaluate(element => {
    const movement = element.getAnimations().find(animation =>
      animation instanceof CSSTransition && animation.transitionProperty === 'transform');
    if (!movement) throw new Error('Animasi perpindahan dock tidak ditemukan');
    movement.pause();
    movement.currentTime = 65;
    const { m41: x, m42: y } = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return { x, y };
  });
  await wallets.click();
  const nextStart = await indicator.evaluate(element => {
    const movement = element.getAnimations().find(animation =>
      animation instanceof CSSTransition && animation.transitionProperty === 'transform');
    if (!(movement?.effect instanceof KeyframeEffect)) throw new Error('Animasi dock berikutnya tidak ditemukan');
    const transform = movement.effect.getKeyframes()[0].transform;
    if (typeof transform !== 'string') throw new Error('Posisi awal dock tidak ditemukan');
    const { m41: x, m42: y } = new DOMMatrixReadOnly(transform);
    return { x, y };
  });

  expect(nextStart.x).toBeCloseTo(interruptedPosition.x, 1);
  expect(nextStart.y).toBeCloseTo(interruptedPosition.y, 1);
  await expectIndicatorAt(indicator, wallets);
});

test('dialog tumbuh dari titik tekan dan isi form masuk bertahap', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const create = page.getByRole('button', { name: 'Catat Transaksi' });
  const bounds = await create.boundingBox();
  expect(bounds).not.toBeNull();
  const clickX = bounds!.x + bounds!.width * 0.25;
  const clickY = bounds!.y + bounds!.height * 0.75;
  await page.mouse.click(clickX, clickY);

  const modal = page.locator('.modal-backdrop .modal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-motion-origin-ready', 'true');
  await modal.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
  const origin = await modal.evaluate(element => {
    const dialogElement = element as HTMLElement;
    const [x, y] = getComputedStyle(dialogElement).transformOrigin.split(' ').map(Number.parseFloat);
    const parent = dialogElement.offsetParent instanceof HTMLElement ? dialogElement.offsetParent : dialogElement.parentElement!;
    const parentBounds = parent.getBoundingClientRect();
    return {
      x,
      y,
      layoutLeft: parentBounds.left + dialogElement.offsetLeft,
      layoutTop: parentBounds.top + dialogElement.offsetTop,
    };
  });
  expect(Math.abs(origin.x - (clickX - origin.layoutLeft))).toBeLessThan(2);
  expect(Math.abs(origin.y - (clickY - origin.layoutTop))).toBeLessThan(2);

  const fields = modal.locator('form[data-motion-stagger] > *');
  await expect(fields.first()).toHaveCSS('animation-name', 'motion-stagger-enter');
  await expect(fields.nth(1)).toHaveCSS('animation-delay', '0.018s');
});
