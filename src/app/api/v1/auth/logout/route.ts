import { type NextRequest, NextResponse } from 'next/server';
import { configured } from '@/server/db';
import { copyAuthCookies, deleteSession, failure, sameOrigin } from '@/server/auth';
import { getAuth } from '@/server/better-auth';
export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  if (!configured()) return failure('Database belum dikonfigurasi', 503);
  if (!await sameOrigin()) return failure('Origin tidak valid', 403);
  const auth = await getAuth();
  const result = await auth.api.signOut({ headers: request.headers, asResponse: true });
  if (!result.ok) return failure('Tidak dapat keluar', 500);
  const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  await deleteSession(response);
  return copyAuthCookies(result, response);
}
