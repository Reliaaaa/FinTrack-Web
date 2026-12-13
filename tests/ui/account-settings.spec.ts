import { expect, test } from '@playwright/test';

test('pengaturan akun menyimpan foto dan meminta konfirmasi sebelum menghapus', async ({ page }) => {
  const user = { id: '4a34f99f-899d-4ead-bf9a-1fba1d68320b', name: 'QA' };
  const data = { name: user.name, wallets: [], entries: [], budgets: [], recurring: [] };
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ json: { configured: true, user, version: '1', data } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user } }));
  const actions: string[] = [];
  await page.route('**/api/v1/auth/account', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { accountId: user.id, hasPassword: true } });
    const input = route.request().postDataJSON();
    expect(input.accountId).toBe(user.id);
    if (input.action === 'delete') expect(input.confirmation).toBe('HAPUS');
    actions.push(input.action);
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto('/settings');
  const nameCard = page.locator('.settings-grid > .card').filter({ has: page.getByRole('heading', { name: 'Profil', exact: true }) });
  const photoCard = page.locator('.settings-grid > .card').filter({ has: page.getByRole('heading', { name: 'Foto profil' }) });
  await expect(photoCard).toBeVisible();
  const nameBounds = (await nameCard.boundingBox())!;
  const photoBounds = (await photoCard.boundingBox())!;
  expect(photoBounds.x).toBeGreaterThan(nameBounds.x);
  await page.getByLabel('Tambahkan foto profil').setInputFiles({
    name: 'corrupt.png',
    mimeType: 'image/png',
    buffer: Buffer.from('invalid PNG content'),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'Foto tidak dapat dibaca.' })).toBeVisible();
  expect(actions).toEqual([]);
  await page.getByLabel('Tambahkan foto profil').setInputFiles({
    name: 'valid.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMwDzX5DwADRwHAnSvEwgAAAABJRU5ErkJggg==', 'base64'),
  });
  await expect(page.locator('.header-avatar img')).toHaveAttribute('src', /^data:image\/png;base64,/);
  const photoRemoval = page.getByRole('dialog', { name: 'Hapus foto profil?' });
  await page.getByRole('button', { name: 'Hapus foto', exact: true }).click();
  await expect(photoRemoval).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(photoRemoval).toBeHidden();
  expect(actions).toEqual(['photo']);
  await expect(page.locator('.header-avatar img')).toBeVisible();
  await page.getByRole('button', { name: 'Hapus foto', exact: true }).click();
  await photoRemoval.getByRole('button', { name: 'Hapus foto', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Foto profil dihapus.' })).toBeVisible();
  await expect(page.locator('.header-avatar img')).toHaveCount(0);

  await page.getByRole('button', { name: 'Ubah kata sandi' }).click();
  await expect(page.getByRole('dialog', { name: 'Ubah kata sandi' })).toBeVisible();
  await page.getByLabel('Kata sandi saat ini', { exact: true }).fill('ValidPass123!');
  await page.getByLabel('Kata sandi baru', { exact: true }).fill('DifferentPass456!');
  await page.getByLabel('Ulangi kata sandi baru').fill('DifferentPass456!');
  await page.getByRole('button', { name: 'Simpan kata sandi' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Kata sandi diperbarui.' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Hapus akun', exact: true }).click();
  const accountRemoval = page.getByRole('dialog', { name: 'Hapus akun?' });
  await expect(accountRemoval).toBeVisible();
  const panel = accountRemoval.locator('.modal');
  await expect.poll(async () => { const box = await panel.boundingBox(); return box ? Math.round(box.y + box.height) : 0; }).toBe(844);
  await page.getByLabel('Kata sandi untuk hapus akun').fill('DifferentPass456!');
  await page.getByRole('button', { name: 'Hapus akun permanen' }).click();
  expect(actions).toEqual(['photo', 'photo', 'password']);
  await page.getByLabel('Ketik HAPUS untuk mengonfirmasi').fill('HAPUS');
  await page.getByRole('button', { name: 'Hapus akun permanen' }).click();
  await expect(page.getByText('Akun dan data yang tersimpan telah dihapus.')).toBeVisible();
  expect(actions).toEqual(['photo', 'photo', 'password', 'delete']);
});

test('unggahan potret dan lanskap dipotong dari tengah menjadi foto persegi yang tampil bulat di header', async ({ page }) => {
  const user = { id: '4a34f99f-899d-4ead-bf9a-1fba1d68320b', name: 'QA', image: '' };
  const data = { name: user.name, wallets: [], entries: [], budgets: [], recurring: [] };
  await page.route('**/api/v1/bootstrap', route => route.fulfill({ json: { configured: true, user, version: '1', data } }));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user } }));
  await page.route('**/api/v1/auth/account', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { accountId: user.id, hasPassword: true } });
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto('/settings');
  const avatar = page.getByRole('button', { name: 'Buka pengaturan' });
  const avatarPhoto = avatar.locator('img');
  async function expectRoundAvatar() {
    await expect(avatar).toHaveCSS('border-radius', '50%');
    await expect(avatar).toHaveCSS('overflow', 'hidden');
    await expect(avatarPhoto).toHaveCSS('object-fit', 'cover');
    const button = (await avatar.boundingBox())!;
    const photo = (await avatarPhoto.boundingBox())!;
    expect(button.width).toBe(button.height);
    expect(photo).toEqual(button);
  }
  for (const portrait of [true, false]) {
    const input = await page.evaluate(portrait => {
      const canvas = document.createElement('canvas');
      canvas.width = portrait ? 300 : 900;
      canvas.height = portrait ? 900 : 300;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#f00000';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = portrait ? '#0000f0' : '#00f000';
      context.fillRect(portrait ? 0 : 300, portrait ? 300 : 0, 300, 300);
      return canvas.toDataURL('image/png').split(',')[1];
    }, portrait);
    if (portrait) {
      user.image = `data:image/png;base64,${input}`;
      await page.reload();
      await expect(avatarPhoto).toHaveAttribute('src', user.image);
      await expectRoundAvatar();
    }
    const upload = page.waitForRequest(request => request.url().endsWith('/api/v1/auth/account') && request.method() === 'POST');
    await page.locator('.profile-photo-upload input').setInputFiles({
      name: portrait ? 'portrait.png' : 'landscape.png',
      mimeType: 'image/png',
      buffer: Buffer.from(input, 'base64'),
    });
    const { image } = (await upload).postDataJSON();
    expect(Buffer.from(image.split(',')[1], 'base64').length).toBeLessThanOrEqual(256 * 1024);
    const saved = await page.evaluate(async dataUrl => {
      const photo = new Image();
      photo.src = dataUrl;
      await photo.decode();
      const canvas = document.createElement('canvas');
      canvas.width = photo.naturalWidth;
      canvas.height = photo.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(photo, 0, 0);
      return {
        width: canvas.width, height: canvas.height,
        corners: [0, canvas.width - 1].flatMap(x => [0, canvas.height - 1].map(y => Array.from(context.getImageData(x, y, 1, 1).data))),
      };
    }, image);
    expect(saved.width).toBe(224);
    expect(saved.height).toBe(224);
    const center = portrait ? [0, 0, 240, 255] : [0, 240, 0, 255];
    expect(saved.corners).toEqual([center, center, center, center]);
    await expect(avatarPhoto).toHaveAttribute('src', image);
    await expectRoundAvatar();
  }
});
