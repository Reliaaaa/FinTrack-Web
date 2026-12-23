import type { Metadata } from 'next';
import { privacyPolicy } from '@/content/legal';
import { LegalDocumentPage } from '@/components/LegalPages';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi — FinTrack',
  description: 'Cara FinTrack memproses data saat Anda menggunakan layanan.',
};

export default function PrivacyPage() { return <LegalDocumentPage legalDocument={privacyPolicy} />; }
