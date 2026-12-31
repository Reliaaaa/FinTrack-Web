import { createHash, randomBytes } from 'node:crypto';
export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
export const challengeFor = (s: string) => createHash('sha256').update(s).digest('base64url');
export const validLoopback = (raw: string) => {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' && u.hostname === '127.0.0.1'
      && Number(u.port) > 0 && !u.username && !u.password && u.pathname === '/callback' && !u.search && !u.hash;
  } catch { return false; }
};
export const opaque = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const matchesNativeIntent = (expected: 'sign-in' | 'link', actual: unknown, expectedUserId: string | undefined, actualUserId: string) =>
  actual === expected && (expected === 'sign-in' ? expectedUserId === undefined : Boolean(expectedUserId && expectedUserId === actualUserId));

export async function consumeFlowOnce<T>(
  query: (sql: string, params: unknown[]) => Promise<{ rows: T[] }>,
  token: string,
): Promise<T | undefined> {
  const result = await query(
    'DELETE FROM native_auth_flows WHERE token_hash=$1 AND expires_at>NOW() RETURNING user_id,intent,redirect_uri,state,code_challenge',
    [digest(token)],
  );
  return result.rows[0];
}
