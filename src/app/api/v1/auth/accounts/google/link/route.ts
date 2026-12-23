import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { copyAuthCookies, currentUser, failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { authOrigin, getAuth, googleConfigured } from '@/server/better-auth';
import { configured, db } from '@/server/db';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';

export const runtime = 'nodejs';
const schema = z.object({ password: z.string().min(1).max(128), callbackURL: z.string().max(500).optional() });

export async function POST(request: NextRequest) {
  const wantsHtml = request.headers.get('accept')?.includes('text/html') ?? false;
  const origin = authOrigin() || request.nextUrl.origin;
  let callbackURL = '/settings?auth=google_linked';
  const fail = (code: string, status = 400, retryAfter?: number) => {
    if (!wantsHtml) {
      const response = NextResponse.json({ error: code }, { status, headers: { 'Cache-Control': 'no-store' } });
      if (retryAfter) response.headers.set('Retry-After', String(retryAfter));
      return response;
    }
    const target = new URL(callbackURL, origin);
    target.searchParams.set('auth', 'google_link_error');
    target.searchParams.set('reason', code);
    if (retryAfter) target.searchParams.set('retry_after', String(retryAfter));
    const response = NextResponse.redirect(target, { status: 303, headers: { 'Cache-Control': 'no-store' } });
    if (retryAfter) response.headers.set('Retry-After', String(retryAfter));
    return response;
  };
  if (!configured()) return fail('database_unavailable', 503);
  if (!await sameOrigin()) return fail('invalid_origin', 403);
  const user = await currentUser();
  if (!user) return fail('unauthenticated', 401);
  if (!googleConfigured()) return fail('google_unavailable', 503);
  let input: unknown;
  try {
    if (request.headers.get('content-type')?.includes('application/x-www-form-urlencoded') || request.headers.get('content-type')?.includes('multipart/form-data')) {
      const form = await request.formData();
      input = { password: form.get('password'), callbackURL: form.get('callbackURL') };
    } else input = await readBoundedJson(request, 4096);
  } catch (error) { return fail(error instanceof PayloadTooLarge ? 'request_too_large' : 'invalid_request', error instanceof PayloadTooLarge ? 413 : 400); }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail('invalid_request');
  if (parsed.data.callbackURL) {
    try {
      const candidate = new URL(parsed.data.callbackURL, origin);
      if (candidate.origin !== origin || !parsed.data.callbackURL.startsWith('/')) return fail('invalid_callback', 400);
      callbackURL = `${candidate.pathname}${candidate.search}${candidate.hash}`;
    } catch { return fail('invalid_callback', 400); }
  }
  const limit = await rateLimitWithRetryAfter(`account-link:${user.id}`, 5);
  if (!limit.allowed) return fail('rate_limited', 429, limit.retryAfter);
  const errorTarget = new URL(callbackURL, origin);
  errorTarget.searchParams.set('auth', 'google_link_error');
  try {
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || session.user.id !== user.id) return fail('unauthenticated', 401);
    const verify = await auth.api.verifyPassword({ headers: request.headers, body: { password: parsed.data.password }, asResponse: true });
    if (!verify.ok) return fail(verify.status === 401 || verify.status === 400 ? 'invalid_password' : 'reauth_required', verify.status === 401 || verify.status === 400 ? 403 : 401);
    const linked = await db().query('SELECT id FROM auth_accounts WHERE user_id=$1 AND provider_id=$2', [user.id, 'google']);
    if (linked.rowCount) return fail('already_linked', 409);
    const result = await auth.api.linkSocialAccount({
      headers: request.headers,
      body: { provider: 'google', callbackURL, errorCallbackURL: `${errorTarget.pathname}${errorTarget.search}${errorTarget.hash}`, disableRedirect: true },
      asResponse: true,
    });
    if (!result.ok) return fail(result.status === 409 ? 'account_conflict' : 'link_failed', result.status === 409 ? 409 : 400);
    const body = await result.json();
    if (typeof body.url !== 'string' || new URL(body.url).origin !== 'https://accounts.google.com') return fail('link_failed', 400);
    const response = wantsHtml
      ? NextResponse.redirect(body.url, { status: 303, headers: { 'Cache-Control': 'no-store' } })
      : NextResponse.json({ url: body.url }, { headers: { 'Cache-Control': 'no-store' } });
    return copyAuthCookies(result, response);
  } catch {
    console.warn('Google account link initiation failed');
    return fail('link_failed', 400);
  }
}
