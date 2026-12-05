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
