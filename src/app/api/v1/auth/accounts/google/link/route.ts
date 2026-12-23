import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { copyAuthCookies, currentUser, failure, rateLimit, sameOrigin } from '@/server/auth';
import { authOrigin, getAuth, googleConfigured } from '@/server/better-auth';
import { configured, db } from '@/server/db';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';

export const runtime = 'nodejs';
const schema = z.object({ password: z.string().min(1).max(128), callbackURL: z.string().max(500).optional() });

export async function POST(request: NextRequest) {
  const wantsHtml = request.headers.get('accept')?.includes('text/html') ?? false;
  if (!configured()) return failure('database_unavailable', 503);
  if (!await sameOrigin()) return failure('invalid_origin', 403);
  const user = await currentUser();
  if (!user) return failure('unauthenticated', 401);
  if (!googleConfigured()) return failure('google_unavailable', 503);
  let input: unknown;
  try {
    if (request.headers.get('content-type')?.includes('application/x-www-form-urlencoded') || request.headers.get('content-type')?.includes('multipart/form-data')) {
      const form = await request.formData();
      input = { password: form.get('password'), callbackURL: form.get('callbackURL') };
    } else input = await readBoundedJson(request, 4096);
  } catch (error) { return error instanceof PayloadTooLarge ? failure('request_too_large', 413) : failure('invalid_request'); }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return failure('invalid_request');
  if (!await rateLimit(`account-link:${user.id}`, 5)) return failure('rate_limited', 429);
  const origin = authOrigin()!;
  let callbackURL = '/settings?auth=google_linked';
  if (parsed.data.callbackURL) {
    try {
      const candidate = new URL(parsed.data.callbackURL, origin);
      if (candidate.origin !== origin || !parsed.data.callbackURL.startsWith('/')) return failure('invalid_callback', 400);
      callbackURL = `${candidate.pathname}${candidate.search}${candidate.hash}`;
    } catch { return failure('invalid_callback', 400); }
  }
  const fail = (code: string, status = 400) => {
    if (!wantsHtml) return failure(code, status);
    const target = new URL(callbackURL, origin);
    target.searchParams.set('auth', 'google_link_error');
    target.searchParams.set('reason', code);
    return NextResponse.redirect(target, { status: 303, headers: { 'Cache-Control': 'no-store' } });
  };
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
    return copyAuthCookies(result, NextResponse.redirect(body.url, { headers: { 'Cache-Control': 'no-store' } }));
  } catch { return fail('link_failed', 400); }
}
