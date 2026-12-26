import { NextRequest, NextResponse } from 'next/server';
import { configured, db, ensureSchema } from '@/server/db';
import { failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';
import { credentialState, digest, emailSchema, hashPassword, resetIdentifier, passwordSchema } from '../common';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (!configured()) return failure('Database belum dikonfigurasi', 503);
  if (!await sameOrigin()) return failure('Origin tidak valid', 403);
  await ensureSchema();
  const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
  const limit = await rateLimitWithRetryAfter(`password-reset:finish:ip:${ip}`, 10);
  if (!limit.allowed) return NextResponse.json({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter), 'Cache-Control': 'no-store' } });
  let body: unknown;
  try { body = await readBoundedJson(request, 4096); }
  catch (error) { return error instanceof PayloadTooLarge ? failure('Permintaan terlalu besar', 413) : failure('JSON tidak valid'); }
  const input = body as { email?: unknown; token?: unknown; password?: unknown } | null;
  const email = emailSchema.safeParse(input?.email);
  const token = typeof input?.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(input.token) ? input.token : null;
  const password = passwordSchema.safeParse(input?.password);
  if (!email.success || !token || !password.success) return failure('Tautan reset tidak valid atau kedaluwarsa.');
  const normalizedEmail = email.data.trim().toLowerCase();
  const perEmail = await rateLimitWithRetryAfter(`password-reset:finish:email:${normalizedEmail}`, 10);
  if (!perEmail.allowed) return NextResponse.json({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, { status: 429, headers: { 'Retry-After': String(perEmail.retryAfter), 'Cache-Control': 'no-store' } });
  const newHash = await hashPassword(password.data);
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const user = await client.query<{ id: string }>('SELECT id FROM users WHERE email=$1 FOR UPDATE', [normalizedEmail]);
    const userId = user.rows[0]?.id;
    if (!userId) { await client.query('ROLLBACK'); return failure('Tautan reset tidak valid atau kedaluwarsa.'); }
    const account = await client.query<{ id: string; account_id: string; password: string; updated_at: Date }>(
      `SELECT id,account_id,password,updated_at FROM auth_accounts
       WHERE user_id=$1 AND provider_id='credential' AND account_id=$1::TEXT AND password IS NOT NULL FOR UPDATE`, [userId],
    );
    const credential = account.rows[0];
    if (!credential) { await client.query('ROLLBACK'); return failure('Tautan reset tidak valid atau kedaluwarsa.'); }
    const state = credentialState(credential.id, credential.account_id, credential.password, credential.updated_at);
    const consumed = await client.query(
      'DELETE FROM auth_verifications WHERE identifier=$1 AND value=$2 AND expires_at>NOW() RETURNING id',
      [resetIdentifier(userId), `${digest(token)}:${state}`],
    );
    if (!consumed.rowCount) { await client.query('ROLLBACK'); return failure('Tautan reset tidak valid atau kedaluwarsa.'); }
    await client.query('UPDATE auth_accounts SET password=$1,updated_at=NOW() WHERE id=$2', [newHash, credential.id]);
    await client.query('DELETE FROM auth_sessions WHERE user_id=$1', [userId]);
    await client.query('DELETE FROM sessions WHERE user_id=$1', [userId]);
    await client.query('COMMIT');
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    return failure('Reset kata sandi tidak dapat diproses', 503);
  } finally { client.release(); }
}
