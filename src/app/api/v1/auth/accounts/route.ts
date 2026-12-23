import { NextResponse } from 'next/server';
import { currentUser } from '@/server/auth';
import { configured, db } from '@/server/db';

export const runtime = 'nodejs';

export async function GET() {
  if (!configured()) return NextResponse.json({ error: 'Database belum dikonfigurasi' }, { status: 503 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sesi tidak valid' }, { status: 401 });
  const result = await db().query<{ google_linked: boolean; password_enabled: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM auth_accounts WHERE user_id=$1 AND provider_id='google') AS google_linked,
      EXISTS(SELECT 1 FROM auth_accounts WHERE user_id=$1 AND provider_id='credential') AS password_enabled`, [user.id]);
  const row = result.rows[0];
  return NextResponse.json({ googleLinked: row.google_linked, googleEmail: row.google_linked ? user.email : null, passwordEnabled: row.password_enabled }, { headers: { 'Cache-Control': 'private, no-store' } });
}
