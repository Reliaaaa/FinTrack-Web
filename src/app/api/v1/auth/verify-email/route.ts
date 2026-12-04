import { NextRequest, NextResponse } from 'next/server';
import { configured } from '@/server/db';
import { getAuth } from '@/server/better-auth';

export const runtime = 'nodejs';
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token') ?? '';
  let verified = false;
  if (configured() && token.length > 0 && token.length <= 4096) {
    try {
      const auth = await getAuth();
      verified = (await auth.api.verifyEmail({ headers: request.headers, query: { token }, asResponse: true })).ok;
    } catch { /* An unavailable or invalid link returns the user to login. */ }
  }
  return new NextResponse(null, {
    status: 303,
    headers: { Location: `/login?email_verified=${verified ? '1' : '0'}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}
