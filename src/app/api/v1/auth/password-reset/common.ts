import { createHash, randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { db } from '@/server/db';
import { newPasswordSchema } from '@/server/auth-providers';

export const emailSchema = z.email().max(255);
export const passwordSchema = newPasswordSchema;
export const otpSchema = z.string().regex(/^\d{6}$/);
export const genericRequestMessage = 'Jika email terdaftar dengan kata sandi, kode verifikasi akan dikirim.';
export const genericVerifyMessage = 'Kode atau email tidak valid, kedaluwarsa, atau tidak dapat digunakan.';
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const otpIdentifier = (email: string) => `forget-password-otp-${email}`;
export const otpStateIdentifier = (email: string) => `forget-password-state:${email}`;
export const resetIdentifier = (userId: string) => `password-reset-proof:${userId}`;
export const credentialState = (id: string, accountId: string, password: string, updatedAt: Date | string) =>
  digest(`${id}:${accountId}:${password}:${new Date(updatedAt).toISOString()}`);

export function smtpReady() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT);
  return Boolean(host && process.env.SMTP_USER && process.env.SMTP_PASSWORD && Number.isInteger(port) && port > 0 && port <= 65535);
}

export async function reserveEmailCooldown(email: string) {
  const key = digest(`password-reset:email:${email}`);
  const reserved = await db().query(
    `INSERT INTO auth_attempts(key,attempts,window_start) VALUES($1,1,NOW())
     ON CONFLICT(key) DO UPDATE SET attempts=1,window_start=NOW()
     WHERE auth_attempts.window_start <= NOW() - INTERVAL '60 seconds'
     RETURNING 1`, [key],
  );
  if (reserved.rowCount) return { allowed: true, retryAfter: 0 };
  const current = await db().query<{ retry_after: number }>(
    `SELECT GREATEST(1,CEIL(EXTRACT(EPOCH FROM window_start+INTERVAL '60 seconds'-NOW())))::INTEGER AS retry_after
       FROM auth_attempts WHERE key=$1`, [key],
  );
  return { allowed: false, retryAfter: current.rows[0]?.retry_after ?? 60 };
}

export async function sendResetOtp(email: string, otp: string) {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;
  const port = Number(process.env.SMTP_PORT);
  if (!host || !user || !password || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP belum dikonfigurasi');
  }
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(host.toLowerCase());
  const transporter = nodemailer.createTransport({ host, port, secure, requireTLS: !secure && !loopback, auth: { user, pass: password }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000 });
  try { await transporter.sendMail({
    from: { name: 'FinTrack Support', address: user },
    to: email,
    subject: 'Kode reset kata sandi FinTrack',
    text: `Kode reset kata sandi FinTrack Anda adalah ${otp}. Kode berlaku selama 4 menit. Jika Anda tidak meminta reset kata sandi, abaikan email ini.`,
    html: `<p>Kode reset kata sandi FinTrack Anda:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${otp}</p><p>Kode berlaku selama 4 menit. Jika Anda tidak meminta reset kata sandi, abaikan email ini.</p>`,
  }); } finally { transporter.close(); }
}

export function createResetToken() {
  return randomBytes(32).toString('base64url');
}

export async function hashPassword(password: string) {
  return hash(password, 12);
}
