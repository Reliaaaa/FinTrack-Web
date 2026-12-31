import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { configured, db, ensureSchema } from '@/server/db';
import { failure, sameOrigin, rateLimitWithRetryAfter } from '@/server/auth';
import { challengeFor, issueNativeSession, setNativeSessionCookie, validLoopback } from '@/server/native-browser';
import { readBoundedJson, PayloadTooLarge } from '@/server/body';
export const runtime='nodejs';
const schema=z.object({code:z.string().regex(/^[A-Za-z0-9_-]{43}$/),verifier:z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),redirectUri:z.string().max(200)});
export async function POST(request:NextRequest){
 if(!configured()) return failure('database_unavailable',503);
 if(!await sameOrigin()) return failure('invalid_origin',403);
 await ensureSchema();
 let body:unknown; try{body=await readBoundedJson(request,2048)}catch(e){return failure(e instanceof PayloadTooLarge?'request_too_large':'invalid_request',e instanceof PayloadTooLarge?413:400)}
 const parsed=schema.safeParse(body); if(!parsed.success||!validLoopback(parsed.data.redirectUri)) return failure('invalid_grant',400);
 const ip=request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown';
 const rl=await rateLimitWithRetryAfter(`native-browser-exchange:${ip}`,20);
 if(!rl.allowed) return NextResponse.json({error:'rate_limited'},{status:429,headers:{'Retry-After':String(rl.retryAfter),'Cache-Control':'no-store'}});
 try{
   const grant=await db().query<{user_id:string;intent:'sign-in'|'link'}>(
    'DELETE FROM native_auth_codes WHERE code_hash=$1 AND redirect_uri=$2 AND code_challenge=$3 AND expires_at>NOW() RETURNING user_id,intent',
    [createHash('sha256').update(parsed.data.code).digest('base64url'),parsed.data.redirectUri,challengeFor(parsed.data.verifier)],
   );
   if(!grant.rows[0]) return failure('invalid_grant',400);
   const nativeSession=await issueNativeSession(grant.rows[0].user_id);
   const response=NextResponse.json({user:{id:nativeSession.user.id,name:nativeSession.user.name,email:nativeSession.user.email},intent:grant.rows[0].intent,expiresAt:nativeSession.session.expiresAt.toISOString()},{headers:{'Cache-Control':'no-store','Pragma':'no-cache'}});
   await setNativeSessionCookie(response,nativeSession);
   return response;
 }catch{return failure('exchange_failed',500)}
}
