import { createHash, randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { configured, db } from '@/server/db';
import { failure, sameOrigin, rateLimitWithRetryAfter } from '@/server/auth';
import { consumeFlow, digest, validLoopback } from '@/server/native-browser';
import { googleApprovalForFlow } from '@/server/native-browser-approval';
import { readBoundedJson, PayloadTooLarge } from '@/server/body';
export const runtime='nodejs';
export async function POST(request:NextRequest){
 if(!configured()) return failure('database_unavailable',503);
 if(!await sameOrigin()) return failure('invalid_origin',403);
 let body:unknown; try{body=await readBoundedJson(request,1024)}catch(e){return failure(e instanceof PayloadTooLarge?'request_too_large':'invalid_request',e instanceof PayloadTooLarge?413:400)}
 const input=body as {flow?:unknown;consent?:unknown;userId?:unknown};
 if(input?.consent!==true || typeof input.flow!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(input.flow)) return failure('consent_required');
 const approval=await googleApprovalForFlow(input.flow,request.headers);
 if(!approval) return failure('google_callback_required',401);
 const user=approval.user;
 if(input.userId!==user.id) return failure('consent_required');
 const ip=request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown';
 const rl=await rateLimitWithRetryAfter(`native-browser-approve:${user.id}:${ip}`,8);
 if(!rl.allowed) return NextResponse.json({error:'rate_limited'},{status:429,headers:{'Retry-After':String(rl.retryAfter),'Cache-Control':'no-store'}});
 const flow=await consumeFlow(input.flow);
 if(!flow || !validLoopback(flow.redirect_uri) || (flow.user_id!==null && flow.user_id!==user.id) || flow.intent!==approval.flow.intent) return failure('invalid_flow',401);
 const code=randomBytes(32).toString('base64url');
 await db().query('INSERT INTO native_auth_codes(code_hash,user_id,intent,redirect_uri,code_challenge,expires_at) VALUES($1,$2,$3,$4,$5,NOW()+INTERVAL \'120 seconds\')',[createHash('sha256').update(code).digest('base64url'),user.id,flow.intent,flow.redirect_uri,flow.code_challenge]);
 const callback=new URL(flow.redirect_uri); callback.searchParams.set('code',code); callback.searchParams.set('state',flow.state);
 return NextResponse.json({redirectUri:callback.toString()},{headers:{'Cache-Control':'no-store','Pragma':'no-cache'}});
}
