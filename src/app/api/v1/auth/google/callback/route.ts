import { NextRequest, NextResponse } from 'next/server';
import { configured } from '@/server/db';
import { authBasePath, authOrigin, getAuth, googleConfigured } from '@/server/better-auth';

export const runtime = 'nodejs';
export async function GET(request: NextRequest) {
  const origin = authOrigin();
  if (configured() && origin && googleConfigured()) {
    try {
      const auth = await getAuth();
      const callback = new URL(`${authBasePath}/callback/google`, origin);
      callback.search = request.nextUrl.search;
      return await auth.handler(new Request(callback, { headers: request.headers }));
    } catch { /* Send users back to login if the OAuth callback fails. */ }
  }
  return new NextResponse(null, { status: 302, headers: { Location: '/login?auth_error=google_failed', 'Cache-Control': 'no-store' } });
}
