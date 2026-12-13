'use client';

import { useEffect, useState } from 'react';
import { Camera, UserRound } from 'lucide-react';
import { inlineProfilePhoto, profilePhotoTypes } from '@/lib/profile-photo';
import { ConfirmationDialog } from './ConfirmationDialog';
import { MotionButton } from './MotionButton';
import { PasswordField } from './PasswordField';

const endpoint = '/api/v1/auth/account';
type AccountAction =
  | { action: 'photo'; image: string | null }
  | { action: 'password'; currentPassword: string; newPassword: string }
  | { action: 'delete'; confirmation: string; password?: string };

const profilePhotoUploadMaxBytes = 10 * 1024 * 1024;

async function cropPhoto(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Foto tidak dapat dibaca.');
  });
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    // Keep the square PNG below the existing storage limit, including transparency.
    canvas.width = canvas.height = Math.min(side, 224);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Foto tidak dapat dipotong.');
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2,
      side, side, 0, 0, canvas.width, canvas.height);
    const photo = inlineProfilePhoto(canvas.toDataURL('image/png'));
    if (!photo) throw new Error('Foto hasil potong tidak dapat disimpan.');
    return photo;
  } finally {
    bitmap.close();
  }
}

export function AccountSettings({ accountId, photo, saving, onPhoto, onDeleted }: {
  accountId: string;
  photo: string | null;
  saving: boolean;
  onPhoto: (image: string | null) => void;
  onDeleted: () => void;
}) {
  const [hasPassword, setHasPassword] = useState<boolean>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [dialog, setDialog] = useState<'photo' | 'password' | 'delete' | null>(null);
  const [busy, setBusy] = useState<AccountAction['action'] | null>(null);
  const [feedback, setFeedback] = useState<{ action: AccountAction['action']; message: string; error?: boolean }>();

  useEffect(() => {
    const request = new AbortController();
    fetch(endpoint, { cache: 'no-store', signal: request.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok || body.accountId !== accountId) throw new Error();
      setHasPassword(body.hasPassword);
    }).catch(() => {
      if (!request.signal.aborted) setLoadFailed(true);
    });
    return () => request.abort();
  }, [accountId, loadAttempt]);

  async function perform(action: AccountAction['action'], prepare: () => AccountAction | Promise<AccountAction>) {
    setBusy(action);
    setFeedback(undefined);
    try {
      const input = await prepare();
      const result = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, accountId }),
      });
      const body = await result.json();
      if (!result.ok) throw new Error(body.error || 'Perubahan belum dapat disimpan.');
    } catch (error) {
      return error instanceof Error ? error.message : 'Coba lagi.';
    } finally {
      setBusy(null);
    }
  }

  async function updatePhoto(image: File | null) {
    let savedPhoto: string | null = null;
    const error = await perform('photo', async () => {
      if (image && (!profilePhotoTypes.includes(image.type) || image.size > profilePhotoUploadMaxBytes)) {
        throw new Error('Gunakan gambar JPG, PNG, atau WebP hingga 10 MB.');
      }
      savedPhoto = image ? await cropPhoto(image) : null;
      return { action: 'photo', image: savedPhoto };
    });
    if (error) return error;
    onPhoto(savedPhoto);
    setFeedback({ action: 'photo', message: savedPhoto ? 'Foto profil diperbarui.' : 'Foto profil dihapus.' });
  }

  async function changePassword(fields: FormData) {
    const newPassword = String(fields.get('newPassword'));
    const error = await perform('password', () => {
      if (newPassword !== fields.get('repeatPassword')) throw new Error('Ulangi kata sandi baru yang sama.');
      if (new TextEncoder().encode(newPassword).length > 72) throw new Error('Kata sandi maksimal 72 byte UTF-8.');
      return { action: 'password', currentPassword: String(fields.get('currentPassword')), newPassword };
    });
    if (error) return error;
    setFeedback({ action: 'password', message: 'Kata sandi diperbarui. Sesi lain telah dikeluarkan.' });
  }

  async function removeAccount(fields: FormData) {
    if (saving) return 'Tunggu hingga penyimpanan selesai.';
    const error = await perform('delete', () => ({
      action: 'delete',
      confirmation: String(fields.get('confirmation')).trim(),
      password: hasPassword ? String(fields.get('password')) : undefined,
    }));
    if (error) return error;
    onDeleted();
  }

  function message(action: AccountAction['action']) {
    if (feedback?.action !== action) return null;
    return <p className={feedback.error ? 'danger-text' : 'green-text'} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>;
  }

  return <>
    <section className="card padded-card account-settings">
      <h2>Foto profil</h2>
      <div className="profile-photo-controls">
        <div className="profile-photo-info">
          <span className="avatar settings-avatar">{photo ? <img src={photo} alt="" /> : <UserRound size={24} aria-hidden="true" />}</span>
          <p>JPG, PNG, atau WebP hingga 10 MB. Foto otomatis dipotong dari tengah menjadi persegi.</p>
        </div>
        <div className="profile-photo-actions">
          <label className="button button-outline profile-photo-upload">
            <Camera size={18} aria-hidden="true" />{photo ? 'Ganti foto profil' : 'Tambahkan foto profil'}
            <input className="sr-only" type="file" accept={profilePhotoTypes.join(',')} disabled={busy !== null}
              onChange={async event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (!file) return;
                const error = await updatePhoto(file);
                if (error) setFeedback({ action: 'photo', message: error, error: true });
              }} />
          </label>
          {photo && <MotionButton type="button" className="button button-outline danger-text" disabled={busy !== null}
            onClick={() => setDialog('photo')}>Hapus foto</MotionButton>}
        </div>
      </div>
      {busy === 'photo' && <p role="status">Menyimpan foto…</p>}
      {message('photo')}
    </section>
    <section className="card padded-card account-settings">
      <h2>Keamanan akun</h2>
      {loadFailed ? <><p role="alert">Pengaturan keamanan belum dapat dimuat.</p><MotionButton className="button button-outline" type="button" onClick={() => { setLoadFailed(false); setLoadAttempt(value => value + 1); }}>Coba lagi</MotionButton></>
        : hasPassword === undefined ? <p role="status">Memuat pengaturan keamanan…</p> : <>
          <div className="account-security-actions">
            {hasPassword ? <MotionButton className="button button-outline" type="button" disabled={busy !== null}
              onClick={() => setDialog('password')}>Ubah kata sandi</MotionButton> : <p>Akun ini menggunakan kata sandi Google untuk masuk.</p>}
            <MotionButton className="button button-outline danger-text" type="button" disabled={busy !== null || saving}
              onClick={() => setDialog('delete')}>Hapus akun</MotionButton>
          </div>
          {message('password')}
        </>}
    </section>
    {dialog === 'photo' && <ConfirmationDialog title="Hapus foto profil?"
      description="Foto yang tersimpan akan dihapus. Akunmu akan kembali memakai ikon bawaan."
      actionLabel="Hapus foto" pendingLabel="Menghapus foto…" onClose={() => setDialog(null)} onConfirm={() => updatePhoto(null)} />}
    {dialog === 'password' && <ConfirmationDialog title="Ubah kata sandi" description="Masukkan kata sandi saat ini dan pilih kata sandi baru."
      actionLabel="Simpan kata sandi" pendingLabel="Menyimpan…" destructive={false} onClose={() => setDialog(null)} onConfirm={changePassword}>
      <PasswordField label="Kata sandi saat ini" name="currentPassword" autoComplete="current-password" required maxLength={128} />
      <PasswordField label="Kata sandi baru" name="newPassword" autoComplete="new-password" required minLength={8} maxLength={72} />
      <PasswordField label="Ulangi kata sandi baru" name="repeatPassword" autoComplete="new-password" required minLength={8} maxLength={72} />
    </ConfirmationDialog>}
    {dialog === 'delete' && <ConfirmationDialog title="Hapus akun?"
      description="Akun beserta transaksi, dompet, anggaran, dan data keuangan yang tersimpan di akun akan dihapus permanen."
      actionLabel="Hapus akun permanen" pendingLabel="Menghapus akun…" onClose={() => setDialog(null)} onConfirm={removeAccount}>
      {!hasPassword && <p>Masuk kembali dengan Google jika sesi Anda sudah lama.</p>}
      {hasPassword && <PasswordField label="Kata sandi untuk hapus akun" name="password" autoComplete="current-password" required maxLength={128} />}
      <label>Ketik HAPUS untuk mengonfirmasi<input name="confirmation" required pattern="HAPUS" autoComplete="off" /></label>
    </ConfirmationDialog>}
  </>;
}
