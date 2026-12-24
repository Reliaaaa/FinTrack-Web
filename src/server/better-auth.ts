import { compare, hash } from 'bcryptjs';
import { betterAuth } from 'better-auth';
import { db, ensureSchema } from './db';
import { appOrigin } from './auth-providers';

export const authBasePath = '/api/v1/auth';
export const authFreshAgeSeconds = 24 * 60 * 60;
export const authOrigin = () => appOrigin(process.env.APP_URL);
export const googleConfigured = () => Boolean(authOrigin() && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

function createAuth(native = false) {
  const baseURL = authOrigin();
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!baseURL || !secret || secret.length < 32) throw new Error('APP_URL atau BETTER_AUTH_SECRET belum dikonfigurasi');
  const verifyEmail = process.env.FINTRACK_VERIFY_EMAIL === 'true';
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.FINTRACK_FROM_EMAIL;
  if (verifyEmail && (!apiKey || !from)) throw new Error('Pengirim email verifikasi belum dikonfigurasi');
  return betterAuth({
    appName: 'FinTrack',
    baseURL,
    basePath: authBasePath,
    secret,
    database: db(),
    advanced: { database: { generateId: 'uuid' }, cookiePrefix: 'fintrack' },
    trustedOrigins: [baseURL],
    onAPIError: { errorURL: new URL('/login?auth_error=google_failed', baseURL).toString() },
    rateLimit: { enabled: false }, // FinTrack's auth routes enforce shared PostgreSQL limits.
    emailVerification: verifyEmail ? {
      sendOnSignUp: true,
      sendOnSignIn: true,
      async sendVerificationEmail({ user, url }) {
        const delivery = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from, to: [user.email], subject: 'Verifikasi alamat email FinTrack',
            text: `Jika Anda mendaftar atau masuk ke FinTrack, verifikasi email Anda melalui ${url}. Abaikan email ini jika Anda tidak meminta verifikasi.`,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!delivery.ok) throw new Error('Pengiriman verifikasi gagal');
      },
    } : undefined,
    emailAndPassword: {
      requireEmailVerification: verifyEmail,
      enabled: true,
      autoSignIn: false,
      password: { hash: password => hash(password, 12), verify: ({ hash, password }) => compare(password, hash) },
    },
    socialProviders: googleConfigured() ? {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        redirectURI: new URL(`${authBasePath}/google/callback`, baseURL).toString(),
        mapProfileToUser(profile) {
          if (profile.email_verified !== true || !profile.email || profile.email.length > 255) throw new Error('Email Google tidak terverifikasi');
          return { name: String(profile.name || profile.email.split('@')[0]).trim().slice(0, 60) || 'Pengguna', emailVerified: true };
        },
      },
    } : {},
    user: {
      modelName: 'users',
      deleteUser: { enabled: true },
      fields: { emailVerified: 'email_verified', createdAt: 'created_at', updatedAt: 'updated_at' },
    },
    session: {
      modelName: 'auth_sessions',
      fields: { userId: 'user_id', expiresAt: 'expires_at', createdAt: 'created_at', updatedAt: 'updated_at', ipAddress: 'ip_address', userAgent: 'user_agent' },
      expiresIn: 30 * 24 * 60 * 60,
      freshAge: authFreshAgeSeconds,
      disableSessionRefresh: true,
    },
    account: {
      modelName: 'auth_accounts',
      fields: {
        userId: 'user_id', accountId: 'account_id', providerId: 'provider_id', accessToken: 'access_token',
        refreshToken: 'refresh_token', idToken: 'id_token', accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at', createdAt: 'created_at', updatedAt: 'updated_at',
      },
      accountLinking: { enabled: true, disableImplicitLinking: true, allowDifferentEmails: false, requireLocalEmailVerified: true },
      encryptOAuthTokens: true,
    },
    ...(native ? { databaseHooks: {
      account: {
        create: { before: async account => account.providerId === 'google' ? { data: { ...account, accessToken: undefined, refreshToken: undefined, idToken: undefined, accessTokenExpiresAt: undefined, refreshTokenExpiresAt: undefined } } : undefined },
        update: { before: async account => account.providerId === 'google' ? { data: { ...account, accessToken: undefined, refreshToken: undefined, idToken: undefined, accessTokenExpiresAt: undefined, refreshTokenExpiresAt: undefined } } : undefined },
      },
    } } : {}),
    verification: {
      modelName: 'auth_verifications',
      fields: { expiresAt: 'expires_at', createdAt: 'created_at', updatedAt: 'updated_at' },
    },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;
let nativeAuth: ReturnType<typeof createAuth> | undefined;
export async function getAuth() {
  await ensureSchema();
  return auth ??= createAuth();
}
export async function getNativeAuth() {
  await ensureSchema();
  return nativeAuth ??= createAuth(true);
}
