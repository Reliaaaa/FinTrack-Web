'use client';

import { useEffect, useRef, useState } from 'react';
import { Link2, Unlink } from 'lucide-react';
import { MotionButton } from './MotionButton';

type LinkedAccounts = { googleLinked: boolean; googleEmail?: string | null; passwordEnabled: boolean };

export function GoogleAccountSettings() {
  const [accounts, setAccounts] = useState<LinkedAccounts | null>(null);
  const [password, setPassword] = useState('');
  const [dialog, setDialog] = useState<'link' | 'unlink' | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const requestLocked = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const url = new URL(location.href);
    const result = url.searchParams.get('auth');
    if (result) {
      const reason = url.searchParams.get('reason');
      if (result === 'google_linked') setNotice('Akun Google berhasil dihubungkan.');
      else setError(linkErrorMessage(reason, url.searchParams.get('retry_after')));
      url.searchParams.delete('auth');
      url.searchParams.delete('reason');
      url.searchParams.delete('retry_after');
      history.replaceState(null, '', url);
    }
    fetch('/api/v1/auth/accounts', { cache: 'no-store', signal: controller.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Status akun gagal dimuat.');
      setAccounts(body);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Status akun gagal dimuat.');
    });
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => {
    const unlockOnRestore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      requestLocked.current = false;
      setBusy(false);
      setPassword('');
    };
    addEventListener('pageshow', unlockOnRestore);
    return () => removeEventListener('pageshow', unlockOnRestore);
  }, []);

  async function link(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestLocked.current) return;
    requestLocked.current = true;
    setBusy(true);
    setError('');
    let safeMessage = 'Gagal menghubungkan akun Google. Coba lagi.';
    const targetForm = event.currentTarget;
    const form = new FormData(targetForm);
    try {
      const response = await fetch('/api/v1/auth/accounts/google/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        redirect: 'error',
        body: JSON.stringify({ password: form.get('password'), callbackURL: form.get('callbackURL') }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        safeMessage = linkErrorMessage(body.error, response.headers.get('Retry-After'));
        throw new Error();
      }
      let destination: URL | null = null;
      try { if (typeof body.url === 'string') destination = new URL(body.url); } catch { /* Reject malformed provider URLs below. */ }
      if (!destination || destination.protocol !== 'https:' || destination.origin !== 'https://accounts.google.com' || destination.username || destination.password) {
        safeMessage = 'Tautan Google tidak valid. Silakan coba lagi.';
        throw new Error();
      }
      setPassword('');
      targetForm.reset();
      location.assign(destination.toString());
    } catch {
      setError(safeMessage);
      requestLocked.current = false;
      setBusy(false);
    }
  }

  async function unlink(event: React.FormEvent) {
    event.preventDefault();
    if (requestLocked.current) return;
    requestLocked.current = true;
    setBusy(true);
    setError('');
    let safeMessage = 'Gagal memutuskan hubungan. Coba lagi.';
    try {
      const response = await fetch('/api/v1/auth/accounts/google', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const body = await response.json();
      if (!response.ok) {
        safeMessage = body.error === 'invalid_password' ? 'Kata sandi salah. Coba lagi.'
          : body.error === 'reauth_required' ? 'Sesi perlu diperbarui. Keluar lalu masuk kembali, kemudian coba lagi.'
          : body.error === 'last_sign_in_method' ? 'Tambahkan metode masuk lain sebelum memutuskan hubungan Google.'
          : body.error === 'rate_limited' ? `Terlalu banyak permintaan. Coba lagi dalam ${retryWait(response.headers.get('Retry-After'))}.`
          : 'Gagal memutuskan hubungan. Coba lagi.';
        throw new Error();
      }
      setAccounts(previous => previous ? { ...previous, googleLinked: false, googleEmail: null } : previous);
      setDialog(null);
      setPassword('');
      setNotice('Akun Google berhasil diputuskan.');
    } catch {
      setError(safeMessage);
    } finally {
      requestLocked.current = false;
      setBusy(false);
    }
  }

  return <section className="card padded-card">
    <div className="section-heading"><div><h2>Akun Terhubung</h2><p>Kelola metode masuk ke akun Anda</p></div><Link2 size={19} aria-hidden="true" /></div>
    {!accounts ? <>
      <p role={error ? 'alert' : 'status'}>{error || 'Memeriksa akun terhubung…'}</p>
      {error && <MotionButton type="button" className="button button-outline" onClick={() => { setError(''); setLoadAttempt(value => value + 1); }}>Coba lagi</MotionButton>}
    </> : accounts.googleLinked ? <>
      <p className="setting-description"><strong>Terhubung</strong>{accounts.googleEmail ? ` · ${accounts.googleEmail}` : ''}</p>
      {accounts.passwordEnabled && <MotionButton type="button" className="button button-outline" onClick={() => { setDialog('unlink'); setPassword(''); setError(''); }}><Unlink size={16} /> Putuskan Hubungan</MotionButton>}
    </> : <MotionButton type="button" className="button button-outline" disabled={!accounts.passwordEnabled} onClick={() => { setDialog('link'); setPassword(''); setError(''); }}><GoogleMark /> Hubungkan Akun Google</MotionButton>}
    {notice && <p className="small-note" role="status">{notice}</p>}
    {error && accounts && <p className="small-note" role="alert">{error}</p>}
    {accounts?.googleLinked && !accounts.passwordEnabled && <p className="small-note">Google adalah satu-satunya metode masuk akun ini, jadi hubungan tidak dapat diputuskan.</p>}
    {dialog && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setDialog(null); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="google-account-title">
        <div className="modal-head"><h2 id="google-account-title">Konfirmasi kata sandi</h2></div>
        <form className="modal-form" action={dialog === 'link' ? '/api/v1/auth/accounts/google/link' : undefined}
          method={dialog === 'link' ? 'POST' : undefined} onSubmit={dialog === 'link' ? link : unlink}>
          {dialog === 'link' && <input type="hidden" name="callbackURL" value="/settings?auth=google_linked" />}
          <label>Kata sandi<input type="password" name="password" autoComplete="current-password" required autoFocus
            value={password} onChange={event => setPassword(event.target.value)} /></label>
          {error && <p role="alert">{error}</p>}
          <div className="modal-footer">
            <MotionButton type="button" className="button button-outline" disabled={busy} onClick={() => setDialog(null)}>Batal</MotionButton>
            <MotionButton className="button button-dark" type="submit" disabled={busy}>{busy ? 'Memproses…' : dialog === 'link' ? 'Lanjutkan ke Google' : 'Putuskan Hubungan'}</MotionButton>
          </div>
        </form>
      </section>
    </div>}
  </section>;
}

