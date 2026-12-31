import { db } from '@/server/db';
import { getNativeAuth } from '@/server/better-auth';
import { setSessionCookie } from 'better-auth/cookies';
import { serializeCookie, serializeSignedCookie } from 'better-call';
export { digest, challengeFor, validLoopback, opaque, matchesNativeIntent } from '@/server/native-browser-core';
import { consumeFlowOnce } from '@/server/native-browser-core';
export async function consumeFlow(token: string) {
  return consumeFlowOnce((sql, params) => db().query<{
    user_id: string | null; intent: 'sign-in' | 'link'; redirect_uri: string; state: string; code_challenge: string;
  }>(sql, params), token);
}
export async function issueNativeSession(userId: string) {
  const auth = await getNativeAuth();
  const context = await auth.$context;
  const user = await context.internalAdapter.findUserById(userId);
  if (!user) throw new Error('user_missing');
  const session = await context.internalAdapter.createSession(userId, false);
  return { session, user };
}

export async function setNativeSessionCookie(response: import('next/server').NextResponse, value: Awaited<ReturnType<typeof issueNativeSession>>) {
  const auth = await getNativeAuth();
  const context = await auth.$context;
  const endpointContext = {
    context,
    responseHeaders: response.headers,
    getSignedCookie: async () => null,
    setSignedCookie: async (name: string, cookieValue: string, secret: string, options?: Parameters<typeof serializeSignedCookie>[3]) => {
      const cookie = await serializeSignedCookie(name, cookieValue, secret, options);
      response.headers.append('set-cookie', cookie);
      return cookie;
    },
    setCookie: (name: string, cookieValue: string, options?: Parameters<typeof serializeCookie>[2]) => {
      const cookie = serializeCookie(name, cookieValue, options);
      response.headers.append('set-cookie', cookie);
      return cookie;
    },
  } as unknown as Parameters<typeof setSessionCookie>[0];
  await setSessionCookie(endpointContext, value, false);
}
