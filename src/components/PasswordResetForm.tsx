'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { PasswordField } from './PasswordField';
import styles from './AuthWelcome.module.css';

export default function PasswordResetForm() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const next = new URLSearchParams(location.hash.slice(1)).get('token');
    setToken(next && /^[a-f0-9]{64}$/.test(next) ? next : '');
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    setError('');
    if (password !== confirm) return setError('Konfirmasi kata sandi tidak cocok.');
    if (new TextEncoder().encode(password).length > 72) return setError('Kata sandi maksimal 72 byte UTF-8.');
    setBusy(true);
    try {
      const response = await fetch('/api/v1/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Kata sandi belum dapat diubah.');
      history.replaceState(null, '', location.pathname);
      setToken('');
      setPassword('');
      setConfirm('');
      setNotice('Kata sandi berhasil diubah. Silakan masuk dengan kata sandi baru.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kata sandi belum dapat diubah.');
    } finally { setBusy(false); }
  }

  return <main className={`auth-page ${styles.page}`}>
    <div className="auth-form-side">
      <div className="auth-form-wrap">
        <h1>Atur ulang kata sandi</h1>
        {notice && <p role="status">{notice}</p>}
        {token === '' && !notice && <p role="alert">Tautan tidak valid. Minta tautan baru dari halaman masuk.</p>}
        {token && <form onSubmit={submit}>
          <PasswordField label="Kata sandi baru" autoComplete="new-password" minLength={8} maxLength={72} required value={password} onChange={event => setPassword(event.target.value)} />
          <PasswordField label="Konfirmasi kata sandi" autoComplete="new-password" minLength={8} maxLength={72} required value={confirm} onChange={event => setConfirm(event.target.value)} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-dark auth-submit" disabled={busy}>{busy ? 'Memproses…' : 'Simpan kata sandi'}</button>
        </form>}
        <p className="auth-switch"><Link href="/login">Kembali ke halaman masuk</Link></p>
      </div>
    </div>
  </main>;
}
