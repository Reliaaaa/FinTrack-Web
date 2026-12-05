import { z } from 'zod';
import { appOrigin } from './auth-providers';

export function passwordResetConfig(env = process.env) {
  const origin = appOrigin(env.APP_URL);
  const apiKey = env.BREVO_API_KEY?.trim();
  const sender = z.email().safeParse(env.BREVO_FROM_EMAIL?.trim());
  return origin && apiKey && sender.success ? { origin, apiKey, from: sender.data } : null;
}

export function passwordResetLink(origin: string, token: string) {
  const link = new URL('/reset-password', origin);
  // The fragment is not sent to the web server or included in referrers.
  link.hash = new URLSearchParams({ token }).toString();
  return link.toString();
}

export async function sendPasswordResetEmail(
  config: NonNullable<ReturnType<typeof passwordResetConfig>>,
  email: string,
  token: string,
  send = fetch,
) {
  const url = passwordResetLink(config.origin, token);
  const response = await send('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
    headers: { 'Content-Type': 'application/json', 'api-key': config.apiKey },
    body: JSON.stringify({
      sender: { name: 'FinTrack', email: config.from },
      to: [{ email }],
      subject: 'Atur ulang kata sandi FinTrack',
      textContent: `Buka tautan ini untuk mengatur ulang kata sandi FinTrack: ${url}\n\nTautan berlaku selama 14 menit. Jika Anda tidak memintanya, abaikan email ini.`,
    }),
  });
  if (!response.ok) throw new Error(`Brevo delivery failed (${response.status})`);
}