function linkErrorMessage(code: unknown, retryAfter: string | null) {
  if (code === 'rate_limited') return `Terlalu banyak permintaan. Coba lagi dalam ${retryWait(retryAfter)}.`;
  if (code === 'invalid_password') return 'Kata sandi salah. Coba lagi.';
  if (code === 'reauth_required') return 'Sesi perlu diperbarui. Keluar lalu masuk kembali, kemudian coba lagi.';
  if (code === 'already_linked') return 'Akun Google sudah terhubung.';
  if (code === 'account_conflict' || code === 'email_mismatch') return 'Akun Google ini tidak cocok atau sudah terhubung ke akun lain.';
  if (code === 'google_cancelled') return 'Proses Google dibatalkan. Anda dapat mencoba lagi.';
  if (code === 'google_email_unverified' || code === 'google_email_unavailable') return 'Email Google tidak dapat diverifikasi. Gunakan akun Google dengan email terverifikasi.';
  if (code === 'state_invalid' || code === 'google_callback_failed') return 'Verifikasi Google gagal atau kedaluwarsa. Silakan mulai lagi.';
  return 'Gagal menghubungkan akun Google. Coba lagi.';
}

function retryWait(value: string | null) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 1) return 'beberapa saat';
  if (seconds < 60) return `${Math.ceil(seconds)} detik`;
  return `${Math.ceil(seconds / 60)} menit`;
}

function GoogleMark() {
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 48 48">
    <path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.8 6-14.9Z" />
    <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5c-1.8 1.2-4 1.9-6.8 1.9-5.2 0-9.6-3.5-11.2-8.2H5.9v5.2A20 20 0 0 0 24 44Z" />
    <path fill="#4A90E2" d="M12.8 27.9a12 12 0 0 1 0-7.8v-5.2H5.9a20 20 0 0 0 0 18.2l6.9-5.2Z" />
    <path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.9-5.9A19.6 19.6 0 0 0 24 4 20 20 0 0 0 5.9 14.9l6.9 5.2c1.6-4.7 6-8.2 11.2-8.2Z" />
  </svg>;
}
