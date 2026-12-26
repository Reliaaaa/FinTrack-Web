import { test, expect } from '@playwright/test';

test('login publik menjelaskan mode lokal dan menjaga transaksi saat kembali', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ configured: false }) }));
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Masuk ke FinTrack' })).toBeVisible();
  await expect(page.getByText('Akun online belum tersedia.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gunakan tanpa akun' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Alamat email' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Gunakan tanpa akun' }).click();
  await expect(page).toHaveURL(/\/\?mode=lokal$/);
  await expect(page.getByText('Mode lokal.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('fintrack-demo-v1'))).toBeNull();
  await page.locator('.dock-create').click();
  await page.getByPlaceholder('Contoh: Belanja makan siang').fill('Catatan lokal QA');
  await page.getByLabel('Nominal rupiah').fill('17000');
  await page.getByRole('button', { name: 'Simpan Transaksi' }).click();
  expect(await page.evaluate(() => localStorage.getItem('fintrack-demo-v1'))).toContain('Catatan lokal QA');
  await page.getByRole('link', { name: 'Masuk / Daftar' }).click();
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { name: 'Masuk ke FinTrack' })).toBeVisible();
  await page.getByRole('button', { name: 'Gunakan tanpa akun' }).click();
  await page.goto('/transactions');
  await expect(page.getByText('Catatan lokal QA')).toBeVisible();
});

test('route login langsung tidak melebar pada empat lebar layar', async ({ page }) => {
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ configured: false }) }));
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Masuk ke FinTrack' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('grafik sambutan bergerak singkat dan mengikuti preferensi kurangi gerakan', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ configured: false }) }));
  await page.goto('/login');
  await expect(page.getByText('Contoh saldo gabungan')).toBeVisible();
  const bars = page.locator('[data-welcome-bar]');
  await expect(bars).toHaveCount(8);
  const timing = await bars.evaluateAll(nodes => nodes.map(node => {
    const { animationName, animationDelay, animationDuration } = getComputedStyle(node);
    return { animationName, seconds: parseFloat(animationDelay) + parseFloat(animationDuration) };
  }));
  expect(timing.every(bar => bar.animationName !== 'none' && bar.seconds > 0 && bar.seconds < 0.3)).toBe(true);
  expect(timing.at(-1)!.seconds).toBeGreaterThan(timing[0].seconds);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(bars.first()).toHaveCSS('animation-name', 'none');
  await expect(bars.last()).toBeVisible();
});

test('login dan daftar akun ditawarkan saat layanan akun tersedia', async ({ page }) => {
  const accountId = '11111111-1111-4111-8111-111111111111';
  const data = { name: 'UI Akun', wallets: [], entries: [], budgets: [], recurring: [] };
  let signedIn = false;
  await page.context().route('**/api/v1/bootstrap', route => route.fulfill({
    status: signedIn ? 200 : 401,
    contentType: 'application/json',
    body: JSON.stringify(signedIn ? { configured: true, user: { id: accountId, name: data.name }, version: '1', data } : { configured: true, error: 'Masuk untuk melanjutkan' }),
  }));
  await page.context().route('**/api/v1/auth/register', async route => {
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({ name: 'UI Akun', email: 'ui-qa@example.test', password: 'ValidPass123!' });
    await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  await page.context().route('**/api/v1/auth/login', async route => {
    signedIn = true;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Selamat datang kembali' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Alamat email' })).toBeVisible();
  const password = page.getByLabel('Kata sandi', { exact: true });
  await password.fill('LoginPass123!');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Lihat kata sandi' }).press('Space');
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('LoginPass123!');
  await page.getByRole('button', { name: 'Daftar gratis' }).click();
  await expect(page.getByRole('heading', { name: 'Daftar akun FinTrack' })).toBeVisible();
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByLabel('Nama lengkap').fill('UI Akun');
  await page.getByLabel('Alamat email').fill('ui-qa@example.test');
  await password.fill('ValidPass123!');
  await page.getByRole('button', { name: 'Lihat kata sandi' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Sembunyikan kata sandi' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue('ValidPass123!');
  const eye = page.getByRole('button', { name: 'Lihat kata sandi' });
  await expect(eye).toHaveText('');
  await expect(eye.locator('svg')).toBeVisible();
  await page.getByRole('button', { name: 'Buat Akun' }).click();
  await expect(page.getByRole('status')).toContainText('Permintaan diterima');
  await password.fill('ValidPass123!');
  await page.getByRole('button', { name: 'Masuk ke Dasbor' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('button', { name: 'Keluar', exact: true })).toBeVisible();
});

test('kata sandi salah membuat kolom bergetar dan merah sampai diketik ulang', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ configured: true }) }));
  await page.route('**/api/v1/auth/login', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Email atau kata sandi salah' }) }));
  await page.goto('/login');
  await page.getByLabel('Alamat email').fill('ui-qa@example.test');
  const password = page.getByLabel('Kata sandi', { exact: true });
  const control = page.locator('.password-control');
  const shake = () => control.evaluate(node => node.getAnimations().map(animation => animation.effect?.getTiming().duration));
  for (let attempt = 0; attempt < 2; attempt++) {
    await password.fill(`SalahSandi12${attempt}!`);
    await expect(password).not.toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('button', { name: 'Masuk ke Dasbor' }).click();
    await expect.poll(shake, { intervals: [20, 20, 20] }).toEqual([260]);
    await expect(password).toHaveAttribute('aria-invalid', 'true');
  }
});

