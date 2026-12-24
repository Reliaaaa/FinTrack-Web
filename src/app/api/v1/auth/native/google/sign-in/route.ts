import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { copyAuthCookies, failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { getNativeAuth, googleConfigured } from '@/server/better-auth';
import { configured, db, ensureSchema } from '@/server/db';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';

export const runtime = 'nodejs';
const schema = (value: unknown): value is { idToken: string; nonce: string } => {
  if (!value || typeof value !== 'object') return false;
  const body = value as Record<string, unknown>;
  return typeof body.idToken === 'string' && body.idToken.length > 0 && body.idToken.length <= 16_384 && typeof body.nonce === 'string' && /^[A-Za-z0-9_-]{40,64}$/.test(body.nonce);
};
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export async function POST(request: NextRequest) {
  if (!configured()) return failure('database_unavailable', 503);
  if (!await sameOrigin()) return failure('invalid_origin', 403);
  if (!googleConfigured()) return failure('google_unavailable', 503);
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const limit = await rateLimitWithRetryAfter(`native-google-signin:${ip}`, 20);
  if (!limit.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter), 'Cache-Control': 'no-store' } });
  let input: unknown;
  try { input = await readBoundedJson(request, 20_000); } catch (error) { return failure(error instanceof PayloadTooLarge ? 'request_too_large' : 'invalid_request', error instanceof PayloadTooLarge ? 413 : 400); }
  if (!schema(input)) return failure('invalid_request');
  await ensureSchema();
  const consumed = await db().query<{ identifier: string }>("DELETE FROM auth_verifications WHERE value=$1 AND identifier LIKE 'native-google:sign-in:anonymous:%' AND expires_at>NOW() RETURNING identifier", [digest(input.nonce)]);
  if (!consumed.rowCount) return failure('invalid_nonce', 401);
  try {
    const auth = await getNativeAuth();
    const result = await auth.api.signInSocial({ body: { provider: 'google', idToken: { token: input.idToken, nonce: input.nonce } }, headers: request.headers, asResponse: true });
    if (!result.ok) {
      let code = '';
      try { code = (await result.clone().json() as { code?: string }).code || ''; } catch { /* Do not forward provider response details. */ }
      if (code === 'OAUTH_LINK_ERROR') return failure('account_requires_password_login', 409);
      return failure(result.status === 401 || result.status === 403 || result.status === 400 ? 'google_token_rejected' : result.status === 409 ? 'account_conflict' : 'sign_in_failed', result.status === 401 || result.status === 403 || result.status === 400 ? 401 : result.status === 409 ? 409 : 400);
    }
    const body = await result.json() as { user?: { id?: string; name?: string; email?: string } };
    if (!body.user?.id || !body.user.email || !body.user.name) return failure('sign_in_failed', 400);
    const response = NextResponse.json({ user: { id: body.user.id, name: body.user.name, email: body.user.email } }, { headers: { 'Cache-Control': 'no-store' } });
    return copyAuthCookies(result, response);
  } catch {
    return failure('google_token_rejected', 401);
  }
}
