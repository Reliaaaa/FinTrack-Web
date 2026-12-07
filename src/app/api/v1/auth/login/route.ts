import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { configured, db, ensureSchema } from '@/server/db';
import { copyAuthCookies, failure, rateLimit, sameOrigin } from '@/server/auth';
import { getAuth } from '@/server/better-auth';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';
export const runtime = 'nodejs';
const schema = z.object({ email: z.email().max(255), password: z.string().min(1).max(128) });
export async function POST(request: NextRequest) {
  if (!configured()) return failure('Database belum dikonfigurasi', 503);
  if (!await sameOrigin()) return failure('Origin tidak valid', 403);
  await ensureSchema();
  const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
  if (!await rateLimit(`login:${ip}`, 20)) return failure('Terlalu banyak percobaan. Coba lagi nanti.', 429);
  let input: unknown; try { input = await readBoundedJson(request, 4096); } catch (error) { return error instanceof PayloadTooLarge ? failure('Permintaan terlalu besar', 413) : failure('JSON tidak valid'); }
  const parsed = schema.safeParse(input); if (!parsed.success) return failure('Email atau kata sandi tidak valid');
  if (!await rateLimit(`login:email:${parsed.data.email.toLowerCase()}`, 10)) return failure('Terlalu banyak percobaan. Coba lagi nanti.', 429);
  try {
    const auth = await getAuth();
    const email = parsed.data.email.toLowerCase();
    const credential = async () => (await db().query<{ password: string | null }>(
      "SELECT a.password FROM auth_accounts a JOIN users u ON u.id=a.user_id WHERE u.email=$1 AND a.provider_id='credential' AND a.account_id=u.id::TEXT FOR SHARE OF a",
      [email],
    )).rows[0]?.password;
    const before = await credential();
    const result = await auth.api.signInEmail({ headers: request.headers, body: { email, password: parsed.data.password }, asResponse: true });
    if (result.status === 403 && (await result.clone().json()).code === 'EMAIL_NOT_VERIFIED') {
      return failure('Periksa email Anda untuk memverifikasi alamat sebelum masuk.', 403);
    }
    if (!result.ok) return result.status === 401 || result.status === 400 ? failure('Email atau kata sandi salah', 401) : failure('Tidak dapat masuk', 500);

    // Reject the new session if the credential changed while signing in.
    if (!before || before !== await credential()) {
      const { token } = await result.json();
      await db().query('DELETE FROM auth_sessions WHERE token=$1', [token]);
      return failure('Email atau kata sandi salah', 401);
    }
    return copyAuthCookies(result, NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } }));
  } catch { return failure('Tidak dapat masuk', 500); }
}
