import type { Metadata } from 'next';
import { IBM_Plex_Sans, Plus_Jakarta_Sans } from 'next/font/google';
import ScrollEnhancements from '@/components/ScrollEnhancements';
import 'lenis/dist/lenis.css';
import 'overlayscrollbars/overlayscrollbars.css';
import './globals.css';
import './glass-surfaces.css';
import './floating-dock.css';
import './branding.css';
import './finance-overview.css';
import './print-report.css';
import './legal-pages.css';

const bodyFont = IBM_Plex_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-body-self-hosted' });
const headingFont = Plus_Jakarta_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-heading-self-hosted' });

export const metadata: Metadata = {
  title: 'FinTrack — Keuangan lebih jelas',
  description: 'Catat transaksi, pantau dompet, dan rencanakan anggaran dalam satu tempat.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id" className={`${bodyFont.variable} ${headingFont.variable}`}><body>{children}<ScrollEnhancements /></body></html>;
}
