import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { inlineProfilePhoto, profilePhotoMaxBytes } from '@/lib/profile-photo';
import { copyAuthCookies, deleteSession, failure, rateLimit, sameOrigin } from '@/server/auth';
import { newPasswordSchema } from '@/server/auth-providers';
import { getAuth } from '@/server/better-auth';
import { PayloadTooLarge, readBoundedJson } from '@/server/body';
import { configured, db } from '@/server/db';

export const runtime = 'nodejs';

const currentPassword = z.string().min(1).max(128).refine(value => Buffer.byteLength(value, 'utf8') <= 72);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('photo'), accountId: z.uuid(), image: z.string().nullable() }),
  z.object({ action: z.literal('password'), accountId: z.uuid(), currentPassword, newPassword: newPasswordSchema }),
  z.object({ action: z.literal('delete'), accountId: z.uuid(), confirmation: z.literal('HAPUS'), password: currentPassword.optional() }),
]);

const reply = (data: object) => NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
const noSession = () => failure('Silakan masuk kembali untuk mengelola akun.', 401);

async function hasPassword(id: string) {
  const { rows } = await db().query<{ present: boolean }>(
    "SELECT EXISTS (SELECT 1 FROM auth_accounts WHERE user_id=$1 AND provider_id='credential' AND password IS NOT NULL) AS present", [id],
  );
  return rows[0].present;
}

function validPhoto(value: string) {
  if (!inlineProfilePhoto(value)) return false;
  const split = value.indexOf(',');
  const data = value.slice(split + 1);
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > profilePhotoMaxBytes || bytes.toString('base64') !== data) return false;
  if (value.startsWith('data:image/png;')) return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (value.startsWith('data:image/jpeg;')) return bytes.subarray(0, 3).toString('hex') === 'ffd8ff';
  return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}

export async function GET(request: NextRequest) {
  if (!configured()) return failure('Database belum dikonfigurasi', 503);
  try {
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return noSession();
    return reply({ accountId: session.user.id, hasPassword: await hasPassword(session.user.id) });
  } catch {
    return failure('Pengaturan akun belum dapat dimuat.', 503);
  }
}

export async function POST(request: NextRequest) {
  if (!configured()) return failure('Database belum dikonfigurasi', 503);
  if (!await sameOrigin()) return failure('Origin tidak valid', 403);

  try {
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return noSession();
    const parsed = schema.safeParse(await readBoundedJson(request, Math.ceil(profilePhotoMaxBytes / 3) * 4 + 512));
    if (!parsed.success) return failure('Periksa isian sebelum melanjutkan.');
    const input = parsed.data;
    const id = session.user.id;
    if (input.accountId !== id) return noSession();
    if (!await rateLimit(`account:${input.action}:${id}`, input.action === 'photo' ? 12 : 6)) {
      return failure('Terlalu banyak percobaan. Coba lagi dalam 15 menit.', 429);
    }
    if (input.action === 'photo') {
      if (input.image && !validPhoto(input.image)) return failure('Gunakan gambar JPG, PNG, atau WebP hingga 256 KB.');
      if (input.image === '') return failure('Pilih foto profil yang valid.');
      const { rowCount } = await db().query('UPDATE users SET image=$2, updated_at=NOW() WHERE id=$1', [id, input.image]);
      return rowCount ? reply({ image: input.image }) : noSession();
    }

    const credential = await hasPassword(id);
    if (input.action === 'password') {
      if (!credential) return failure('Akun ini menggunakan Google untuk masuk.');
      const result = await auth.api.changePassword({
        headers: request.headers,
        body: { currentPassword: input.currentPassword, newPassword: input.newPassword, revokeOtherSessions: true },
        asResponse: true,
      });
      if (result.ok) {
        await db().query('DELETE FROM sessions WHERE user_id=$1', [id]);
        return copyAuthCookies(result, reply({ ok: true }));
      }
      if (result.status === 401) return noSession();
      return result.status === 400 ? failure('Kata sandi saat ini salah.') : failure('Kata sandi belum dapat diubah.', 503);
    }

    if (credential && !input.password) return failure('Masukkan kata sandi saat ini.');
    const result = await auth.api.deleteUser({
      headers: request.headers,
      body: { password: credential ? input.password : undefined },
      asResponse: true,
    });
    if (!result.ok) {
      if (result.status >= 500) return failure('Akun belum dapat dihapus. Coba lagi.', 503);
      const { code } = await result.json();
      return code === 'INVALID_PASSWORD'
        ? failure('Kata sandi saat ini salah.')
        : failure('Silakan masuk kembali sebelum menghapus akun.', 401);
    }
    const response = reply({ ok: true });
    await deleteSession(response);
    return copyAuthCookies(result, response);
  } catch (error) {
    if (error instanceof PayloadTooLarge) return failure('Permintaan terlalu besar.', 413);
    if (error instanceof SyntaxError) return failure('Format permintaan tidak valid.');
    return failure('Perubahan belum dapat diselesaikan. Coba lagi.', 503);
  }
}