test('lupa kata sandi memverifikasi OTP dan mengatur kata sandi baru', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T10:00:00Z') });
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ configured: true }) }));
  const calls: Array<{ path: string; body: Record<string, string> }> = [];
  await page.route('**/api/v1/auth/password-reset/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON() as Record<string, string>;
    calls.push({ path, body });
    if (path.endsWith('/request')) return route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    if (path.endsWith('/verify')) return route.fulfill({ status: body.otp === '123456' ? 200 : 400, contentType: 'application/json', body: JSON.stringify(body.otp === '123456' ? { token: 'mock-reset-token' } : { error: 'Kode salah.' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Lupa kata sandi?' }).click();
  await expect(page.getByRole('heading', { name: 'Lupa kata sandi?' })).toBeVisible();
  await page.getByLabel('Alamat email').fill('reset-qa@example.test');
  await page.getByRole('button', { name: 'Kirim kode verifikasi' }).click();
  await expect(page.getByRole('heading', { name: 'Verifikasi email' })).toBeVisible();
  await expect(page.getByText('Sisa waktu kode:')).toContainText(/0[34]:\d{2}/);
  const resend = page.getByRole('button', { name: /Kirim ulang dalam/ });
  await expect(resend).toBeDisabled();
  const otp = page.getByLabel('Kode verifikasi');
  await otp.fill('000000');
  await page.getByRole('button', { name: 'Verifikasi kode' }).click();
  await expect(page.locator('.form-error[role="alert"]')).toHaveText('Kode salah.');
  await otp.fill('123456');
  await page.getByRole('button', { name: 'Verifikasi kode' }).click();
  await expect(page.getByRole('heading', { name: 'Buat kata sandi baru' })).toBeVisible();
  await page.getByLabel('Kata sandi baru', { exact: true }).fill('SecurePass123!');
  await page.getByLabel('Konfirmasi kata sandi baru').fill('DifferentPass123!');
  await page.getByRole('button', { name: 'Simpan kata sandi' }).click();
  await expect(page.locator('.form-error[role="alert"]')).toHaveText('Konfirmasi kata sandi belum cocok.');
  expect(calls.some(call => call.path.endsWith('/reset'))).toBe(false);
  await page.getByLabel('Konfirmasi kata sandi baru').fill('SecurePass123!');
  await page.getByRole('button', { name: 'Simpan kata sandi' }).click();
  await expect(page.getByRole('heading', { name: 'Selamat datang kembali' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Kata sandi berhasil diperbarui');
  expect(calls).toEqual([
    { path: '/api/v1/auth/password-reset/request', body: { email: 'reset-qa@example.test' } },
    { path: '/api/v1/auth/password-reset/verify', body: { email: 'reset-qa@example.test', otp: '000000' } },
    { path: '/api/v1/auth/password-reset/verify', body: { email: 'reset-qa@example.test', otp: '123456' } },
    { path: '/api/v1/auth/password-reset/reset', body: { email: 'reset-qa@example.test', token: 'mock-reset-token', password: 'SecurePass123!' } },
  ]);
});

test('lupa kata sandi menolak kode setelah waktu kedaluwarsa', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T10:00:00Z') });
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ configured: true }) }));
  await page.route('**/api/v1/auth/password-reset/request', route => route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ ok: true }) }));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Lupa kata sandi?' }).click();
  await page.getByLabel('Alamat email').fill('expired-qa@example.test');
  await page.getByRole('button', { name: 'Kirim kode verifikasi' }).click();
  await page.clock.fastForward(240_000);
  await expect(page.getByText('Sisa waktu kode:')).toContainText('00:00');
  await expect(page.getByRole('button', { name: 'Verifikasi kode' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Kirim ulang kode' })).toBeEnabled();
});
