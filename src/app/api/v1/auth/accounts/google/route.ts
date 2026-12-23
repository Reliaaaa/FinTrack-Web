import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { copyAuthCookies, currentUser, failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { authFreshAgeSeconds, getAuth } from '@/server/better-auth';
import { configured, db } from '@/server/db';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';

export const runtime = 'nodejs';
const schema = z.object({ password: z.string().min(1).max(128) });

export async function DELETE(request: NextRequest) {
  if (!configured()) return failure('database_unavailable', 503);
  if (!await sameOrigin()) return failure('invalid_origin', 403);
  const user = await currentUser();
  if (!user) return failure('unauthenticated', 401);
  let input: unknown;
  try { input = await readBoundedJson(request, 4096); }
  catch (error) { return error instanceof PayloadTooLarge ? failure('request_too_large', 413) : failure('invalid_request'); }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return failure('invalid_request');
  const limit = await rateLimitWithRetryAfter(`account-unlink:${user.id}`, 5);
  if (!limit.allowed) {
    const response = failure('rate_limited', 429);
    response.headers.set('Retry-After', String(limit.retryAfter));
    return response;
  }
  try {
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || session.user.id !== user.id) return failure('unauthenticated', 401);
    const accounts = await db().query<{ id: string; provider_id: string }>('SELECT id,provider_id FROM auth_accounts WHERE user_id=$1 ORDER BY id', [user.id]);
    const google = accounts.rows.find(account => account.provider_id === 'google');
    if (!google) return failure('not_linked', 404);
    if (accounts.rows.length < 2) return failure('last_sign_in_method', 409);
    if (Date.now() - new Date(session.session.createdAt).getTime() >= authFreshAgeSeconds * 1000) return failure('reauth_required', 401);
    const verify = await auth.api.verifyPassword({ headers: request.headers, body: { password: parsed.data.password }, asResponse: true });
    if (!verify.ok) return failure(verify.status === 401 || verify.status === 400 ? 'invalid_password' : 'reauth_required', verify.status === 401 || verify.status === 400 ? 403 : 401);
    const response = await auth.api.unlinkAccount({ headers: request.headers, body: { accountId: google.id }, asResponse: true });
    if (!response.ok) return failure('unlink_failed', response.status === 400 ? 409 : 400);
    return copyAuthCookies(response, NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } }));
  } catch { return failure('unlink_failed', 400); }
}
