import { NextRequest, NextResponse } from 'next/server';
import { authOrigin, getAuth } from '@/server/better-auth';

export async function GET(request: NextRequest) {
  const origin = authOrigin();
  const token = request.nextUrl.searchParams.get('token');
  if (!origin || !token || token.length > 4096) return new Response(null, { status: 400 });
  const auth = await getAuth();
  const verified = await auth.api.verifyEmail({ query: { token }, asResponse: true });
  const target = new URL('/login', origin);
  target.searchParams.set('verification', verified.ok ? 'success' : 'failed');
  return NextResponse.redirect(target, { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
