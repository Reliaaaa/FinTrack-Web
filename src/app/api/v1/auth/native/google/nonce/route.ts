import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { currentUser, failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { authOrigin, googleConfigured } from '@/server/better-auth';
import { configured, db, ensureSchema } from '@/server/db';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';

export const runtime = 'nodejs';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export async function POST(request: NextRequest) {
  if (!configured()) return failure('database_unavailable', 503);
  if (!await sameOrigin()) return failure('invalid_origin', 403);
  if (!googleConfigured() || !process.env.GOOGLE_CLIENT_ID) return failure('google_unavailable', 503);
  const user = await currentUser();
  let input: unknown;
  try { input = await readBoundedJson(request, 1024); } catch (error) { return failure(error instanceof PayloadTooLarge ? 'request_too_large' : 'invalid_request', error instanceof PayloadTooLarge ? 413 : 400); }
  const intent = (input as { intent?: unknown } | null)?.intent;
  if (intent !== 'sign-in' && intent !== 'link') return failure('invalid_request');
  if (intent === 'link' && !user) return failure('unauthenticated', 401);
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const limit = await rateLimitWithRetryAfter(`native-google-nonce:${intent}:${ip}`, 60);
  if (!limit.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(limit.retryAfter), 'Cache-Control': 'no-store' } });
  await ensureSchema();
  const nonce = randomBytes(32).toString('base64url');
  const nonceHash = digest(nonce);
  const identifier = `native-google:${intent}:${user?.id || 'anonymous'}:${randomUUID()}`;
  const expiresAt = new Date(Date.now() + 5 * 60_000);
  await db().query('DELETE FROM auth_verifications WHERE identifier LIKE $1 OR expires_at < NOW()', ['native-google:%']);
  await db().query('INSERT INTO auth_verifications(id,identifier,value,expires_at,created_at,updated_at) VALUES($1,$2,$3,$4,NOW(),NOW())', [randomUUID(), identifier, nonceHash, expiresAt]);
  return NextResponse.json({ nonce, expiresAt: expiresAt.toISOString(), serverClientId: process.env.GOOGLE_CLIENT_ID }, { headers: { 'Cache-Control': 'no-store' } });
}
