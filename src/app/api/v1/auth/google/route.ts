import { NextRequest, NextResponse } from 'next/server';
import { configured } from '@/server/db';
import { copyAuthCookies, rateLimit } from '@/server/auth';
import { getAuth, googleConfigured } from '@/server/better-auth';

export const runtime = 'nodejs';
export async function GET(request: NextRequest) {
  const redirect = (location: string) => new NextResponse(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });
  if (!configured() || !googleConfigured()) return redirect('/login?auth_error=google_unavailable');
  try {
    const auth = await getAuth();
    const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
    if (!await rateLimit(`google:${ip}`, 30)) return redirect('/login?auth_error=google_failed');
    const result = await auth.api.signInSocial({
      headers: request.headers,
      body: { provider: 'google', callbackURL: '/', errorCallbackURL: '/login?auth_error=google_failed', disableRedirect: true },
      asResponse: true,
    });
    if (!result.ok) return redirect('/login?auth_error=google_failed');
    const { url } = await result.json();
    if (typeof url !== 'string' || new URL(url).origin !== 'https://accounts.google.com') return redirect('/login?auth_error=google_failed');
    return copyAuthCookies(result, redirect(url));
  } catch { return redirect('/login?auth_error=google_failed'); }
}
