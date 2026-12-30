import { headers } from 'next/headers';
import { googleApprovalForFlow } from '@/server/native-browser-approval';
import { redirect } from 'next/navigation';
import ApproveClient from './ApproveClient';
export const dynamic='force-dynamic';
export const metadata={referrer:'no-referrer',robots:{index:false,follow:false}};
export default async function NativeApprovePage({searchParams}:{searchParams:Promise<{flow?:string}>}) {
 const {flow}=await searchParams;
 if(!flow||!/^[A-Za-z0-9_-]{43}$/.test(flow)) redirect('/login?auth_error=native_flow_expired');
 const approval=await googleApprovalForFlow(flow,await headers());
 if(!approval) redirect('/login?auth_error=native_google_required');
 return <ApproveClient flow={flow} user={{id:approval.user.id,name:approval.user.name,email:approval.user.email}}/>;
}
