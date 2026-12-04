import { z } from 'zod';

export const newPasswordSchema = z.string().min(8).max(128).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Kata sandi maksimal 72 byte UTF-8');

export function appOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return null;
    return url.origin;
  } catch { return null; }
}

export function resetLink(base: string, token: string) {
  const url = new URL('/reset', base);
  url.hash = new URLSearchParams({ reset_token: token }).toString();
  return url.toString();
}

async function sendEmail(apiKey: string, from: string, email: string, subject: string, text: string) {
  const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [email], subject, text }), cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Email delivery failed: ${response.status}`);
}

export function sendResetEmail(apiKey: string, from: string, email: string, url: string) {
  return sendEmail(apiKey, from, email, 'Atur ulang kata sandi FinTrack', `Gunakan tautan berikut dalam 30 menit untuk mengatur ulang kata sandi Anda: ${url}\nJika Anda tidak meminta perubahan ini, abaikan email ini.`);
}

export function sendVerificationEmail(apiKey: string, from: string, email: string, url: string) {
  return sendEmail(apiKey, from, email, 'Konfirmasi email FinTrack', `Konfirmasi alamat email Anda untuk masuk ke FinTrack. Tautan berlaku selama satu jam: ${url}\nJika Anda tidak membuat akun FinTrack, abaikan email ini.`);
}
