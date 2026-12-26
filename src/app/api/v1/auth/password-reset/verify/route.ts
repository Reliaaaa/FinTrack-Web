import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkPasswordResetOtp } from '@/server/better-auth';
import { configured, db, ensureSchema } from '@/server/db';
import { failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';
import { createResetToken, credentialState, digest, emailSchema, genericVerifyMessage, otpIdentifier, otpSchema, otpStateIdentifier, resetIdentifier } from '../common';

export const runtime = 'nodejs';

const schema = z.object({ email: emailSchema, otp: otpSchema });

export async function POST(request: NextRequest) {
  if (!configured()) return failure('Database belum dikonfigurasi', 503);
  if (!await sameOrigin()) return failure('Origin tidak valid', 403);
  await ensureSchema();
  const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
  const limit = await rateLimitWithRetryAfter(`password-reset:verify:ip:${ip}`, 20);
  if (!limit.allowed) return NextResponse.json({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter), 'Cache-Control': 'no-store' } });
  let body: unknown;
  try { body = await readBoundedJson(request, 2048); }
  catch (error) { return error instanceof PayloadTooLarge ? failure('Permintaan terlalu besar', 413) : failure('JSON tidak valid'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return failure(genericVerifyMessage);
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const perEmail = await rateLimitWithRetryAfter(`password-reset:verify:email:${normalizedEmail}`, 20);
  if (!perEmail.allowed) return NextResponse.json({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, { status: 429, headers: { 'Retry-After': String(perEmail.retryAfter), 'Cache-Control': 'no-store' } });

  const identifier = otpIdentifier(normalizedEmail);
  const prior = await db().query<{ id: string; value: string; created_at: Date; expires_at: Date }>(
    `SELECT id,value,created_at,expires_at FROM auth_verifications
     WHERE identifier=$1 AND expires_at>NOW() ORDER BY created_at DESC,id DESC LIMIT 1`, [identifier],
  );
  if (!prior.rows[0]) return failure(genericVerifyMessage, 400);
  const issuedState = await db().query<{ value: string }>(
    'SELECT value FROM auth_verifications WHERE identifier=$1 AND expires_at>NOW() ORDER BY created_at DESC,id DESC LIMIT 1', [otpStateIdentifier(normalizedEmail)],
  );
  try {
    await checkPasswordResetOtp(normalizedEmail, parsed.data.otp);
  } catch { return failure(genericVerifyMessage, 400); }

  const token = createResetToken();
  const tokenHash = digest(token);
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const account = await client.query<{ id: string; user_id: string; account_id: string; password: string; updated_at: Date }>(
      `SELECT a.id,a.user_id,a.account_id,a.password,a.updated_at FROM users u JOIN auth_accounts a ON a.user_id=u.id
       WHERE u.email=$1 AND a.provider_id='credential' AND a.account_id=u.id::TEXT AND a.password IS NOT NULL
       FOR UPDATE OF a`, [normalizedEmail],
    );
    const credential = account.rows[0];
    if (!credential) { await client.query('ROLLBACK'); return failure(genericVerifyMessage, 400); }
    const expectedState = `${prior.rows[0].id}:${new Date(prior.rows[0].created_at).toISOString()}:${credential.id}:${credentialState(credential.id, credential.account_id, credential.password, credential.updated_at)}`;
    if (!issuedState.rows[0] || issuedState.rows[0].value !== expectedState) { await client.query('ROLLBACK'); return failure(genericVerifyMessage, 400); }
    const consumed = await client.query(
      `DELETE FROM auth_verifications WHERE id=$1 AND identifier=$2 AND value=$3 AND created_at=$4 AND expires_at=$5 AND expires_at>NOW() RETURNING id`,
      [prior.rows[0].id, identifier, prior.rows[0].value, prior.rows[0].created_at, prior.rows[0].expires_at],
    );
    if (!consumed.rowCount) { await client.query('ROLLBACK'); return failure(genericVerifyMessage, 400); }
    await client.query('DELETE FROM auth_verifications WHERE identifier=$1 AND value=$2', [otpStateIdentifier(normalizedEmail), expectedState]);
    const credentialSnapshot = credentialState(credential.id, credential.account_id, credential.password, credential.updated_at);
    const resetProofValue = `${tokenHash}:${credentialSnapshot}`;
    const proofId = resetIdentifier(credential.user_id);
    await client.query('DELETE FROM auth_verifications WHERE identifier=$1', [proofId]);
    await client.query('INSERT INTO auth_verifications(identifier,value,expires_at,created_at,updated_at) VALUES($1,$2,NOW()+INTERVAL \'10 minutes\',NOW(),NOW())', [proofId, resetProofValue]);
    await client.query('COMMIT');
    return NextResponse.json({ token }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    return failure(genericVerifyMessage, 400);
  } finally { client.release(); }
}
