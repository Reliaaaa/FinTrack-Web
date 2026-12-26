import { after, NextRequest, NextResponse } from 'next/server';
import { createPasswordResetOtp } from '@/server/better-auth';
import { configured, db, ensureSchema } from '@/server/db';
import { failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';
import { credentialState, digest, emailSchema, genericRequestMessage, otpIdentifier, otpStateIdentifier, resetIdentifier, reserveEmailCooldown, sendResetOtp, smtpReady } from '../common';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (!configured()) return failure('Database belum dikonfigurasi', 503);
  if (!await sameOrigin()) return failure('Origin tidak valid', 403);
  await ensureSchema();
  const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
  const limit = await rateLimitWithRetryAfter(`password-reset:request:ip:${ip}`, 8);
  if (!limit.allowed) return NextResponse.json({ error: 'Terlalu banyak permintaan. Coba lagi nanti.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter), 'Cache-Control': 'no-store' } });
  let body: unknown;
  try { body = await readBoundedJson(request, 2048); }
  catch (error) { return error instanceof PayloadTooLarge ? failure('Permintaan terlalu besar', 413) : failure('JSON tidak valid'); }
  const parsed = emailSchema.safeParse((body as { email?: unknown } | null)?.email);
  if (!parsed.success) return failure('Email tidak valid');
  const email = parsed.data.trim().toLowerCase();
  if (!smtpReady()) return failure('Layanan email tidak tersedia sementara.', 503);
  const cooldown = await reserveEmailCooldown(email);
  if (!cooldown.allowed) return NextResponse.json({ error: 'Tunggu sebelum meminta kode baru.' }, { status: 429, headers: { 'Retry-After': String(cooldown.retryAfter), 'Cache-Control': 'no-store' } });

  try {
    const eligible = (await db().query<{ id: string; user_id: string; account_id: string; password: string; updated_at: Date }>(
      `SELECT a.id,a.user_id,a.account_id,a.password,a.updated_at FROM users u JOIN auth_accounts a ON a.user_id=u.id
       WHERE u.email=$1 AND a.provider_id='credential' AND a.account_id=u.id::TEXT AND a.password IS NOT NULL LIMIT 1`, [email],
    )).rows[0];
    const otp = await createPasswordResetOtp(email);
    const client = await db().connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM auth_verifications WHERE identifier=$1', [otpStateIdentifier(email)]);
      const latestOtp = await client.query<{ id: string; created_at: Date; expires_at: Date }>(
        'SELECT id,created_at,expires_at FROM auth_verifications WHERE identifier=$1 AND expires_at>NOW() ORDER BY created_at DESC,id DESC LIMIT 1', [otpIdentifier(email)],
      );
      const issued = latestOtp.rows[0];
      if (issued) {
        const credentialId = eligible?.id ?? 'unknown-account';
        const state = eligible ? credentialState(eligible.id, eligible.account_id, eligible.password, eligible.updated_at) : digest(`no-credential:${email}`);
        const value = `${issued.id}:${new Date(issued.created_at).toISOString()}:${credentialId}:${state}`;
        await client.query('INSERT INTO auth_verifications(identifier,value,expires_at,created_at,updated_at) VALUES($1,$2,$3,NOW(),NOW())', [otpStateIdentifier(email), value, issued.expires_at]);
      }
      await client.query('DELETE FROM auth_verifications WHERE identifier=$1', [resetIdentifier(eligible?.user_id ?? 'no-account')]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally { client.release(); }
    after(async () => { if (eligible) await sendResetOtp(email, otp).catch(() => console.error('[password-reset] OTP delivery failed')); });
    return NextResponse.json({ message: genericRequestMessage }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return failure('Permintaan tidak dapat diproses', 503);
  }
}
