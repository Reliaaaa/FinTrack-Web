import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PasswordResetForm from '@/components/PasswordResetForm';
import { passwordResetConfig } from '@/server/password-reset-email';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Atur ulang kata sandi | FinTrack',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  if (!passwordResetConfig()) notFound();
  return <PasswordResetForm />;
}
