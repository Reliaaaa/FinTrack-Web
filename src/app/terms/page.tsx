import type { Metadata } from 'next';
import { termsOfService } from '@/content/legal';
import { LegalDocumentPage } from '@/components/LegalPages';

export const metadata: Metadata = {
  title: 'Ketentuan Layanan — FinTrack',
  description: 'Ketentuan penggunaan layanan FinTrack.',
};

export default function TermsPage() { return <LegalDocumentPage legalDocument={termsOfService} />; }
