import ConnectClient from './ConnectClient';
export const dynamic='force-dynamic';
export const metadata={referrer:'no-referrer',robots:{index:false,follow:false}};
export default async function NativeConnectPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
 const q=await searchParams;
 return <ConnectClient redirectUri={q.redirect_uri||''} state={q.state||''} challenge={q.code_challenge||''} requestedIntent={q.intent==='link'?'link':q.intent==='sign-in'?'sign-in':undefined} expectedUserId={q.expected_user_id||''}/>;
}
