import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { copyAuthCookies, currentUser, failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { authFreshAgeSeconds, getNativeAuth, googleConfigured } from '@/server/better-auth';
import { configured, db, ensureSchema } from '@/server/db';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';

export const runtime = 'nodejs';
const schema = (value: unknown): value is { idToken: string; nonce: string; password: string } => {
  if (!value || typeof value !== 'object') return false;
  const body = value as Record<string, unknown>;
  return typeof body.idToken === 'string' && body.idToken.length > 0 && body.idToken.length <= 16_384 && typeof body.nonce === 'string' && /^[A-Za-z0-9_-]{40,64}$/.test(body.nonce) && typeof body.password === 'string' && body.password.length > 0 && body.password.length <= 128;
};
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export async function POST(request: NextRequest) {
  if (!configured()) return failure('database_unavailable', 503);
  if (!await sameOrigin()) return failure('invalid_origin', 403);
  const user = await currentUser();
  if (!user) return failure('unauthenticated', 401);
  if (!googleConfigured()) return failure('google_unavailable', 503);
  const limit = await rateLimitWithRetryAfter(`account-link:${user.id}`, 5);
  if (!limit.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter), 'Cache-Control': 'no-store' } });
  let input: unknown;
  try { input = await readBoundedJson(request, 20_000); } catch (error) { return failure(error instanceof PayloadTooLarge ? 'request_too_large' : 'invalid_request', error instanceof PayloadTooLarge ? 413 : 400); }
  if (!schema(input)) return failure('invalid_request');
  await ensureSchema();
  const consumed = await db().query<{ identifier: string }>("DELETE FROM auth_verifications WHERE value=$1 AND identifier LIKE $2 AND expires_at>NOW() RETURNING identifier", [digest(input.nonce), `native-google:link:${user.id}:%`]);
  if (!consumed.rowCount) return failure('invalid_nonce', 401);
  try {
    const auth = await getNativeAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session || session.user.id !== user.id) return failure('unauthenticated', 401);
    if (Date.now() - new Date(session.session.createdAt).getTime() > authFreshAgeSeconds * 1000) return failure('reauth_required', 401);
    const verify = await auth.api.verifyPassword({ headers: request.headers, body: { password: input.password }, asResponse: true });
    if (!verify.ok) return failure(verify.status === 401 || verify.status === 400 ? 'invalid_password' : 'reauth_required', verify.status === 401 || verify.status === 400 ? 403 : 401);
    const exists = await db().query("SELECT 1 FROM auth_accounts WHERE user_id=$1 AND provider_id='google'", [user.id]);
    if (exists.rowCount) return failure('already_linked', 409);
    const result = await auth.api.linkSocialAccount({ headers: request.headers, body: { provider: 'google', idToken: { token: input.idToken, nonce: input.nonce } }, asResponse: true });
    if (!result.ok) return failure(result.status === 409 ? 'account_conflict' : result.status === 401 || result.status === 403 ? 'google_email_mismatch' : 'link_failed', result.status === 409 ? 409 : result.status === 401 || result.status === 403 ? 403 : 400);
    const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    return copyAuthCookies(result, response);
  } catch {
    return failure('link_failed', 400);
  }
}
