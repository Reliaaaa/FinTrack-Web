'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Camera, UserRound } from 'lucide-react';
import { inlineProfilePhoto, profilePhotoTypes } from '@/lib/profile-photo';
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
      return true;
    } catch (error) {
      setFeedback({ action, error: true, message: error instanceof Error ? error.message : 'Coba lagi.' });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function updatePhoto(image: File | null) {
    let savedPhoto: string | null = null;
    const saved = await perform('photo', async () => {
      if (image && (!profilePhotoTypes.includes(image.type) || image.size > profilePhotoUploadMaxBytes)) {
        throw new Error('Gunakan gambar JPG, PNG, atau WebP hingga 10 MB.');
      }
      savedPhoto = image ? await cropPhoto(image) : null;
      return { action: 'photo', image: savedPhoto };
    });
    if (saved) {
      onPhoto(savedPhoto);
      setFeedback({ action: 'photo', message: savedPhoto ? 'Foto profil diperbarui.' : 'Foto profil dihapus.' });
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const newPassword = String(fields.get('newPassword'));
    const saved = await perform('password', () => {
      if (newPassword !== fields.get('repeatPassword')) throw new Error('Ulangi kata sandi baru yang sama.');
      if (new TextEncoder().encode(newPassword).length > 72) throw new Error('Kata sandi maksimal 72 byte UTF-8.');
      return { action: 'password', currentPassword: String(fields.get('currentPassword')), newPassword };
    });
    if (saved) {
      form.reset();
      setFeedback({ action: 'password', message: 'Kata sandi diperbarui. Sesi lain telah dikeluarkan.' });
    }
  }

  async function removeAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const deleted = await perform('delete', () => ({
      action: 'delete',
      confirmation: String(fields.get('confirmation')).trim(),
      password: hasPassword ? String(fields.get('password')) : undefined,
    }));
    if (deleted) onDeleted();
  }

  function message(action: AccountAction['action']) {
    if (feedback?.action !== action) return null;
    return <p className={feedback.error ? 'danger-text' : 'green-text'} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>;
  }

  return <>
    <section className="card padded-card account-settings">
      <h2>Foto profil</h2>
      <div className="profile-photo-controls">
        <span className="avatar settings-avatar">{photo ? <img src={photo} alt="" /> : <UserRound size={24} aria-hidden="true" />}</span>
        <label className="button button-outline profile-photo-upload">
          <Camera size={18} aria-hidden="true" />{photo ? 'Ganti foto profil' : 'Tambahkan foto profil'}
          <input className="sr-only" type="file" accept={profilePhotoTypes.join(',')} disabled={busy !== null}
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void updatePhoto(file);
            }} />
        </label>
        {photo && <MotionButton type="button" className="button button-outline" disabled={busy !== null} onClick={() => void updatePhoto(null)}>Hapus foto</MotionButton>}
      </div>
      <p>JPG, PNG, atau WebP hingga 10 MB. Foto otomatis dipotong dari tengah menjadi persegi.</p>
      {busy === 'photo' && <p role="status">Menyimpan foto…</p>}
      {message('photo')}
    </section>
    <section className="card padded-card account-settings">
      <h2>Keamanan akun</h2>
      {loadFailed ? <><p role="alert">Pengaturan keamanan belum dapat dimuat.</p><MotionButton className="button button-outline" type="button" onClick={() => { setLoadFailed(false); setLoadAttempt(value => value + 1); }}>Coba lagi</MotionButton></>
        : hasPassword === undefined ? <p role="status">Memuat pengaturan keamanan…</p> : <>
          {hasPassword ? <details>
            <summary>Ganti kata sandi</summary>
            <form className="settings-form" onSubmit={changePassword}>
              <PasswordField label="Kata sandi saat ini" name="currentPassword" autoComplete="current-password" required maxLength={128} />
              <PasswordField label="Kata sandi baru" name="newPassword" autoComplete="new-password" required minLength={8} maxLength={72} />
              <PasswordField label="Ulangi kata sandi baru" name="repeatPassword" autoComplete="new-password" required minLength={8} maxLength={72} />
              <MotionButton className="button button-dark" type="submit" disabled={busy !== null}>{busy === 'password' ? 'Menyimpan…' : 'Simpan kata sandi'}</MotionButton>
              {message('password')}
            </form>
          </details> : <p>Akun ini menggunakan kata sandi Google untuk masuk.</p>}
          <details className="account-delete">
            <summary className="danger-text">Hapus akun</summary>
            <form className="settings-form" onSubmit={removeAccount}>
              <p>Akun beserta transaksi, dompet, anggaran, dan data keuangan yang tersimpan di akun akan dihapus permanen.</p>
              {!hasPassword && <p>Masuk kembali dengan Google jika sesi Anda sudah lama.</p>}
              {hasPassword && <PasswordField label="Kata sandi untuk hapus akun" name="password" autoComplete="current-password" required maxLength={128} />}
              <label>Ketik HAPUS untuk mengonfirmasi<input name="confirmation" required pattern="HAPUS" autoComplete="off" /></label>
              <MotionButton className="button button-outline danger-text" type="submit" disabled={busy !== null || saving}>{busy === 'delete' ? 'Menghapus…' : 'Hapus akun permanen'}</MotionButton>
              {message('delete')}
            </form>
          </details>
        </>}
    </section>
  </>;
}
