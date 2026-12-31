import { db } from '@/server/db';
import { getNativeAuth } from '@/server/better-auth';
import { digest } from '@/server/native-browser';

type NativeFlow = {
  user_id: string | null;
  intent: 'sign-in' | 'link';
  created_at: Date;
  expires_at: Date;
};

export function hasGoogleApprovalEvidence(
  flow: Pick<NativeFlow, 'user_id' | 'intent' | 'created_at'>,
  userId: string,
  sessionCreatedAt: Date,
  googleAccountCreatedAt?: Date,
) {
  if (flow.intent === 'link' && flow.user_id !== userId) return false;
  if (flow.intent === 'sign-in' && flow.user_id !== null) return false;
  if (flow.intent === 'sign-in' && sessionCreatedAt < flow.created_at) return false;
  if (!googleAccountCreatedAt) return false;
  if (flow.intent === 'link' && googleAccountCreatedAt < flow.created_at) return false;
  return true;
}

export async function googleApprovalForFlow(flowToken: string, requestHeaders: Headers) {
  const result = await db().query<NativeFlow>(
    'SELECT user_id,intent,created_at,expires_at FROM native_auth_flows WHERE token_hash=$1 AND expires_at>NOW()',
    [digest(flowToken)],
  );
  const flow = result.rows[0];
  if (!flow) return undefined;

  const session = await (await getNativeAuth()).api.getSession({ headers: requestHeaders });
  if (!session) return undefined;
  const user = session.user;
  const account = await db().query<{ created_at: Date }>(
    "SELECT created_at FROM auth_accounts WHERE user_id=$1 AND provider_id='google' LIMIT 1",
    [user.id],
  );
  if (!hasGoogleApprovalEvidence(flow, user.id, new Date(session.session.createdAt), account.rows[0]?.created_at)) return undefined;
  return { flow, user };
}
