import { test, expect } from '@playwright/test';

test('skeleton keeps the small-screen layout while account data is delayed', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.route('**/api/v1/bootstrap', async route => {
    await page.waitForTimeout(900);
    await route.fulfill({ json: { configured: false } });
  });
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'Menyiapkan FinTrack' })).toBeVisible();
  await expect(page.locator('.boot-skeleton-kpis')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByText('Mode demo.')).toBeVisible();
});

test('dasbor menampilkan uang digital dan tunai di layar kecil', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/');
  const balances = page.getByRole('group', { name: 'Ringkasan saldo dan aktivitas' });
  await expect(balances.locator('.kpi-card').filter({ hasText: 'Uang Digital' })).toContainText(/Rp\s*90\.885\.000/);
  await expect(balances.locator('.kpi-card').filter({ hasText: 'Uang Tunai' })).toContainText(/Rp\s*1\.150\.000/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('konten Anggaran dan header sejajar dengan ruang kiri kanan yang responsif', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/budgets');
  const summary = page.locator('.budget-summary');
  await expect(summary).toBeVisible();

  for (const [width, inset] of [[1280, 192], [1440, 216], [1920, 384], [375, 15]]) {
    await page.setViewportSize({ width, height: 844 });
    const bounds = await summary.boundingBox();
    const brand = await page.getByRole('button', { name: 'FinTrack, buka dasbor' }).boundingBox();
    const actions = await page.locator('.topbar-actions').boundingBox();
    expect(bounds!.x).toBeCloseTo(inset, 0);
    expect(bounds!.x + bounds!.width).toBeCloseTo(width - inset, 0);
    expect(brand!.x).toBeCloseTo(inset, 0);
    expect(actions!.x + actions!.width).toBeCloseTo(width - inset, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('panel dan kontrol FinTrack berbagi pantulan kaca pada tema terang dan gelap', async ({ page }) => {
  await page.goto('/transactions');
  const card = page.locator('.filter-card');
  const input = page.locator('.field-search');
  const date = page.getByRole('button', { name: 'Dari tanggal' });

  await expect(card).toHaveCSS('background-color', 'rgba(244, 248, 237, 0.86)');
  for (const box of [card, input, date]) {
    await expect(box).toHaveCSS('background-size', '100% 1px, auto');
  }

  await page.getByRole('button', { name: 'Aktifkan tema gelap' }).click();
  await expect(card).toHaveCSS('background-color', 'rgba(36, 67, 49, 0.88)');
  await date.click();
  const calendar = page.getByRole('dialog', { name: 'Pilih Dari tanggal' });
  await expect(calendar).toHaveCSS('backdrop-filter', 'blur(14px) saturate(1.25)');
  await expect(calendar).toHaveCSS('background-size', '100% 1px, auto');

  await page.emulateMedia({ media: 'print' });
  await expect(card).toHaveCSS('background-image', 'none');
});

test('tata letak FinTrack terbaca di dua tema dan empat ukuran layar', async ({ page }) => {
  await page.goto('/');
  const dashboard = page.locator('.dashboard-overview');
  const theme = page.getByRole('button', { name: 'Aktifkan tema gelap' });
  await expect(dashboard).toBeVisible();

  for (const width of [1440, 1024, 768, 375]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(
      () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      { message: `Konten melebar pada ${width} px` },
    ).toBeLessThanOrEqual(0);
  }

  const period = page.getByLabel('Pilih bulan');
  await expect(period).toHaveCSS('font-size', '16px');
  const nav = page.getByRole('navigation', { name: 'Navigasi utama' });
  const buttons = nav.locator('.dock-item[data-compact], .dock-more > summary');
  await expect(buttons).toHaveCount(6);
  const positions = await buttons.evaluateAll(items => items.map(button => button.getBoundingClientRect().top));
  expect(new Set(positions).size).toBe(1);

  await theme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByRole('banner').getByRole('button', { name: 'Cari transaksi', exact: true })).toHaveCount(0);
  await nav.getByRole('button', { name: 'Transaksi', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Cari transaksi' })).toHaveCSS('font-size', '16px');
});

test('pemilih bulan dan tanggal memakai popover FinTrack', async ({ page }) => {
  await page.goto('/transactions');

  await page.getByRole('button', { name: 'Semua kategori' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Semua kategori' })).toBeVisible();

  await page.locator('.month-picker > button').click();
  await expect(page.getByRole('dialog', { name: 'Pilih bulan' })).toBeVisible();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Kembali ke / })).toBeVisible();

  await page.getByRole('button', { name: /^Kembali ke / }).click();
  await page.getByRole('button', { name: 'Dari tanggal' }).click();
  await expect(page.getByRole('dialog', { name: 'Pilih Dari tanggal' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hari ini' })).toBeVisible();
  const endDate = page.getByRole('button', { name: 'Sampai tanggal' });
  await endDate.click();
  await expect(page.getByRole('dialog', { name: 'Pilih Dari tanggal' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Pilih Sampai tanggal' })).toBeVisible();
  await page.getByRole('button', { name: 'Bulan berikutnya' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(endDate).toBeFocused();

  await endDate.click();
  await page.getByRole('button', { name: 'Semua kategori' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.getByRole('textbox', { name: 'Cari transaksi' }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
});

test('filter Transaksi sejajar di layar desktop dan kalender tetap masuk layar ponsel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/transactions');
  const card = page.locator('.filter-card');
  await expect(card).toBeVisible();
  const filters = card.locator('.filter-controls > div > button');
  await expect(filters).toHaveCount(5);
  const boxes = await filters.evaluateAll(buttons => buttons.map(button => ({
    top: button.getBoundingClientRect().top,
    height: button.getBoundingClientRect().height,
  })));
  expect(new Set(boxes.map(box => box.top)).size).toBe(1);
  expect(new Set(boxes.map(box => box.height)).size).toBe(1);

  await page.setViewportSize({ width: 375, height: 844 });
  for (const label of ['Dari tanggal', 'Sampai tanggal']) {
    await page.getByRole('button', { name: label }).click();
    const calendar = page.getByRole('dialog', { name: `Pilih ${label}` });
    await expect(calendar).toBeVisible();
    const bounds = await calendar.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
    await expect(page.locator('.calendar-popover')).toHaveCount(1);
  }
});

test('dock ponsel tetap mengambang dan menu Lainnya membuka halaman tambahan', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/');
  const dock = page.getByRole('navigation', { name: 'Navigasi utama' });
  const more = dock.locator('summary');
  const reports = dock.getByRole('button', { name: 'Laporan & Analitik' });
  await expect(dock).toHaveCSS('position', 'fixed');
  await expect(dock).not.toHaveCSS('backdrop-filter', 'none');
  await expect(reports).toHaveCount(0);

  await more.click();
  await expect(reports).toBeVisible();
  await reports.focus();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(reports).toHaveCount(0);

  await more.click();
  await reports.click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(more).toHaveAttribute('data-current', 'true');
  await expect(reports).toHaveCount(0);

  await page.emulateMedia({ media: 'print' });
  await expect(dock).toBeHidden();
});

test('sumbu arus kas memakai ribuan pada dasbor dan laporan', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.addInitScript(() => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    localStorage.setItem('fintrack-demo-v1', JSON.stringify({
      name: 'Pengguna',
      wallets: [{ id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 50_000, color: '#235347' }],
      entries: [{ id: 'expense', type: 'expense', amount: 17_000, walletId: 'cash', category: 'Belanja', title: 'Belanja', date }],
      budgets: [],
      recurring: [],
    }));
  });

  await page.goto('/?mode=lokal');
  await expect(page.locator('.donut-center')).toContainText(/Rp\s*17 rb/);
  const dashboardAxis = page.locator('.chart-area .recharts-yAxis-tick-labels');
  await expect(dashboardAxis.getByText(/\brb$/).first()).toBeVisible();
  await expect(dashboardAxis.getByText(/\bjt$/)).toHaveCount(0);

  await page.goto('/reports?mode=lokal');
  const reportAxis = page.locator('.report-area .recharts-yAxis-tick-labels');
  await expect(reportAxis.getByText(/\brb$/).first()).toBeVisible();
  await expect(reportAxis.getByText(/\bjt$/)).toHaveCount(0);
});

for (const viewport of [{ width: 1024, height: 680 }, { width: 570, height: 380 }]) {
  test(`pilihan jenis transaksi terlihat sebelum menggulir pada ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/transactions?mode=lokal');
    await page.getByRole('main').getByRole('button', { name: 'Catat Transaksi', exact: true }).first().click();

    const editor = page.getByRole('dialog', { name: 'Catat Transaksi Baru' });
    const group = editor.getByRole('group', { name: 'Tipe transaksi' });
    const buttons = group.getByRole('button');
    await expect(buttons).toHaveCount(3);

    // Playwright clicks can scroll a clipped control into view. Check the initial hit targets first.
    const visibleBeforeScroll = await buttons.evaluateAll(controls => controls.map(control => {
      const { x, y, width, height } = control.getBoundingClientRect();
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      return hit !== null && control.contains(hit);
    }));
    expect(visibleBeforeScroll).toEqual([true, true, true]);

    for (const type of ['Pemasukan', 'Pengeluaran', 'Transfer']) {
      const button = group.getByRole('button', { name: type, exact: true });
      await button.click();
      await expect(button).toHaveClass(/active/);
    }

    const form = editor.locator('form');
    await form.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await expect.poll(() => form.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    await expect(editor.getByRole('button', { name: 'Simpan Transaksi' })).toBeInViewport();
  });
}

test('animasi transaksi menyesuaikan layar dan pengaturan Kurangi Gerakan', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/transactions');
  const dock = page.getByRole('navigation', { name: 'Navigasi utama' });
  const indicator = dock.locator('.dock-indicator');
  const create = dock.getByRole('button', { name: 'Catat Transaksi' });
  const dialog = page.getByRole('dialog', { name: 'Catat Transaksi Baru' });
  const submit = dialog.getByRole('button', { name: 'Simpan Transaksi' });
  const toast = page.getByRole('status').filter({ hasText: 'Transaksi tersimpan' });

  await expect(indicator).toHaveCSS('transition-duration', '0s');
  await create.hover();
  await page.mouse.down();
  await expect(create).toHaveCSS('scale', '0.96');
  await page.mouse.up();
  const surface = dialog.locator('.modal');
  await expect(surface).toHaveCSS('animation-name', 'popup-sheet-enter');
  await expect(surface).toHaveCSS('animation-duration', '0.19s');

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(surface).toHaveCSS('animation-name', 'transaction-enter');

  await dialog.getByLabel('Judul transaksi').fill('Animasi QA');
  await dialog.getByLabel('Nominal rupiah').fill('15000');
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(toast).toHaveCount(1);
  await expect(toast).toHaveCSS('animation-name', 'toast-enter');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(indicator).toHaveCSS('transition-property', 'none');
  await expect(toast).toHaveCSS('animation-name', 'none');
  await create.click();
  await expect(surface).toHaveCSS('animation-name', 'none');
  await expect(submit).toHaveCSS('transition-property', 'none');
});

test('transaksi demo bertahan setelah reload dan bisa dihapus', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('main').getByRole('button', { name: 'Catat Transaksi', exact: true }).click();
  await page.getByPlaceholder('Contoh: Belanja makan siang').fill('Transaksi QA');
  await page.getByLabel('Nominal rupiah').fill('25000');
  await page.getByRole('button', { name: 'Simpan Transaksi' }).click();
  await expect(page.getByText('Transaksi QA')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Transaksi QA')).toBeVisible();
  page.on('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Hapus Transaksi QA' }).click();
  await expect(page.getByText('Transaksi QA')).toHaveCount(0);
});

test('kolom pencarian Transaksi menyaring nama dan nominal', async ({ page }) => {
  await page.goto('/');
  const transactions = page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('button', { name: 'Transaksi', exact: true });
  const search = page.getByRole('textbox', { name: 'Cari transaksi' });
  const rows = page.getByRole('row');

  await transactions.click();
  await expect(page).toHaveURL(/\/transactions$/);
  await search.fill('  LISTRIK  ');
  await expect(rows.filter({ hasText: 'Listrik & internet' })).toBeVisible();
  await expect(rows.filter({ hasText: 'Belanja makan & kopi' })).toHaveCount(0);

  await search.fill('1650000');
  await expect(rows.filter({ hasText: 'Listrik & internet' })).toBeVisible();
  await expect(rows.filter({ hasText: 'Belanja makan & kopi' })).toHaveCount(0);
  await search.fill('tidak-cocok-dengan-transaksi');
  await expect(page.getByRole('heading', { name: 'Tidak ada transaksi' })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('heading', { name: /Selamat datang/ })).toBeVisible();
});

test('header ponsel menempatkan kalender, tema, dan Keluar setelah merek', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 11, 15, 12));
  const user = { id: 'qa-user', name: 'Tester' };
  const data = { name: user.name, wallets: [], entries: [], budgets: [], recurring: [] };
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ json: { configured: true, user, version: '1', data } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user } }));
  await page.goto('/');

  const header = page.getByRole('banner');
  const brand = header.getByRole('button', { name: 'FinTrack, buka dasbor' });
  const calendar = header.locator('.period-select');
  const month = header.locator('input.period-native-input');
  const theme = header.getByRole('button', { name: 'Aktifkan tema gelap' });
  const logout = header.getByRole('button', { name: 'Keluar' });
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 844 });
    let rightEdge = 0;
    const heights = [];
    for (const control of [brand, calendar, theme, logout]) {
      await expect(control).toBeVisible();
      const box = (await control.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(rightEdge);
      rightEdge = box.x + box.width;
      heights.push(box.y + box.height / 2);
    }
    expect(rightEdge).toBeLessThanOrEqual(width);
    expect(new Set(heights).size).toBe(1);
  }
  await expect(calendar.locator('.period-label')).toBeHidden();
  await expect(calendar.locator('.period-chevron')).toBeHidden();
  await expect(calendar).toHaveAccessibleName('Ubah bulan tampilan, Desember 2026');
  await expect(header.locator('.topbar-title')).toBeHidden();
  await expect(header.getByRole('link', { name: 'Lihat panduan' })).toBeHidden();
  await expect(month).toHaveCSS('opacity', '0');
  await expect(calendar).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 320, height: 844 });
  await calendar.click();
  const picker = header.getByRole('dialog', { name: 'Pilih bulan' });
  await expect(picker).toBeVisible();
  const drawer = (await picker.boundingBox())!;
  expect(drawer.x).toBeGreaterThanOrEqual(0);
  expect(drawer.x + drawer.width).toBeLessThanOrEqual(320);
  await picker.getByRole('button', { name: 'Tahun sebelumnya' }).click();
  await picker.getByRole('button', { name: 'Feb', exact: true }).click();
  await expect(picker).toBeHidden();
  await expect(calendar).toBeFocused();
  await expect(page.getByText('Ringkasan · Februari 2025')).toBeVisible();

  const more = page.getByRole('navigation', { name: 'Navigasi utama' }).locator('summary');
  const logo = brand.locator('.fintrack-brand-light');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveJSProperty('complete', true);
  for (const control of [logo, month, theme, logout, more]) {
    await expect(control).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
  }

  await page.setViewportSize({ width: 1440, height: 844 });
  await expect(calendar.locator('.period-label')).toHaveText('Februari 2025');
  await expect(calendar.locator('.period-label')).toBeVisible();
  await expect(header.getByRole('link', { name: 'Lihat panduan' })).toBeVisible();
});

test('Keluar dari header dan pengaturan membutuhkan konfirmasi', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  const user = { id: 'qa-user', name: 'Tester' };
  const data = { name: user.name, wallets: [], entries: [], budgets: [], recurring: [] };
  let logoutRequests = 0;
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ json: { configured: true, user, version: '1', data } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user } }));
  await page.route('**/api/v1/auth/logout', route => {
    expect(route.request().method()).toBe('POST');
    logoutRequests += 1;
    return route.fulfill({ status: logoutRequests === 1 ? 500 : 200, json: {} });
  });
  await page.goto('/');

  const headerLogout = page.getByRole('banner').getByRole('button', { name: 'Keluar', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Keluar dari FinTrack?' });
  const cancel = dialog.getByRole('button', { name: 'Batal' });
  const confirm = dialog.getByRole('button', { name: 'Ya, keluar' });
  await headerLogout.click();
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(dialog).toBeHidden();
  await expect(headerLogout).toBeFocused();

  await page.goto('/settings');
  const settingsLogout = page.getByRole('main').getByRole('button', { name: 'Keluar', exact: true });
  await settingsLogout.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(logoutRequests).toBe(0);

  await settingsLogout.click();
  await confirm.click();
  await expect(dialog.getByRole('alert')).toHaveText('Gagal keluar. Coba lagi.');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(headerLogout).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Selamat datang kembali' })).toBeVisible();
  expect(logoutRequests).toBe(2);
});

test('header tetap terlihat saat dasbor digulir di desktop dan ponsel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 540 });
    await page.goto('/');
    const header = page.getByRole('banner');
    await expect(header.getByLabel('Pilih bulan')).toBeVisible();
    await page.mouse.move(width / 2, 330);
    await page.mouse.wheel(0, 680);
    await expect.poll(() => page.evaluate(() => Math.max(window.scrollY, document.scrollingElement?.scrollTop ?? 0, document.querySelector('.os-viewport')?.scrollTop ?? 0))).toBeGreaterThan(100);
    await expect.poll(async () => Math.abs((await header.boundingBox())?.y ?? Infinity)).toBeLessThan(1);
    await expect(header.getByRole('button', { name: 'Aktifkan tema gelap' })).toBeInViewport();
  }
});

test('Laporan mengekspor periode tanggal yang sama ke CSV, Excel, dan PDF', async ({ page }) => {
  await page.goto('/reports');
  const actions = page.getByRole('main');
  const selectedMonth = await page.getByLabel('Pilih bulan').inputValue();
  const [year, month] = selectedMonth.split('-').map(Number);
  const startDate = selectedMonth + '-01';
  const endDate = selectedMonth + '-' + String(new Date(year, month, 0).getDate()).padStart(2, '0');
  const expectedRange = startDate + '-sampai-' + endDate;
  await actions.getByLabel('Tanggal mulai laporan').fill(startDate);
  await actions.getByLabel('Tanggal akhir laporan').fill(endDate);

  for (const [label, extension] of [['CSV', 'csv'], ['Excel', 'xlsx']]) {
    const download = page.waitForEvent('download');
    await actions.getByRole('button', { name: label, exact: true }).click();
    expect((await download).suggestedFilename()).toBe('fintrack-transaksi-' + expectedRange + '.' + extension);
  }

  const label = (value: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value + 'T12:00:00'));
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  const report = page.locator('.print-report');
  await expect(report.getByRole('heading', { name: 'Laporan Keuangan' })).toBeVisible();
  await expect(report.getByText(label(startDate) + ' – ' + label(endDate))).toBeVisible();
  await expect(report.getByRole('table')).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Pergerakan arus kas' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Pengeluaran per kategori' })).toBeVisible();
  await expect(report.getByText('Pemasukan', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navigasi utama' })).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(report).toHaveCount(0);
  await page.emulateMedia({ media: 'screen' });
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(3000);
});

test('Laporan menonaktifkan ekspor ketika rentang tanggal terbalik', async ({ page }) => {
  await page.goto('/reports');
  const start = await page.getByLabel('Tanggal mulai laporan').inputValue();
  const end = await page.getByLabel('Tanggal akhir laporan').inputValue();
  await page.getByLabel('Tanggal mulai laporan').fill(end);
  await page.getByLabel('Tanggal akhir laporan').fill(start);
  await expect(page.locator('.report-range-error')).toHaveText('Tanggal mulai harus lebih awal atau sama dengan tanggal akhir.');
  for (const label of ['CSV', 'Excel', 'Simpan PDF']) {
    await expect(page.getByRole('button', { name: label, exact: true })).toBeDisabled();
  }
});

test('anggaran tidak bercampur antarbulan', async ({ page }) => {
  await page.goto('/budgets');
  const selectedMonth = await page.getByLabel('Pilih bulan').inputValue();
  const [year, month] = selectedMonth.split('-').map(Number);
  const previous = new Date(year, month - 2, 1);
  const previousMonth = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
  await page.getByLabel('Pilih bulan').fill(previousMonth);
  await expect(page.getByText('Mulai dari satu kategori')).toBeVisible();
  await page.getByRole('button', { name: 'Buat anggaran' }).click();
  await expect(page.getByLabel('Periode')).toHaveValue('cycle');
  await page.getByLabel('Periode').selectOption('month');
  await page.getByLabel('Nominal rupiah').fill('300000');
  await page.getByRole('button', { name: 'Simpan Anggaran' }).click();
  await expect(page.locator('.budget-card')).toHaveCount(1);
  await page.getByLabel('Pilih bulan').fill(selectedMonth);
  await expect(page.locator('.budget-card')).toHaveCount(7);
});

test('halaman mobile tidak melebar dan modal mengembalikan fokus', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  for (const route of ['/', '/transactions', '/wallets', '/budgets', '/recurring', '/reports', '/settings']) {
    await page.goto(route);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.goto('/transactions');
  const opener = page.locator('.dock-create');
  await opener.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await opener.evaluate(element => element === document.activeElement)).toBe(true);
});

test('konflik menyimpan draf hanya selama tab terbuka', async ({ page }) => {
  const data = { name: 'Tester', wallets: [{ id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 100000, color: '#10b981' }], entries: [], budgets: [], recurring: [] };
  await page.context().route('**/api/v1/bootstrap', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ configured: true, user: { id: 'qa-user', name: 'Tester' }, version: '1', data }) }));
  await page.context().route('**/api/v1/data', route => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Konflik', version: '2' }) }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Catat Transaksi', exact: true }).click();
  await page.getByPlaceholder('Contoh: Belanja makan siang').fill('Draf konflik QA');
  await page.getByLabel('Nominal rupiah').fill('10000');
  await page.getByRole('button', { name: 'Simpan Transaksi' }).click();
  await expect(page.getByText('Konflik data.')).toBeVisible();
  expect(await page.evaluate(() => Boolean(sessionStorage.getItem('fintrack-pending-change:qa-user')))).toBe(true);
  await page.reload();
  await expect(page.getByText('Konflik data.')).toBeVisible();
  const freshTab = await page.context().newPage();
  await freshTab.goto('/');
  await expect(freshTab.locator('h1')).toBeVisible();
  expect(await freshTab.evaluate(() => Boolean(sessionStorage.getItem('fintrack-pending-change:qa-user')))).toBe(false);
  await freshTab.close();
});

test('simpanan dapat diisi dari bank dan ditarik ke e-wallet tanpa menghitungnya sebagai pengeluaran', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.goto('/');
  const bottom = page.getByRole('navigation', { name: 'Navigasi utama' });
  const wealth = page.locator('.kpi-card').filter({ hasText: 'Kekayaan bersih' });
  const originalWealth = await wealth.locator('.kpi-value').innerText();
  await bottom.getByRole('button', { name: 'Investasi' }).click();
  await expect(page).toHaveURL(/\/investments$/);
  await page.getByRole('button', { name: 'Buat simpanan pertama' }).click();
  await page.getByLabel('Nama simpanan').fill('Dana darurat');
  await expect(page.getByRole('dialog').getByLabel(/dompet/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Simpan Simpanan' }).click();
  const savings = page.getByRole('article').filter({ hasText: 'Dana darurat' });
  await expect(savings.getByRole('button', { name: 'Tarik', exact: true })).toBeDisabled();
  await savings.getByRole('button', { name: 'Setor', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Dompet sumber')).toHaveValue('');
  await expect(dialog.getByText('Pilih dompet untuk melihat saldo tersedia.')).toBeVisible();
  await dialog.getByLabel('Dompet sumber').selectOption('bca');
  await dialog.getByLabel(/Nominal rupiah/).fill('1000000000');
  await dialog.getByRole('button', { name: 'Setor dana' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Saldo dompet asal tidak cukup.');
  await dialog.getByLabel(/Nominal rupiah/).fill('500000');
  await dialog.getByRole('button', { name: 'Setor dana' }).click();
  await expect(savings).toContainText(/Rp\s*500\.000/);
  await savings.getByRole('button', { name: 'Setor', exact: true }).click();
  await expect(dialog.getByLabel('Dompet sumber')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Batal' }).click();
  await savings.getByRole('button', { name: 'Tarik', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Dompet tujuan').selectOption('gopay');
  await dialog.getByLabel(/Nominal rupiah/).fill('650000');
  await dialog.getByRole('button', { name: 'Tarik dana' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Saldo simpanan tidak cukup.');
  await dialog.getByLabel(/Nominal rupiah/).fill('150000');
  await dialog.getByRole('button', { name: 'Tarik dana' }).click();
  await page.reload();
  await expect(savings).toContainText(/Rp\s*350\.000/);
  await page.getByRole('button', { name: 'Riwayat Investasi' }).click();
  const investmentHistory = page.getByRole('region', { name: 'Riwayat Investasi' });
  await expect(investmentHistory.getByText('Dana darurat → GoPay')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await bottom.getByRole('button', { name: 'Transaksi', exact: true }).click();
  await page.getByRole('button', { name: 'Semua dompet' }).click();
  await page.getByRole('option', { name: 'Dana darurat' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Setoran simpanan' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Penarikan simpanan' })).toBeVisible();
  await page.getByRole('button', { name: 'Hapus Setoran simpanan' }).click();
  await expect(page.getByRole('status')).toContainText('Saldo tujuan tidak cukup');
  await page.goto('/');
  await expect(wealth.locator('.kpi-value')).toHaveText(originalWealth);
});

test('setoran emas dalam gram tercatat bersama sumber tanpa mengubah saldo', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 844 });
  await page.route('**/api/v1/gold/spot', route => route.fulfill({ status: 503, json: { error: 'Harga tidak tersedia' } }));
  await page.goto('/investments');
  await page.getByRole('button', { name: 'Buat simpanan pertama' }).click();
  await page.getByLabel('Nama simpanan').fill('Emas saya');
  await page.getByLabel('Jenis simpanan').selectOption('gold');
  await page.getByRole('button', { name: 'Simpan Simpanan' }).click();

  const savings = page.getByRole('article', { name: 'Emas saya' });
  const dialog = page.getByRole('dialog');
  const history = page.getByRole('region', { name: 'Riwayat Investasi' });
  await page.getByRole('button', { name: 'Riwayat Investasi' }).click();
  await expect(history).toContainText('Setoran dan penarikan akan muncul di sini.');
  await page.getByRole('button', { name: 'Kembali ke Investasi' }).click();
  for (const [source, weight] of [['bca', '1,5'], ['cash', '0.5']]) {
    await savings.getByRole('button', { name: 'Setor', exact: true }).click();
    await expect(dialog.getByLabel('Nominal rupiah')).toHaveCount(0);
    await dialog.getByLabel('Berat emas (gram)').fill(weight);
    await dialog.getByLabel('Sumber setoran (opsional)').selectOption(source);
    await dialog.getByRole('button', { name: 'Setor emas' }).click();
    await expect(dialog).toBeHidden();
  }
  await page.unroute('**/api/v1/gold/spot');
  await page.route('**/api/v1/gold/spot', route => route.fulfill({
    json: { symbol: 'XAU', quote_currency: 'USD', unit: 'troy_ounce', contract_type: 'spot', price: '3110.35', is_stale: false, usd_idr: 15000, fx_updated_at: '2026-12-01' },
  }));
  await page.reload();
  await expect(savings).toContainText('2 gram');
  await expect(savings).toContainText(/Estimasi nilai Rp\s*3\.000\.000/);
  await expect(savings.locator('dl div').filter({ hasText: 'BCA' })).toContainText('75%');
  await expect(savings.locator('dl div').filter({ hasText: 'Tunai' })).toContainText('25%');

  await page.getByRole('button', { name: 'Riwayat Investasi' }).click();
  await expect(history.getByText(/Tunai → Emas saya/)).toBeVisible();

  await history.getByRole('listitem').filter({ hasText: 'Tunai → Emas saya' }).getByRole('button', { name: 'Ubah Setoran emas' }).click();
  await dialog.getByLabel('Berat emas (gram)').fill('0,75');
  await dialog.getByRole('button', { name: 'Simpan perubahan' }).click();
  await page.getByRole('button', { name: 'Kembali ke Investasi' }).click();
  await expect(savings).toContainText('2,25 gram');

  await savings.getByRole('button', { name: 'Tarik', exact: true }).click();
  await dialog.getByLabel('Berat emas (gram)').fill('1,5');
  await dialog.getByLabel('Dompet tujuan (opsional)').selectOption('bca');
  await dialog.getByRole('button', { name: 'Tarik emas' }).click();
  await expect(savings).toContainText('0,75 gram');
  await expect(savings.locator('dl')).not.toContainText('BCA');
  await expect(savings.locator('dl')).toContainText('100%');
  await page.getByRole('button', { name: 'Riwayat Investasi' }).click();
  await history.getByRole('group', { name: 'Jenis riwayat investasi' }).getByRole('button', { name: 'Penarikan', exact: true }).click();
  await expect(history).toContainText('Emas saya → Bank BCA Utama');
  await expect(history.getByRole('listitem')).toHaveCount(1);

  await history.getByRole('button', { name: 'Semua transaksi' }).click();
  await page.getByRole('button', { name: 'Semua dompet' }).click();
  await page.getByRole('option', { name: 'Emas saya' }).click();
  const deposit = page.getByRole('row').filter({ hasText: 'Sumber: Bank BCA Utama' });
  const withdrawal = page.getByRole('row').filter({ hasText: 'Penarikan emas' });
  await expect(withdrawal).toContainText('Ke Bank BCA Utama');
  await expect(withdrawal).not.toContainText('Dompet tujuan emas:');
  await expect(deposit).toContainText('+1,5 gram');
  await expect(deposit).not.toContainText(/Rp/);
  await deposit.getByRole('button', { name: 'Ubah Setoran emas' }).click();
  await expect(dialog.getByLabel('Berat emas (gram)')).toHaveValue('1,5');
  await expect(dialog.getByLabel('Sumber setoran (opsional)')).toHaveValue('bca');
});

test('riwayat investasi tersendiri memuat transaksi lintas periode dan bisa dibuka ulang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.addInitScript(() => {
    const common = { type: 'transfer', amount: 500, category: 'Investasi' };
    localStorage.setItem('fintrack-demo-v1', JSON.stringify({
      name: 'QA', budgets: [], recurring: [],
      wallets: [
        { id: 'cash', name: 'Tunai QA', type: 'cash', openingBalance: 50_000, color: '#235347' },
        { id: 'saved', name: 'Simpanan QA', type: 'investment', openingBalance: 0, color: '#235347' },
      ],
      entries: [
        ...Array.from({ length: 41 }, (_, index) => ({
          ...common, id: String(index), title: `Setoran QA ${index}`, walletId: 'cash', targetWalletId: 'saved', date: '2025-12-15',
        })),
        { ...common, id: 'old', title: 'Setoran tertua', walletId: 'cash', targetWalletId: 'saved', date: '2025-01-01' },
        { ...common, id: 'out', title: 'Penarikan QA', walletId: 'saved', targetWalletId: 'cash', date: '2026-01-15' },
      ],
    }));
  });
  await page.goto('/investments?mode=lokal');
  await page.getByRole('button', { name: 'Riwayat Investasi' }).click();
  await expect(page).toHaveURL(/view=history/);
  const history = page.getByRole('region', { name: 'Riwayat Investasi' });
  await expect(history.getByRole('listitem')).toHaveCount(40);
  await expect(history.getByRole('listitem').first()).toContainText('Penarikan QA');
  await history.getByRole('button', { name: 'Tampilkan lebih banyak' }).click();
  await expect(history.getByRole('listitem')).toHaveCount(43);
  await expect(history.getByRole('listitem').last()).toContainText('Setoran tertua');
  await history.getByRole('group', { name: 'Jenis riwayat investasi' }).getByRole('button', { name: 'Penarikan', exact: true }).click();
  await expect(history.getByRole('group', { name: 'Jenis riwayat investasi' }).getByRole('button', { name: 'Penarikan', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await history.getByRole('group', { name: 'Jenis riwayat investasi' }).getByRole('button', { name: 'Setoran', exact: true }).click();
  await expect(history.getByRole('listitem').first()).toContainText('Setoran QA');
  await expect(history.getByText('Penarikan QA')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Riwayat Investasi' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Investasi', exact: true })).toBeVisible();
});

test('rentang anggaran 30 hari bisa diubah menjadi anggaran bulanan berulang', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 15, 12));
  await page.goto('/budgets');
  await page.getByLabel('Pilih bulan').fill('2027-01');
  await page.getByRole('button', { name: 'Buat anggaran' }).click();
  await page.getByLabel('Judul anggaran').fill('Uang makan 30 hari');
  await page.getByLabel('Periode').selectOption('range');
  await page.getByLabel('Tanggal mulai').fill('2027-01-20');
  await page.getByRole('button', { name: '30 hari' }).click();
  await expect(page.getByLabel('Tanggal selesai')).toHaveValue('2027-02-18');
  await page.getByLabel('Nominal rupiah').fill('300000');
  await page.getByRole('button', { name: 'Simpan Anggaran' }).click();
  await expect(page.locator('.budget-card')).toHaveCount(1);
  await page.getByLabel('Pilih bulan').fill('2027-02');
  await expect(page.locator('.budget-card')).toContainText('30 hari');
  await page.reload();
  await page.getByLabel('Pilih bulan').fill('2027-02');
  await expect(page.locator('.budget-card').getByRole('heading', { name: 'Uang makan 30 hari' })).toBeVisible();
  await page.getByLabel('Pilih bulan').fill('2027-03');
  await expect(page.locator('.budget-card')).toHaveCount(0);

  await page.getByLabel('Pilih bulan').fill('2027-02');
  await page.locator('.budget-card').getByRole('button', { name: 'Ubah' }).click();
  await page.getByLabel('Periode').selectOption('cycle');
  await expect(page.getByLabel('Bulan mulai')).toHaveValue('2027-01');
  await page.getByRole('button', { name: 'Simpan Anggaran' }).click();
  await expect(page.locator('.budget-card')).toHaveCount(1);

  await page.reload();
  await page.getByLabel('Pilih bulan').fill('2027-03');
  await expect(page.locator('.budget-card')).toHaveCount(1);
  await expect(page.locator('.budget-card')).toContainText('Berulang setiap bulan');
  await expect(page.locator('.budget-summary')).toContainText('300.000');
});

test('anggaran berulang mencakup seluruh bulan dengan satu kartu dan satu limit', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 11, 15, 12));
  const budget = { id: 'food', category: 'Makanan & Minuman', title: 'Uang makan', limit: 300000, startDate: '2026-12-01', repeatEveryDays: 30 };
  const base = { type: 'expense', walletId: 'cash', category: budget.category, title: 'Makan' };
  const entries = [
    { date: '2026-11-30', amount: 100000 },
    { date: '2026-12-01', amount: 20000 },
    { date: '2026-12-31', amount: 40000 },
    { date: '2027-01-01', amount: 50000 },
    { date: '2027-01-31', amount: 80000 },
    { date: '2027-02-01', amount: 90000 },
    { date: '2027-02-28', amount: 120000 },
    { date: '2027-03-01', amount: 110000 },
  ].map((entry, index) => ({ ...base, ...entry, id: `meal-${index}` }));
  const data = {
    name: 'Tester',
    wallets: [{ id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 500000, color: '#10b981' }],
    entries,
    budgets: [budget],
    recurring: [],
  };
  await page.route('**/api/v1/bootstrap', route => route.fulfill({
    json: { configured: true, user: { id: 'qa-user', name: 'Tester' }, version: '1', data },
  }));
  await page.goto('/budgets');

  const month = page.getByLabel('Pilih bulan');
  const card = page.locator('.budget-card');
  const summary = page.locator('.budget-summary');
  const summaryProgress = summary.getByRole('progressbar');
  async function expectMonth(range: string, spent: number, remaining: string) {
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('heading', { name: budget.title })).toBeVisible();
    await expect(card.getByRole('combobox')).toHaveCount(0);
    await expect(card.locator('.budget-range')).toHaveText(`${range} · Berulang setiap bulan`);
    await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(spent));
    await expect(summaryProgress).toHaveAttribute('aria-valuenow', String(spent));
    await expect(summaryProgress).toHaveAttribute('aria-valuemax', String(budget.limit));
    await expect(summary.getByText('Sisa tersedia', { exact: true }).locator('..')).toContainText(remaining);
  }

  await expect(month).toHaveValue('2026-12');
  await expectMonth('1 Des 2026 sampai 31 Des 2026', 60000, '240.000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await month.fill('2027-01');
  await expectMonth('1 Jan 2027 sampai 31 Jan 2027', 130000, '170.000');
  await month.fill('2027-02');
  await expectMonth('1 Feb 2027 sampai 28 Feb 2027', 210000, '90.000');
  await month.fill('2026-11');
  await expect(card).toHaveCount(0);
});
