import { NextRequest, NextResponse } from 'next/server';
import { configured } from '@/server/db';
import { authBasePath, authOrigin, getAuth, googleConfigured } from '@/server/better-auth';

export const runtime = 'nodejs';

const safeLinkErrorCodes: Record<string, string> = {
  email_does_not_match: 'email_mismatch',
  account_already_linked_to_different_user: 'account_conflict',
  unable_to_link_account: 'link_failed',
  state_not_found: 'state_invalid',
  state_mismatch: 'state_invalid',
  invalid_code: 'google_callback_failed',
  no_code: 'google_callback_failed',
  nonce_binding_missing: 'google_callback_failed',
  issuer_mismatch: 'google_callback_failed',
  unable_to_get_user_info: 'google_callback_failed',
  email_not_verified: 'google_email_unverified',
  email_not_found: 'google_email_unavailable',
  access_denied: 'google_cancelled',
};

function sanitizeLinkError(response: Response, origin: string) {
  const location = response.headers.get('location');
  if (!location) return response;
  let target: URL;
  try { target = new URL(location, origin); }
  catch { return response; }
  if (target.origin !== origin || target.searchParams.get('auth') !== 'google_link_error' || !target.searchParams.has('error')) return response;
  const rawCode = target.searchParams.get('error') || '';
  target.searchParams.delete('error');
  target.searchParams.delete('error_description');
  target.searchParams.set('reason', Object.hasOwn(safeLinkErrorCodes, rawCode) ? safeLinkErrorCodes[rawCode] : 'link_failed');
  const headers = new Headers(response.headers);
  headers.delete('location');
  headers.delete('set-cookie');
  for (const cookie of response.headers.getSetCookie()) headers.append('set-cookie', cookie);
  headers.set('Location', target.toString());
  headers.set('Cache-Control', 'no-store');
  return new Response(null, { status: response.status, headers });
}

export async function GET(request: NextRequest) {
  const origin = authOrigin();
  if (configured() && origin && googleConfigured()) {
    try {
      const auth = await getAuth();
      const callback = new URL(`${authBasePath}/callback/google`, origin);
      callback.search = request.nextUrl.search;
      const response = await auth.handler(new Request(callback, { headers: request.headers }));
      return sanitizeLinkError(response, origin);
    } catch {
      console.warn('Google OAuth callback failed');
    }
  }
  return new NextResponse(null, { status: 302, headers: { Location: '/login?auth_error=google_failed', 'Cache-Control': 'no-store' } });
}
