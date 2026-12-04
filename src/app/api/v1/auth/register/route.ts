import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { configured, ensureSchema } from '@/server/db';
import { failure, rateLimit, sameOrigin } from '@/server/auth';
import { newPasswordSchema } from '@/server/auth-providers';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';
import { emailConfigured, getAuth } from '@/server/better-auth';
export const runtime = 'nodejs';
const schema = z.object({ name: z.string().trim().min(1).max(60), email: z.email().max(255), password: newPasswordSchema });
export async function POST(request: NextRequest) {
  if (!configured()) return failure('Database belum dikonfigurasi', 503);
  if (!emailConfigured()) return failure('Pengiriman konfirmasi email belum tersedia', 503);
  if (!await sameOrigin()) return failure('Origin tidak valid', 403);
  await ensureSchema();
  const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
  if (!await rateLimit(`register:${ip}`, 10)) return failure('Terlalu banyak percobaan. Coba lagi nanti.', 429);
  let input: unknown; try { input = await readBoundedJson(request, 4096); } catch (error) { return error instanceof PayloadTooLarge ? failure('Permintaan terlalu besar', 413) : failure('JSON tidak valid'); }
  const parsed = schema.safeParse(input); if (!parsed.success) return failure('Nama, email, atau kata sandi tidak valid');
  if (!await rateLimit(`register:email:${parsed.data.email.toLowerCase()}`, 5)) return failure('Terlalu banyak percobaan. Coba lagi nanti.', 429);
  try {
    const auth = await getAuth();
    const result = await auth.api.signUpEmail({
      headers: request.headers,
      body: { ...parsed.data, email: parsed.data.email.toLowerCase(), callbackURL: '/login?email_verified=1' },
      asResponse: true,
    });
    if (!result.ok) return failure('Tidak dapat membuat akun', 500);
    return NextResponse.json({ ok: true, verificationRequired: true }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch { return failure('Tidak dapat membuat akun', 500); }
}
