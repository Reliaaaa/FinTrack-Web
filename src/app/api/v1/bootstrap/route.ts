import { NextResponse } from 'next/server';
import { configured } from '@/server/db';
import { readFinanceData, currentUser } from '@/server/auth';
import { googleConfigured } from '@/server/better-auth';
import { passwordResetConfig } from '@/server/password-reset-email';
export const runtime = 'nodejs';
const noStore = { 'Cache-Control': 'private, no-store' };
export async function GET() {
  if (!configured()) return NextResponse.json({ configured: false }, { headers: noStore });
  try {
    const authOptions = {
      google: googleConfigured(),
      passwordReset: Boolean(passwordResetConfig()),
    };
    const user = await currentUser();
    if (!user) return NextResponse.json({ configured: true, authOptions, error: 'Masuk untuk melanjutkan' }, { status: 401, headers: noStore });
    const result = await readFinanceData(user);
    return NextResponse.json({ configured: true, authOptions, user: { id: user.id, name: user.name, email: user.email }, data: result?.data, version: result?.version }, { headers: noStore });
  } catch { return NextResponse.json({ configured: true, error: 'Basis data tidak tersedia' }, { status: 503, headers: noStore }); }
}
