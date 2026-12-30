import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { configured, db, ensureSchema } from '@/server/db';
import { authFreshAgeSeconds, authOrigin, getNativeAuth, googleConfigured } from '@/server/better-auth';
import { currentUser, copyAuthCookies, failure, rateLimitWithRetryAfter, sameOrigin } from '@/server/auth';
import { readBoundedJson, PayloadTooLarge } from '@/server/body';
import { digest, matchesNativeIntent, opaque, validLoopback } from '@/server/native-browser';
export const runtime = 'nodejs';
const schema = z.object({ intent: z.enum(['sign-in','link']), redirectUri: z.string().max(200), state: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/), challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/), expectedUserId: z.string().uuid().optional(), password: z.string().max(128).optional(), linkConfirmed: z.boolean().optional() });
export async function POST(request: NextRequest) {
  if (!configured()) return failure('database_unavailable',503);
  if (!await sameOrigin()) return failure('invalid_origin',403);
  if (!googleConfigured()) return failure('google_unavailable',503);
  let body: unknown; try { body=await readBoundedJson(request,2048); } catch(e) { return failure(e instanceof PayloadTooLarge?'request_too_large':'invalid_request',e instanceof PayloadTooLarge?413:400); }
  const parsed=schema.safeParse(body); if(!parsed.success || !validLoopback(parsed.data.redirectUri)) return failure('invalid_request');
  const user=await currentUser();
  if(parsed.data.intent==='link' && !user) return failure('unauthenticated',401);
  if (parsed.data.intent === 'link' && !matchesNativeIntent('link', parsed.data.intent, parsed.data.expectedUserId, user!.id)) return failure('account_mismatch',409);
  if (parsed.data.intent === 'link' && parsed.data.linkConfirmed !== true) return failure('link_confirmation_required', 400);
  if (parsed.data.intent === 'sign-in' && !matchesNativeIntent('sign-in', parsed.data.intent, parsed.data.expectedUserId, user?.id || '')) return failure('invalid_request',400);
  const ip=request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown';
  const rl=await rateLimitWithRetryAfter(`native-browser-start:${ip}`,8);
  if(!rl.allowed) return NextResponse.json({error:'rate_limited'},{status:429,headers:{'Retry-After':String(rl.retryAfter),'Cache-Control':'no-store'}});
  const flow=opaque();
  const callback=new URL('/native/approve',authOrigin()!); callback.searchParams.set('flow',flow);
  await ensureSchema();
  await db().query('DELETE FROM native_auth_flows WHERE expires_at<NOW()');
  await db().query('DELETE FROM native_auth_codes WHERE expires_at<NOW()');
  await db().query('INSERT INTO native_auth_flows(token_hash,user_id,intent,redirect_uri,state,code_challenge,expires_at) VALUES($1,$2,$3,$4,$5,$6,NOW()+INTERVAL \'10 minutes\')',[digest(flow),parsed.data.intent==='link'?user!.id:null,parsed.data.intent,parsed.data.redirectUri,parsed.data.state,parsed.data.challenge]);
  try {
    const auth=await getNativeAuth();
    if(parsed.data.intent==='link') {
      const session=await auth.api.getSession({headers:request.headers});
      if(!session || session.user.id!==user!.id || Date.now()-new Date(session.session.createdAt).getTime()>authFreshAgeSeconds*1000) return failure('reauth_required',401);
      if(!parsed.data.password) return failure('reauth_required',401);
      const verified=await auth.api.verifyPassword({headers:request.headers,body:{password:parsed.data.password},asResponse:true});
      if(!verified.ok) return failure('invalid_password',403);
      const linked=await db().query('SELECT 1 FROM auth_accounts WHERE user_id=$1 AND provider_id=$2',[user!.id,'google']);
      if(linked.rowCount) return failure('already_linked',409);
      const result=await auth.api.linkSocialAccount({headers:request.headers,body:{provider:'google',callbackURL:`/native/approve?flow=${encodeURIComponent(flow)}`,errorCallbackURL:'/settings?auth=google_link_error&reason=link_failed',disableRedirect:true},asResponse:true});
      if(!result.ok) return failure(result.status===409?'account_conflict':'link_failed',result.status===409?409:400);
      const data=await result.json() as {url?:unknown};
      if(typeof data.url!=='string' || new URL(data.url).origin!=='https://accounts.google.com') return failure('link_failed',400);
      return copyAuthCookies(result,NextResponse.json({url:data.url},{headers:{'Cache-Control':'no-store'}}));
    }
    const result=await auth.api.signInSocial({headers:request.headers,body:{provider:'google',callbackURL:`/native/approve?flow=${encodeURIComponent(flow)}`,errorCallbackURL:'/login?auth_error=google_failed',disableRedirect:true},asResponse:true});
    if(!result.ok) return failure('google_sign_in_failed',400);
    const data=await result.json() as {url?:unknown};
    if(typeof data.url!=='string' || new URL(data.url).origin!=='https://accounts.google.com') return failure('google_sign_in_failed',400);
    return copyAuthCookies(result,NextResponse.json({url:data.url},{headers:{'Cache-Control':'no-store'}}));
  } catch { return failure('google_sign_in_failed',400); }
}
