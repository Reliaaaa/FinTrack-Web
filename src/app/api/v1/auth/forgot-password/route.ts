import { createHash, randomBytes } from 'node:crypto';
import { after, NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { configured, db, ensureSchema } from '@/server/db';
import { failure, rateLimit, sameOrigin } from '@/server/auth';
import { passwordResetConfig, sendPasswordResetEmail } from '@/server/password-reset-email';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';

export const runtime = 'nodejs';
const schema = z.object({ email: z.email().max(255) });
const accepted = () => NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: NextRequest) {
  const config = passwordResetConfig();
  if (!configured() || !config) return failure('Pemulihan kata sandi belum tersedia', 503);
  if (!await sameOrigin()) return failure('Origin tidak valid', 403);
  const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
  try {
    await ensureSchema();
    if (!await rateLimit(`reset-request:${ip}`, 10)) return failure('Terlalu banyak percobaan. Coba lagi nanti.', 429);
    let input: unknown;
    try { input = await readBoundedJson(request, 4096); }
    catch (error) { return error instanceof PayloadTooLarge ? failure('Permintaan terlalu besar', 413) : failure('JSON tidak valid'); }
    const parsed = schema.safeParse(input);
    if (!parsed.success) return failure('Email tidak valid');
    const email = parsed.data.email.toLowerCase();

    // Resolve account existence and send after responding, with the same response for all valid addresses.
    after(async () => {
      try {
        if (!await rateLimit(`reset-request:email:${email}`, 1)) return;
        const token = randomBytes(32).toString('hex');
        const tokenHash = createHash('sha256').update(token).digest('hex');
        const inserted = await db().query(
          `INSERT INTO password_resets (token_hash, user_id, expires_at)
           SELECT $1, u.id, NOW() + INTERVAL '14 minutes'
           FROM users u JOIN auth_accounts a ON a.user_id=u.id AND a.account_id=u.id::TEXT
           WHERE u.email=$2 AND a.provider_id='credential' AND a.password IS NOT NULL`,
          [tokenHash, email],
        );
        if (!inserted.rowCount) return;
        try { await sendPasswordResetEmail(config, email, token); }
        catch (error) {
          await db().query('DELETE FROM password_resets WHERE token_hash=$1', [tokenHash]);
          if (error instanceof Error && /^Brevo delivery failed \(\d{3}\)$/.test(error.message)) {
            console.error(error.message);
          } else {
            console.error('FinTrack password reset delivery failed');
          }
        }
      } catch { console.error('FinTrack password reset request failed'); }
    });
    return accepted();
  } catch { return failure('Pemulihan kata sandi sedang tidak tersedia', 503); }
}
