import { createRoot } from 'react-dom/client';
import FinanceApp from '@/components/FinanceApp';
import ScrollEnhancements from '@/components/ScrollEnhancements';
import 'lenis/dist/lenis.css';
import 'overlayscrollbars/overlayscrollbars.css';
import '../../../src/app/globals.css';
import '../../../src/app/glass-surfaces.css';
import '../../../src/app/floating-dock.css';
import '../../../src/app/branding.css';
import '../../../src/app/finance-overview.css';
import '../../../src/app/print-report.css';
import { nativeFinance } from './storage';
import './style.css';

createRoot(document.getElementById('root')!).render(
  <><FinanceApp native={nativeFinance} /><ScrollEnhancements /></>,
);
