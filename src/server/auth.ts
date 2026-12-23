import { createHash } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { db, ensureSchema } from './db';
import { getAuth } from './better-auth';
import { newFinanceData } from '../lib/finance';

const COOKIE = 'fintrack_session';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export async function currentUser() {
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) return session.user;

  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const result = await db().query<{ id: string; name: string; email: string; image: string | null }>('SELECT u.id,u.name,u.email,u.image FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()', [hash(token)]);
  return result.rows[0] || null;
}
export async function deleteSession(response: NextResponse) {
  await ensureSchema();
  const token = (await cookies()).get(COOKIE)?.value;
  if (token) await db().query('DELETE FROM sessions WHERE token_hash=$1', [hash(token)]);
  response.cookies.set(COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
}

export function copyAuthCookies(source: Response, target: NextResponse) {
  for (const cookie of source.headers.getSetCookie()) target.headers.append('set-cookie', cookie);
  return target;
}

export async function readFinanceData(user: { id: string; name: string }) {
  const query = 'SELECT data,version FROM finance_data WHERE user_id=$1';
  const existing = await db().query<{ data: unknown; version: string }>(query, [user.id]);
  if (existing.rows[0]) return existing.rows[0];
  await db().query('INSERT INTO finance_data(user_id,data) VALUES($1,$2) ON CONFLICT (user_id) DO NOTHING', [user.id, JSON.stringify(newFinanceData(user.name))]);
  const initialized = await db().query<{ data: unknown; version: string }>(query, [user.id]);
  return initialized.rows[0];
}
export async function sameOrigin() {
  const h = await headers();
  const origin = h.get('origin');
  if (!origin) return false;
  const host = h.get('x-forwarded-host') || h.get('host');
  const scheme = h.get('x-forwarded-proto') || (process.env.NODE_ENV === 'production' ? 'https' : 'http');
  try { return new URL(origin).origin === `${scheme}://${host}`; } catch { return false; }
}
export async function rateLimit(key: string, limit: number) {
  return (await rateLimitWithRetryAfter(key, limit)).allowed;
}
export async function rateLimitWithRetryAfter(key: string, limit: number) {
  const result = await db().query<{ attempts: number; retry_after: number }>(`INSERT INTO auth_attempts(key,attempts,window_start) VALUES($1,1,NOW()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_attempts.window_start<NOW()-INTERVAL '15 minutes' THEN 1 ELSE auth_attempts.attempts+1 END, window_start=CASE WHEN auth_attempts.window_start<NOW()-INTERVAL '15 minutes' THEN NOW() ELSE auth_attempts.window_start END RETURNING attempts,GREATEST(1,CEIL(EXTRACT(EPOCH FROM window_start+INTERVAL '15 minutes'-NOW())))::INTEGER AS retry_after`, [hash(key)]);
  return { allowed: result.rows[0].attempts <= limit, retryAfter: result.rows[0].retry_after };
}
export const failure = (error: string, status = 400) => NextResponse.json({ error }, { status });
