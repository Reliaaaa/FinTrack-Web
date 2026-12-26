'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type TouchEvent } from 'react';
import { BrandMark } from './BrandMark';
import { Activity, ArrowDownLeft, ArrowDownRight, ArrowLeftRight, ArrowRight, ArrowUpRight, Banknote, BarChart3, Bell, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, CreditCard, Download, FileText, Filter, LayoutDashboard, Moon, Plus, Power, PiggyBank, Repeat2, Search, Settings, ShieldCheck, Smartphone, Sun, Target, Trash2, TrendingUp, Wallet as WalletIcon, X, type LucideIcon } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Budget, BUDGET_MONTH_MIN, BUDGET_MONTH_MAX, MONTHLY_BUDGET_REPEAT_MARKER, budgetsOverlap, categoryColors, digitalWalletBalances, Entry, EntryType, expenseCategories, FinanceData, entryNote, goldDestinationWalletId, goldHoldingGrams, newestTransactions, incomeCategories, investmentMovement, InvestmentMovement, monthKey, budgetsForMonth, addDays, budgetRange, budgetSpent, countDays, monthRange, newFinanceData, Recurring, seedData, Wallet, walletBalance, walletMarketValue, isBudgetMonth } from '@/lib/finance';
import { fetchGoldQuote, GoldQuoteError, type GoldQuote } from '@/lib/gold';
import { byCategory, cashflow, byCategoryForDateRange, cashflowForDateRange, dateRangeDayCount, dateRangeMonthCount, entriesForDateRange, metrics, previousDateRange, type ReportDateRange, budgetTotals, budgetStatus, reportGranularity } from '@/lib/metrics';
import { compact, dateLabel, goldGrams, monthLabel, rupiah, rupiahAxisTick } from '@/lib/format';
import { download, downloadCsv, downloadIcs, downloadXlsx, transactionTotals } from '@/lib/export';
import { MotionButton, RollingLabel } from './MotionButton';
import { NumberMotion } from './NumberMotion';
import { DailyExpenseChart } from './DailyExpenseChart';
import { MoneyInput } from './MoneyInput';
import { PasswordField } from './PasswordField';
import { PrintReport } from './PrintReport';
import { FloatingDock, type DockItem } from './FloatingDock';
import { EditorModal } from './EditorModal';
import { WalletColorPicker } from './WalletColorPicker';
import { LogoutDialog } from './LogoutDialog';
import { GoalBar, InvestmentHistory, InvestmentTransferDialog, SavingsCards } from './Investments';
import { BackupPanel } from './BackupPanel';
import { AccountSettings } from './AccountSettings';
import { GoogleAccountSettings } from './GoogleAccountSettings';
import { LegalLinks, PublicLegalNotice } from './LegalLinks';
import { CategorySettings, SettingSwitch } from './SettingsControls';
import { AuthWelcome } from './AuthWelcome';
import authStyles from './AuthWelcome.module.css';

type Tab = 'dashboard' | 'transactions' | 'wallets' | 'investments' | 'budgets' | 'recurring' | 'reports' | 'settings';
type Editor = { kind: 'transaction'; item?: Entry } | { kind: 'wallet'; item?: Wallet; investment?: boolean } | ({ kind: 'investment-transfer'; item?: Entry } & InvestmentMovement) | { kind: 'budget'; item?: Budget } | { kind: 'recurring'; item?: Recurring } | null;
type AuthOptions = { google: boolean };
type AccountSnapshot = { user: { id: string; image?: string | null }; version: string; data: FinanceData };
const nav: DockItem<Tab>[] = [
  { id: 'dashboard', label: 'Dasbor', icon: LayoutDashboard, compact: true },
  { id: 'transactions', label: 'Transaksi', icon: ArrowLeftRight, compact: true },
  { id: 'budgets', label: 'Anggaran', icon: BarChart3, compact: true },
  { id: 'investments', label: 'Investasi', icon: PiggyBank, compact: true },
  { id: 'wallets', label: 'Dompet & Akun', shortLabel: 'Dompet', icon: WalletIcon, compact: true },
  { id: 'recurring', label: 'Tagihan Berulang', shortLabel: 'Tagihan', icon: Repeat2 },
  { id: 'reports', label: 'Laporan & Analitik', shortLabel: 'Laporan', icon: TrendingUp },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
];
const today = () => { const date = new Date(); return dateKey(date); };
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const reportPresets = [1, 3, 6, 12] as const;
function calendarReportRange(period: Date, months = 1): ReportDateRange {
  const firstMonth = new Date(period.getFullYear(), period.getMonth() - months + 1, 1);
  return { startDate: monthRange(monthKey(firstMonth)).start, endDate: monthRange(monthKey(period)).end };
}
function sameReportRange(a: ReportDateRange, b: ReportDateRange) {
  return a.startDate === b.startDate && a.endDate === b.endDate;
}
const id = () => crypto.randomUUID();
const money = (value: string) => Number(value.replace(/[^\d]/g, '')) || 0;
const demoKey = 'fintrack-demo-v1';
const localModeKey = 'fintrack-local-mode';
const numberMotionKey = 'fintrack-minimal-number-motion';
const themeKey = 'fintrack-theme';
const sessionChangeKey = 'fintrack-session-change';
const draftKey = (accountId: string) => `fintrack-pending-change:${accountId}`;

function signalSessionChange() {
  try { localStorage.setItem(sessionChangeKey, crypto.randomUUID()); } catch { /* verify when the tab gains focus */ }
}

function readDemoData(startEmpty = false): FinanceData {
  try {
    const raw = localStorage.getItem(demoKey);
    if (raw) return JSON.parse(raw);
  } catch { /* fall back to sample data */ }
  return startEmpty ? newFinanceData('Pengguna') : seedData();
}

export default function FinanceApp({ startOnLogin = false, publicHome = false }: { startOnLogin?: boolean; publicHome?: boolean }) {
  const [data, setData] = useState<FinanceData>(() => seedData());
  const [ready, setReady] = useState(false);
  const [serverMode, setServerMode] = useState(false);
  const [authRequired, setAuthRequired] = useState(startOnLogin);
  const [accountEnabled, setAccountEnabled] = useState(false);
  const [localMode, setLocalMode] = useState(false);
  const [authOptions, setAuthOptions] = useState<AuthOptions>({ google: false });
  const [serviceIssue, setServiceIssue] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [checkingSession, setCheckingSession] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const versionRef = useRef('1');
  const accountRef = useRef('');
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const savingRef = useRef(false);
  const [tab, setTabState] = useState<Tab>('dashboard');
  const [investmentHistoryOpen, setInvestmentHistoryOpen] = useState(false);
  const sectionView = useRef<HTMLDivElement>(null);
  const [minimalNumberMotion, setMinimalNumberMotion] = useState(false);

  useLayoutEffect(() => {
    const view = sectionView.current;
    if (!view || checkingSession || !window.matchMedia('screen and (prefers-reduced-motion: no-preference)').matches) return;
    const cards = [...view.querySelectorAll<HTMLElement>('.card, .report-controls, .schedule-row')]
      .map(element => ({ element, top: element.getBoundingClientRect().top }))
      .sort((a, b) => a.top - b.top);
    const step = Math.min(24, 96 / Math.max(1, cards.length - 1));
    cards.forEach(({ element }, index) => {
      element.style.setProperty('--card-enter-delay', `${index * step}ms`);
      element.dataset.cardEnter = '';
    });
  }, [tab, ready, authRequired, checkingSession]);
  const [scrolled, setScrolled] = useState(false);
  const tabTrail = useRef<Tab[]>([]);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const transactionSearch = useRef<HTMLInputElement>(null);
  const focusSearch = useRef(false);

  useEffect(() => {
    const onScroll = () => setScrolled(previous => previous ? window.scrollY > 20 : window.scrollY > 44);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (tab === 'transactions' && focusSearch.current) {
      focusSearch.current = false;
      transactionSearch.current?.focus();
    }
  }, [tab]);
  const [period, setPeriod] = useState(() => new Date());
  const [reportRange, setReportRange] = useState<ReportDateRange>(() => calendarReportRange(new Date()));
  const [dark, setDark] = useState(false);
  const [editor, setEditor] = useState<Editor>(null);
  const editorOpener = useRef<HTMLElement | null>(null);
  const [toast, setToast] = useState<{ message: string; id: number; transactionSaved: boolean } | null>(null);
  const [goldQuote, setGoldQuote] = useState<GoldQuote | null>(null);
  const [goldQuoteError, setGoldQuoteError] = useState('');

  useEffect(() => {
    if (tab !== 'investments' && !data.wallets.some(wallet => wallet.type === 'investment' && wallet.investmentAsset === 'gold')) return;
    let active = true;
    let timer: number | undefined;
    const refresh = () => fetchGoldQuote().then(quote => {
      if (active) { setGoldQuote(quote); setGoldQuoteError(''); }
    }).catch(error => {
      if (!active) return;
      setGoldQuoteError(error instanceof Error ? error.message : 'Harga emas belum berhasil dimuat.');
      if (error instanceof GoldQuoteError && [401, 429].includes(error.status) && timer) window.clearInterval(timer);
    });
    void refresh();
    timer = window.setInterval(() => { void refresh(); }, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [tab, data.wallets]);

  const showToast = (message: string, transactionSaved = false) => {
    setToast(previous => ({ message, id: (previous?.id ?? 0) + 1, transactionSaved }));
  };

  const restoreAccount = useCallback((snapshot: AccountSnapshot) => {
    try { sessionStorage.removeItem(localModeKey); } catch { /* use the account session */ }
    if (startOnLogin) {
      signalSessionChange();
      location.replace('/');
      return;
    }
    accountRef.current = snapshot.user.id;
    setProfilePhoto(snapshot.user.image ?? null);
    versionRef.current = snapshot.version;
    let draft: FinanceData | undefined;
    try {
      const raw = sessionStorage.getItem(draftKey(snapshot.user.id));
      if (raw) {
        const pending = JSON.parse(raw) as FinanceData;
        if (pending && Array.isArray(pending.wallets) && Array.isArray(pending.entries)
          && Array.isArray(pending.budgets) && Array.isArray(pending.recurring)) draft = pending;
      }
    } catch { /* use the server snapshot */ }
    setData(draft ?? snapshot.data);
    setConflict(Boolean(draft));
    setServerMode(true);
    setLocalMode(false);
    setAuthRequired(false);
    setAuthNotice('');
    setCheckingSession(false);
    signalSessionChange();
  }, [startOnLogin]);

  const hideAccount = useCallback((notice = '') => {
    accountRef.current = '';
    setProfilePhoto(null);
    setData(seedData());
    setConflict(false);
    setEditor(null);
    setServerMode(false);
    setConfirmLogout(false);
    setAuthNotice(notice);
    setAuthRequired(true);
    setCheckingSession(false);
    setToast(null);
  }, []);

  useEffect(() => {
    let disposed = false;
    let checking = false;
    let sessionChanged = false;
    const verifySession = async () => {
      const accountId = accountRef.current;
      if (!accountId || checking) return;
      const mustVerify = sessionChanged;
      sessionChanged = false;
      checking = true;
      try {
        const response = await fetch('/api/v1/auth/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
        if (!response.ok && response.status !== 401) throw new Error('Gagal memeriksa sesi');
        const changed = response.status === 401 || (await response.json()).user?.id !== accountId;
        if (changed && !disposed && accountRef.current === accountId) hideAccount('Sesi akun berubah. Silakan masuk untuk melanjutkan.');
      } catch {
        if (mustVerify && !disposed && accountRef.current === accountId) hideAccount('Sesi belum dapat diperiksa. Silakan masuk lagi.');
      } finally {
        checking = false;
        if (sessionChanged && !disposed) void verifySession();
        else if (mustVerify && !disposed) setCheckingSession(false);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== sessionChangeKey || !accountRef.current) return;
      sessionChanged = true;
      setCheckingSession(true);
      void verifySession();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void verifySession();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', verifySession);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', verifySession);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hideAccount]);

  useEffect(() => {
    const readRoute = () => {
      const path = location.pathname.slice(1) as Tab;
      setTabState(nav.some(item => item.id === path) ? path : 'dashboard');
      setInvestmentHistoryOpen(path === 'investments' && new URLSearchParams(location.search).get('view') === 'history');
    };
    readRoute();
    const onPop = () => { tabTrail.current = []; readRoute(); };
    window.addEventListener('popstate', onPop);
    try {
      setDark(localStorage.getItem(themeKey) === 'dark');
      setMinimalNumberMotion(localStorage.getItem(numberMotionKey) === '1');
    } catch { /* use the default appearance */ }
    (async () => {
      try {
        if (!startOnLogin) {
          let local = new URLSearchParams(location.search).get('mode') === 'lokal';
          try {
            local ||= sessionStorage.getItem(localModeKey) === '1';
            if (local) sessionStorage.setItem(localModeKey, '1');
          } catch { /* the URL still works when storage is restricted */ }
          if (local) {
            setLocalMode(true);
            setData(readDemoData(true));
            return;
          }
        }
        const response = await fetch('/api/v1/bootstrap', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
        const body = await response.json();
        if (response.status >= 500) {
          setServiceIssue(body.error || 'Server sedang tidak tersedia. Mode demo lokal aktif.');
          setData(readDemoData());
        } else if (body.configured) {
          setAccountEnabled(true);
          if (body.authOptions) setAuthOptions(body.authOptions);
          if (response.status === 401) setAuthRequired(true);
          else if (response.ok && body.user?.id && body.data && body.version) restoreAccount(body);
          else throw new Error('Respons akun tidak lengkap');
        } else {
          setData(readDemoData());
        }
      } catch {
        setServiceIssue('Koneksi server gagal. Mode demo lokal aktif; perubahan di sini tidak tersinkron ke akun.');
        setData(readDemoData());
      } finally { setReady(true); }
    })();
    return () => window.removeEventListener('popstate', onPop);
  }, [restoreAccount, startOnLogin]);

  useEffect(() => { if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => undefined); }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    root.dataset.theme = dark ? 'dark' : 'light';
    // Hitung ulang gaya sebelum transisi aktif lagi.
    void window.getComputedStyle(root).backgroundColor;
    const frame = requestAnimationFrame(() => root.classList.remove('theme-switching'));
    return () => { cancelAnimationFrame(frame); root.classList.remove('theme-switching'); };
  }, [dark]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), 3500); return () => clearTimeout(timer); }, [toast]);
  const updateTheme = (next: boolean) => {
    try {
      localStorage.setItem(themeKey, next ? 'dark' : 'light');
      setDark(next);
      return true;
    } catch { showToast('Tema belum dapat disimpan. Pengaturan sebelumnya tetap berlaku.'); return false; }
  };
  const updateNumberMotion = (minimal: boolean) => {
    try {
      localStorage.setItem(numberMotionKey, minimal ? '1' : '0');
      setMinimalNumberMotion(minimal);
    } catch { showToast('Preferensi animasi belum dapat disimpan. Pengaturan sebelumnya tetap berlaku.'); }
  };
  const setInvestmentView = (open: boolean) => {
    const url = new URL(location.href);
    if (open) url.searchParams.set('view', 'history');
    else url.searchParams.delete('view');
    history.pushState(null, '', url);
    setInvestmentHistoryOpen(open);
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => sectionView.current?.querySelector('h1')?.focus({ preventScroll: true }));
  };
  const setTab = (next: Tab, replacing = false) => {
    if (next === 'investments' && tab === next && investmentHistoryOpen) {
      setInvestmentView(false);
      return;
    }
    if (next !== tab) {
      setInvestmentHistoryOpen(false);
      if (!replacing) tabTrail.current.push(tab);
      setTabState(next);
      const path = next === 'dashboard' ? '/' : `/${next}`;
      if (replacing) history.replaceState(null, '', path);
      else history.pushState(null, '', path);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const openSearch = () => {
    if (tab === 'transactions') transactionSearch.current?.focus();
    else {
      focusSearch.current = true;
      setTab('transactions');
    }
  };
  const changePeriod = (next: Date) => {
    setReportRange(range => {
      const preset = reportPresets.find(count => sameReportRange(range, calendarReportRange(period, count)));
      return preset === undefined ? range : calendarReportRange(next, preset);
    });
    setPeriod(next);
  };
  const startSwipe = (event: TouchEvent<HTMLElement>) => {
    const target = event.target;
    swipeStart.current = null;
    if (event.touches.length !== 1 || !window.matchMedia('(max-width: 800px)').matches
      || !(target instanceof Element) || target.closest('a, button, input, textarea, select, summary, [contenteditable], .table-scroll, .recharts-wrapper, .daily-expense-bars')) return;
    const { clientX: x, clientY: y } = event.touches[0];
    swipeStart.current = { x, y };
  };
  const endSwipe = (event: TouchEvent<HTMLElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || !event.changedTouches.length || editor || confirmLogout) return;
    const { clientX, clientY } = event.changedTouches[0];
    const dx = clientX - start.x;
    if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(clientY - start.y) * 1.5) return;
    const index = nav.findIndex(item => item.id === tab);
    const next = dx > 0 ? tabTrail.current.pop() ?? nav[index - 1]?.id : nav[index + 1]?.id;
    if (next) setTab(next, dx > 0);
  };
  const openEditor = (next: Editor) => {
    editorOpener.current = document.activeElement as HTMLElement;
    if ((next?.kind === 'transaction' || next?.kind === 'recurring') && !next.item && !data.wallets.some(wallet => !wallet.archived && wallet.type !== 'investment')) {
      showToast('Tambahkan dompet aktif terlebih dahulu.');
      setEditor({ kind: 'wallet' });
      return;
    }
    if (next?.kind === 'transaction' && next.item) {
      const movement = investmentMovement(data.wallets, next.item);
      if (movement) {
        setEditor({ kind: 'investment-transfer', item: next.item, ...movement });
        return;
      }
    }
    setEditor(next);
  };
  const closeEditor = () => { setEditor(null); requestAnimationFrame(() => editorOpener.current?.focus()); };
  const commit = async (next: FinanceData, message: string, transactionSaved = false, pendingConflictIsSuccess = true) => {
    if (serverMode && conflict) { showToast('Selesaikan konflik data sebelum menyimpan lagi.'); return false; }
    if (savingRef.current) { showToast('Tunggu hingga perubahan sebelumnya selesai disimpan.'); return false; }
    const previous = data;
    setData(next);
    if (serverMode) {
      savingRef.current = true; setSaving(true);
      const accountId = accountRef.current;
      try {
        const response = await fetch('/api/v1/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId, version: versionRef.current, data: next }) });
        if (response.status === 401 || response.status === 412) {
          try { sessionStorage.setItem(draftKey(accountId), JSON.stringify(next)); } catch { /* still clear the screen */ }
          if (accountId === accountRef.current) hideAccount('Sesi akun berubah. Silakan masuk untuk melanjutkan.');
          return false;
        }
        if (response.status === 409) {
          sessionStorage.setItem(draftKey(accountId), JSON.stringify(next));
          if (accountId !== accountRef.current) return false;
          setConflict(true);
          showToast('Perubahan di perangkat lain terdeteksi. Draf lokal tetap tersimpan.');
          return pendingConflictIsSuccess;
        }
        if (accountId !== accountRef.current) return false;
        if (!response.ok) throw new Error((await response.json()).error || 'Gagal menyimpan');
        const { version } = await response.json();
        if (accountId !== accountRef.current) return false;
        versionRef.current = version;
      } catch (error) {
        if (accountId === accountRef.current) {
          setData(previous);
          showToast(error instanceof Error ? error.message : 'Gagal menyimpan');
        }
        return false;
      }
      finally { savingRef.current = false; setSaving(false); }
    } else {
      try { localStorage.setItem(demoKey, JSON.stringify(next)); }
      catch { setData(previous); showToast('Penyimpanan browser penuh. Ekspor data dan hapus struk lama.'); return false; }
    }
    showToast(message, transactionSaved);
    return true;
  };
  const restoreBackup = async (next: FinanceData, theme: 'light' | 'dark') => {
    const restored = await commit(next, 'Backup berhasil dipulihkan', false, false);
    if (restored) updateTheme(theme === 'dark');
    return restored;
  };
  const saveConflictDraft = () => download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'fintrack-draf-konflik.json');
  const loadLatest = async () => {
    const accountId = accountRef.current;
    saveConflictDraft();
    try {
      const response = await fetch('/api/v1/bootstrap', { cache: 'no-store' });
      if (response.status === 401 && accountRef.current === accountId) {
        hideAccount('Sesi akun berubah. Silakan masuk untuk melanjutkan.');
        return;
      }
      if (!response.ok) throw new Error('Gagal mengambil data terbaru');
      const body = await response.json();
      if (accountRef.current !== accountId) return;
      if (body.user?.id !== accountId) {
        hideAccount('Sesi akun berubah. Silakan masuk untuk melanjutkan.');
        return;
      }
      if (!body.data || !body.version) throw new Error('Respons server tidak lengkap');
      setData(body.data); versionRef.current = body.version; setConflict(false);
      sessionStorage.removeItem(draftKey(accountId));
      showToast('Data server terbaru dimuat. Draf lokal sudah diunduh.');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Gagal memuat data'); }
  };
  const current = useMemo(() => metrics(data, period, goldQuote?.pricePerGramIdr), [data, period, goldQuote]);
  const categories = useMemo(() => byCategory(data, period), [data, period]);
  const trend = useMemo(() => cashflow(data, period), [data, period]);
  const reportEntries = useMemo(() => entriesForDateRange(data, reportRange.startDate, reportRange.endDate), [data, reportRange]);

  const enterLocalMode = () => {
    try { sessionStorage.setItem(localModeKey, '1'); } catch { /* the URL carries the choice */ }
    if (startOnLogin) {
      location.assign('/?mode=lokal');
      return;
    }
    accountRef.current = '';
    setProfilePhoto(null);
    setData(readDemoData(true));
    setServerMode(false);
    setLocalMode(true);
    setAuthRequired(false);
    setConflict(false);
    setServiceIssue('');
  };
  const logout = async () => {
    if (savingRef.current) return 'Tunggu hingga perubahan selesai disimpan.';
    const response = await fetch('/api/v1/auth/logout', { method: 'POST' });
    if (!response.ok) return 'Gagal keluar. Coba lagi.';
    hideAccount();
    signalSessionChange();
  };
  const deleteEntry = (entry: Entry) => {
    const movement = investmentMovement(data.wallets, entry);
    if (movement?.direction === 'deposit' && entry.investmentGrams !== undefined && goldHoldingGrams(data, movement.investmentId, entry.id) < 0) {
      showToast('Setoran ini masih diperlukan untuk penarikan emas yang sudah dicatat.');
      return;
    }
    if (movement && entry.targetWalletId && walletBalance(data, entry.targetWalletId, entry.id) < 0) {
      showToast('Saldo tujuan tidak cukup untuk membatalkan transfer ini.');
      return;
    }
    if (confirm(`Hapus transaksi “${entry.title}”?`)) {
      commit({ ...data, entries: data.entries.filter(e => e.id !== entry.id) }, 'Transaksi dihapus');
    }
  };
  const deleteWallet = (wallet: Wallet) => {
    const label = wallet.type === 'investment' ? 'Simpanan' : 'Dompet';
    if (data.entries.some(e => e.walletId === wallet.id || e.targetWalletId === wallet.id || e.goldSourceWalletId === wallet.id || goldDestinationWalletId(e) === wallet.id) || data.recurring.some(r => r.walletId === wallet.id)) {
      showToast(wallet.type === 'investment' ? 'Simpanan masih memiliki riwayat transfer.' : 'Dompet masih dipakai transaksi atau jadwal. Arsipkan saja.');
      return;
    }
    if (confirm(`Hapus ${label.toLowerCase()} “${wallet.name}”?`)) {
      const wallets = data.wallets.filter(w => w.id !== wallet.id).map(w => w.preferredWalletId === wallet.id ? { ...w, preferredWalletId: undefined } : w);
      commit({ ...data, wallets }, `${label} dihapus`);
    }
  };
  const saveEditor = async (item: Entry | Wallet | Budget | Recurring, initialEntry?: Omit<Entry, 'id'>) => {
    if (!editor) return;
    let saved = false;
    if (editor.kind === 'transaction' || editor.kind === 'investment-transfer') {
      const next = item as Entry;
      const message = editor.kind === 'transaction' ? 'Transaksi tersimpan' : editor.direction === 'deposit' ? 'Setoran tersimpan' : 'Penarikan tersimpan';
      saved = await commit({ ...data, entries: editor.item ? data.entries.map(e => e.id === next.id ? next : e) : [next, ...data.entries] }, message, editor.kind === 'transaction');
    } else if (editor.kind === 'wallet') {
      const next = item as Wallet;
      const wallets = editor.item ? data.wallets.map(w => w.id === next.id ? next : w) : [...data.wallets, next];
      const entries = initialEntry ? [{ ...initialEntry, id: id() }, ...data.entries] : data.entries;
      saved = await commit({ ...data, wallets, entries }, next.type === 'investment' ? 'Simpanan tersimpan' : 'Dompet tersimpan');
    } else if (editor.kind === 'budget') {
      const next = item as Budget;
      saved = await commit({ ...data, budgets: editor.item ? data.budgets.map(b => b.id === next.id ? next : b) : [...data.budgets, next] }, 'Anggaran tersimpan');
    } else {
      const next = item as Recurring;
      saved = await commit({ ...data, recurring: editor.item ? data.recurring.map(r => r.id === next.id ? next : r) : [...data.recurring, next] }, 'Jadwal tersimpan');
    }
    if (saved) closeEditor();
  };
  const displayedAccount = accountRef.current;
  const showPublicLegalNotice = !serverMode && (startOnLogin || (publicHome && (!ready || authRequired)));
  if (!ready) return <>
  {showPublicLegalNotice && <PublicLegalNotice description={publicHome} dockClearance={publicHome} />}
  <div className="loading-screen" role="status" aria-label="Menyiapkan FinTrack">
    <div className="boot-skeleton" aria-hidden="true">
      <div className="boot-skeleton-brand"><BrandMark /><strong>FinTrack</strong><span>Menyiapkan data…</span></div>
      <div className="boot-skeleton-kpis">{Array.from({ length: 4 }, (_, index) => <div className="boot-skeleton-card" key={index}><i /><b /><span /></div>)}</div>
      <div className="boot-skeleton-panels"><div className="boot-skeleton-card boot-skeleton-chart"><i /><b /><span /><span /><span /></div><div className="boot-skeleton-card boot-skeleton-side"><i /><b /><span /><span /></div></div>
      <div className="boot-skeleton-panels"><div className="boot-skeleton-card boot-skeleton-side"><i /><b /><span /><span /></div><div className="boot-skeleton-card boot-skeleton-chart"><i /><b /><span /><span /><span /></div></div>
    </div>
    <span className="sr-only">Menyiapkan FinTrack…</span>
  </div>
  </>;
  if (authRequired) return <><AuthScreen available={accountEnabled} connectionIssue={Boolean(serviceIssue)} options={authOptions} sessionNotice={authNotice} onSuccess={async () => {
    const response = await fetch('/api/v1/bootstrap', { cache: 'no-store' });
    const body = await response.json();
    if (!response.ok || !body.user?.id || !body.data || !body.version) throw new Error('Gagal memuat akun. Coba lagi.');
    if (body.authOptions) setAuthOptions(body.authOptions);
    setServiceIssue('');
    restoreAccount(body);
  }} onLocal={enterLocalMode} />{showPublicLegalNotice && <PublicLegalNotice description={publicHome} dockClearance={publicHome} />}</>;
  return <>
  {checkingSession && <div className="loading-screen" role="status">Memeriksa sesi akun…</div>}
  <div className="app-shell" data-scrolled={scrolled || undefined} data-minimal-number-motion={minimalNumberMotion || undefined} style={checkingSession ? { display: 'none' } : undefined}>
    <div className="main-column">
      <header className="topbar"><div className="topbar-left"><MotionButton className="topbar-brand" onClick={() => setTab('dashboard')} aria-label="FinTrack, buka dasbor"><BrandMark />FinTrack</MotionButton><span className="topbar-divider" aria-hidden="true" /><span className="topbar-title">{nav.find(n => n.id === tab)?.label}</span>{saving && <span className="status-pill blue" role="status">Menyimpan…</span>}</div><div className="topbar-actions"><MonthPicker period={period} onChange={changePeriod} /><MotionButton className="icon-button" aria-label={dark ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'} onClick={() => updateTheme(!dark)}>{dark ? <Sun size={19} /> : <Moon size={19} />}</MotionButton><MotionButton className="icon-button notification" aria-label="Lihat anggaran" onClick={() => setTab('budgets')}><Bell size={19} />{budgetsForMonth(data, period).some(({ budget, range }) => ['amber', 'rose'].includes(budgetStatus(budgetSpent(data, budget, range), budget.limit).tone)) && <i />}</MotionButton><a className="icon-button topbar-help" href="https://github.com/Reliaaaa/FinTrack-Web#readme" target="_blank" rel="noreferrer" aria-label="Lihat panduan"><CircleHelp size={19} aria-hidden="true" /></a><MotionButton className="avatar header-avatar" type="button" onClick={() => setTab('settings')} aria-label="Buka pengaturan">{profilePhoto ? <img src={profilePhoto} alt="" /> : data.name.charAt(0).toUpperCase()}</MotionButton>{serverMode && <MotionButton type="button" className="button header-logout" aria-label="Keluar" onClick={() => setConfirmLogout(true)}><Power size={18} aria-hidden="true" /> Keluar</MotionButton>}</div></header>
      <main className="content" onTouchStart={startSwipe} onTouchEnd={endSwipe} onTouchCancel={() => { swipeStart.current = null; }}>
        {!serverMode && <div className="demo-banner" role={serviceIssue ? 'alert' : undefined}>
          <ShieldCheck size={17} />
          <span><strong>{serviceIssue ? 'Server tidak tersedia.' : localMode ? 'Mode lokal.' : 'Mode demo.'}</strong> {serviceIssue || 'Data tersimpan di browser ini.'}</span>
          <a href="/login"><RollingLabel>Masuk / Daftar</RollingLabel> <ArrowRight size={14} /></a>
        </div>}
        {serverMode && conflict && <div className="demo-banner" role="alert"><ShieldCheck size={17} /><span><strong>Konflik data.</strong> Perubahan lokal Anda tersimpan sebagai draf di browser. Unduh salinannya sebelum memakai data server terbaru.</span><MotionButton onClick={saveConflictDraft}>Unduh draf <Download size={14} /></MotionButton><MotionButton onClick={loadLatest}>Muat data terbaru <ArrowRight size={14} /></MotionButton></div>}
        <div className="section-view" ref={sectionView} key={investmentHistoryOpen ? 'investment-history' : tab}>
          {tab === 'dashboard' && <Dashboard data={data} current={current} categories={categories} trend={trend} period={period} open={openEditor} go={setTab} goldPricePerGramIdr={goldQuote?.pricePerGramIdr} />}
          {tab === 'transactions' && <Transactions searchRef={transactionSearch} data={data} entries={data.entries} open={openEditor} remove={deleteEntry} />}
          {tab === 'wallets' && <Wallets data={data} open={openEditor} remove={deleteWallet} commit={commit} />}
          {tab === 'investments' && (investmentHistoryOpen ? <>
            <PageHeading title="Riwayat Investasi" eyebrow="SIMPANAN" description="Setoran dan penarikan dari seluruh periode."
              action={<MotionButton className="button button-outline" onClick={() => setInvestmentView(false)}>Kembali ke Investasi</MotionButton>} />
            <InvestmentHistory data={data} onEditEntry={item => openEditor({ kind: 'transaction', item })}
              onViewTransactions={() => setTab('transactions')} />
          </> : <>
            <PageHeading title="Investasi" eyebrow="SIMPANAN" description="Sisihkan dana dari dompet untuk tabungan atau tujuan keuangan Anda." action={<>
              <MotionButton className="button button-outline" onClick={() => setInvestmentView(true)}>Riwayat Investasi</MotionButton>
              <MotionButton className="button button-dark" onClick={() => openEditor({ kind: 'wallet', investment: true })}><Plus size={18} /> Buat simpanan</MotionButton>
            </>} />
            <SavingsCards
              data={data}
              onCreate={() => openEditor({ kind: 'wallet', investment: true })}
              onRename={item => openEditor({ kind: 'wallet', item, investment: true })}
              onRemove={deleteWallet}
              onTransfer={movement => openEditor({ kind: 'investment-transfer', ...movement })}
              onAddWallet={() => openEditor({ kind: 'wallet' })}
              goldQuote={goldQuote}
              goldQuoteError={goldQuoteError}
            />
          </>)}
          {tab === 'budgets' && <Budgets data={data} period={period} open={openEditor} commit={commit} />}
          {tab === 'recurring' && <RecurringPage data={data} open={openEditor} commit={commit} serverMode={serverMode} />}
          {tab === 'reports' && <Reports data={data} period={period} range={reportRange} entries={reportEntries} onRangeChange={setReportRange} onExportError={() => showToast('Gagal menyiapkan file Excel. Coba lagi.')} />}
          {tab === 'settings' && <SettingsPage data={data} dark={dark} onThemeChange={updateTheme} commit={commit} serverMode={serverMode} saving={saving} conflict={conflict} onRestore={restoreBackup} onLogout={() => setConfirmLogout(true)}
            minimalNumberMotion={minimalNumberMotion} onNumberMotionChange={updateNumberMotion}
            accountSettings={serverMode && <>
              <AccountSettings key={displayedAccount} accountId={displayedAccount}
                photo={profilePhoto} saving={saving}
                onPhoto={image => { if (accountRef.current === displayedAccount) setProfilePhoto(image); }}
                onDeleted={() => {
                  if (accountRef.current !== displayedAccount) return;
                  try { sessionStorage.removeItem(draftKey(displayedAccount)); } catch { /* still close the session */ }
                  hideAccount('Akun dan data yang tersimpan telah dihapus.');
                  signalSessionChange();
                }} />
              <GoogleAccountSettings key={`google-${displayedAccount}`} />
            </>} />}
        </div>
      </main>
    </div>
    <FloatingDock items={nav} active={tab} onSelect={setTab} onCreate={() => openEditor({ kind: 'transaction' })} onSearch={openSearch} shortcuts={[
      { label: 'Tambah anggaran', icon: BarChart3, onSelect: () => openEditor({ kind: 'budget' }) },
      { label: 'Tambah dompet', icon: WalletIcon, onSelect: () => openEditor({ kind: 'wallet' }) },
      { label: 'Tambah tagihan', icon: Repeat2, onSelect: () => openEditor({ kind: 'recurring' }) },
    ]} />
    {editor?.kind === 'investment-transfer'
      ? <InvestmentTransferDialog movement={editor} entry={editor.item} data={data} initialDate={today()} saving={saving} opener={editorOpener.current} onClose={closeEditor} onSave={saveEditor} goldQuote={goldQuote} goldQuoteError={goldQuoteError} />
      : editor && <EditorDialog editor={editor} data={data} period={period} saving={saving} opener={editorOpener.current} onClose={closeEditor} onSave={saveEditor} />}
    {serverMode && confirmLogout && <LogoutDialog onClose={() => setConfirmLogout(false)} onConfirm={logout} />}
    {toast && <div key={toast.id} className="toast" role="status" data-transaction-saved={toast.transactionSaved || undefined}><Check size={17} />{toast.message}<MotionButton onClick={() => setToast(null)} aria-label="Tutup notifikasi"><X size={15} /></MotionButton></div>}
  </div>
  {showPublicLegalNotice && <PublicLegalNotice description={publicHome} dockClearance={publicHome} />}
  {!checkingSession && (tab === 'dashboard' || tab === 'reports') && (
    <PrintReport data={data} entries={tab === 'reports' ? reportEntries : current.entries} period={period} range={tab === 'reports' ? reportRange : undefined} />
  )}
  </>;
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: React.ReactNode }) { return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1 tabIndex={-1}>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="heading-actions">{action}</div>}</div>; }
function SectionHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) { return <div className="section-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>; }
function Empty({ title, detail, action }: { title: string; detail: string; action?: React.ReactNode }) { return <div className="empty-state"><span className="empty-icon"><FileText size={24} /></span><h3>{title}</h3><p>{detail}</p>{action}</div>; }
function BudgetBar({ spent, limit }: { spent: number; limit: number }) {
  const status = budgetStatus(spent, limit);
  return <>
    <div className="progress-track" role="progressbar" aria-valuenow={Math.min(spent, limit)} aria-valuemin={0} aria-valuemax={limit || 1} aria-label="Penggunaan anggaran" aria-valuetext={`${rupiah(spent)} dari ${rupiah(limit)}`}>
      <span className={status.tone === 'rose' ? 'danger' : status.tone === 'amber' ? 'warning' : ''} style={{ width: `${Math.min(100, status.percent)}%` }} />
    </div>
    <div className="progress-label"><span>Terpakai <NumberMotion>{rupiah(spent)}</NumberMotion></span><span>dari <NumberMotion>{rupiah(limit)}</NumberMotion></span></div>
  </>;
}
function EntrySymbol({ type }: { type: EntryType }) { return <span className={`entry-symbol ${type}`}>{type === 'income' ? <ArrowDownLeft size={18} /> : type === 'transfer' ? <ArrowLeftRight size={17} /> : <ArrowUpRight size={18} />}</span>; }
function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) { if (!active || !payload?.length) return null; return <div className="chart-tip"><strong>{label}</strong>{payload.map(p => <div key={p.name}><span style={{ background: p.color }} />{p.name}: {rupiah(p.value)}</div>)}</div>; }

function DashboardCard({ label, value, icon: Icon, detail, primary, tone }: {
  label: string;
  value: number | null;
  icon: LucideIcon;
  detail: string;
  primary?: boolean;
  tone?: 'expense' | 'budget';
}) {
  return <div className={primary ? 'card kpi-card kpi-primary' : 'card kpi-card'} data-tone={tone}>
    <div className="kpi-head"><span>{label}</span><span className="kpi-icon"><Icon size={19} aria-hidden="true" /></span></div>
    <NumberMotion as="strong" className="kpi-value">{value === null ? '—' : rupiah(value)}</NumberMotion>
    <p className="kpi-caption">{detail}</p>
  </div>;
}

function budgetRangeLabel(budget: Budget, { start, end } = budgetRange(budget)) {
  const duration = budget.repeatEveryDays ? 'Berulang setiap bulan' : `${countDays(start, end)} hari`;
  return `${dateLabel(start)} sampai ${dateLabel(end)} · ${duration}`;
}

function Dashboard({ data, current, categories, trend, period, open, go, goldPricePerGramIdr }: {
  data: FinanceData;
  current: ReturnType<typeof metrics>;
  categories: ReturnType<typeof byCategory>;
  trend: ReturnType<typeof cashflow>;
  period: Date;
  open: (editor: Editor) => void;
  go: (tab: Tab) => void;
  goldPricePerGramIdr?: number;
}) {
  const budgets = budgetsForMonth(data, period);
  const budgetSummary = budgets.map(({ budget, range }) => {
    const spent = budgetSpent(data, budget, range);
    return { budget, range, spent, status: budgetStatus(spent, budget.limit) };
  }).sort((a, b) => b.spent / b.budget.limit - a.spent / a.budget.limit);
  const periodKey = monthKey(period);
  const recent = newestTransactions(data.entries).slice(0, 4);
  const upcoming = data.recurring
    .filter(item => item.active && item.type === 'expense')
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
  const digitalWallets = digitalWalletBalances(data);
  const savingsWallets = data.wallets.filter(wallet => wallet.type === 'investment').map(wallet => ({ wallet, balance: walletMarketValue(data, wallet.id, goldPricePerGramIdr) }));
  const savingsCount = savingsWallets.length;
  const walletCount = data.wallets.length - savingsCount;
  const assetsDetail = savingsCount ? `${walletCount} dompet · ${savingsCount} simpanan` : `${walletCount} dompet tercatat`;
  const cards = [
    { label: 'Kekayaan bersih', value: current.balance, icon: WalletIcon, detail: assetsDetail },
    { label: 'Pemasukan', value: current.income, icon: ArrowDownLeft, detail: 'Total pada bulan terpilih' },
    { label: 'Pengeluaran', value: current.expense, icon: ArrowUpRight, tone: 'expense' as const, detail: 'Total pada bulan terpilih' },
    { label: 'Sisa anggaran', value: current.budgetLimit ? current.budgetRemaining : null, icon: ShieldCheck, tone: 'budget' as const, detail: current.budgetLimit ? Math.round(current.spending / current.budgetLimit * 100) + '% terpakai' : 'Belum ada anggaran' },
  ];
  const chartColors = ['var(--moss)', 'var(--mist)', 'var(--sage)', 'var(--cream)', 'color-mix(in srgb, var(--moss), var(--mist))', 'var(--forest)'];
  const visibleCategories = categories.slice(0, 5);
  if (categories.length > 5) {
    visibleCategories.push({ name: 'Kategori lainnya', value: categories.slice(5).reduce((total, item) => total + item.value, 0) });
  }
  let offset = 0;
  const segments = visibleCategories.map((category, index) => {
    const start = offset;
    offset += category.value / current.expense * 100;
    return chartColors[index] + ' ' + start + '% ' + offset + '%';
  });

  return <section className="dashboard-overview">
    <PageHeading
      eyebrow={'Ringkasan · ' + monthLabel(period)}
      title={'Selamat datang, ' + data.name + '!'}
      description="Pantau saldo, pengeluaran, dan tagihan dalam satu tempat."
      action={<MotionButton className="button button-outline" onClick={() => window.print()}><FileText size={17} /> Simpan PDF</MotionButton>}
    />
    <div className="kpi-grid">
      {cards.map((card, index) => <DashboardCard key={card.label} {...card} primary={index === 0} />)}
    </div>
    <div className="kpi-grid dashboard-money-balances" role="group" aria-label="Ringkasan saldo dan aktivitas">
      <div className="dashboard-money-side">
        <DashboardCard label="Uang Tunai" value={current.cashBalance} icon={Banknote} detail="Total saldo dompet tunai" />
        <div className="card padded-card dashboard-budget-status">
          <SectionHeading title="Status Anggaran" action={<MotionButton className="text-link" onClick={() => go('budgets')}>Kelola <ArrowRight size={14} /></MotionButton>} />
          {budgets.length ? <div className="budget-mini-list">
            {budgetSummary.map(({ budget, range, spent, status }) => {
              return <div className="budget-mini" key={`${budget.id}-${range.start}`}>
                <div className="budget-title"><span>{budget.title || budget.category}</span><strong className={`status-pill ${status.tone}`}>{status.label} · {status.percent}%</strong></div>
                <BudgetBar spent={spent} limit={budget.limit} />
                {budget.startDate && <small className="budget-range">{budgetRangeLabel(budget, range)}</small>}
              </div>;
            })}
          </div> : <Empty title="Belum ada anggaran" detail="Tetapkan batas belanja untuk mulai memantau." action={<MotionButton className="button button-dark" onClick={() => open({ kind: 'budget' })}>Atur anggaran</MotionButton>} />}
        </div>
      </div>
      <div className="dashboard-money-side">
        <div className="card kpi-card digital-money-card">
          <div className="digital-money-summary">
            <div className="kpi-head"><span>Uang Digital</span><span className="kpi-icon"><Smartphone size={19} aria-hidden="true" /></span></div>
            <NumberMotion as="strong" className="digital-money-total">{rupiah(current.digitalBalance)}</NumberMotion>
            <p className="kpi-caption">Total saldo rekening bank dan e-wallet</p>
          </div>
          <div className="digital-money-details">
            <div className="digital-money-details-head"><strong>Rincian saldo</strong><MotionButton className="text-link" onClick={() => go('wallets')}>Dompet <ArrowRight size={14} /></MotionButton></div>
            {digitalWallets.length ? <div className="digital-wallet-list">
              {digitalWallets.map(({ wallet, balance }) => {
                const percent = current.digitalBalance > 0 ? Math.max(0, balance / current.digitalBalance * 100) : 0;
                return <div className="digital-wallet-row" key={wallet.id}>
                  <div className="digital-wallet-label"><strong>{wallet.name}</strong><span><NumberMotion>{`${percent.toFixed(0)}%`}</NumberMotion></span></div>
                  <div className="progress-track" role="progressbar" aria-label={`Kontribusi ${wallet.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent)}><span style={{ width: `${Math.min(100, percent)}%`, background: wallet.color }} /></div>
                  <small><NumberMotion>{rupiah(balance)}</NumberMotion></small>
                </div>;
              })}
            </div> : <p className="digital-wallet-empty">Belum ada rekening bank atau e-wallet.</p>}
          </div>
        </div>
        <div className="card padded-card dashboard-compact-card">
          <SectionHeading title="Transaksi Terbaru" action={<MotionButton className="text-link" onClick={() => go('transactions')}>Lihat semua <ArrowRight size={14} /></MotionButton>} />
          {recent.length ? <div className="recent-list">
            {recent.map(entry => <div className="recent-row" key={entry.id}>
              <EntrySymbol type={entry.type} />
              <div className="recent-details"><strong>{entry.title}</strong><span>{entry.category} · {dateLabel(entry.date)}</span></div>
              <strong className={`amount ${entry.type}`}><NumberMotion>{transactionAmount(entry)}</NumberMotion></strong>
            </div>)}
          </div> : <Empty title="Belum ada transaksi" detail="Pilih Catat Transaksi untuk mulai." />}
        </div>
      </div>
    </div>

    <div className="dashboard-chart-grid">
      <div className="card donut-card">
        <SectionHeading title="Pengeluaran per Kategori" subtitle={monthLabel(period)} />
        {visibleCategories.length ? <div className="donut-layout">
          <div className="donut-wrap">
            <div key={periodKey} className="donut-ring" aria-hidden="true" style={{ background: 'conic-gradient(' + segments.join(',') + ')' }} />
            <div className="donut-center"><span>Total belanja</span><strong><NumberMotion>{compact(current.expense)}</NumberMotion></strong></div>
          </div>
          <div className="category-legend">
            {visibleCategories.map((item, index) => <div key={item.name}>
              <span><i style={{ background: chartColors[index] }} /><span title={item.name}>{item.name}</span></span>
              <strong><NumberMotion>{rupiah(item.value)}</NumberMotion></strong>
            </div>)}
          </div>
        </div> : <Empty title="Belum ada pengeluaran" detail="Kategori akan muncul setelah Anda mencatat pengeluaran." />}
      </div>
      <div className="card chart-card">
        <SectionHeading title="Arus Kas" subtitle="Pemasukan dan pengeluaran enam bulan terakhir" action={<MotionButton className="text-link" onClick={() => go('reports')}>Laporan <ArrowRight size={15} /></MotionButton>} />
        <div className="chart-legend"><span><i className="income-dot" /> Pemasukan</span><span><i className="expense-dot" /> Pengeluaran</span></div>
        <div className="chart-area">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} barGap={4} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="3 4" />
              <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
              <YAxis tickLine={false} axisLine={false} tickFormatter={rupiahAxisTick} width="auto" tick={{ fill: 'var(--muted)', fontSize: 10 }} />
              <Tooltip content={<ChartTip />} cursor={{ fill: 'var(--hover)' }} />
              <Bar key={`income-${periodKey}`} isAnimationActive={false} dataKey="pemasukan" name="Pemasukan" fill="var(--chart-income)" radius={[5, 5, 0, 0]} maxBarSize={24} />
              <Bar key={`expense-${periodKey}`} isAnimationActive={false} dataKey="pengeluaran" name="Pengeluaran" fill="var(--chart-expense)" radius={[5, 5, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <DailyExpenseChart key={periodKey} period={period} data={data} />
      </div>
    </div>

    <div className="dashboard-bottom-grid">
      <div className="card padded-card">
        <SectionHeading title="Tagihan Berikutnya" action={<MotionButton className="text-link" onClick={() => go('recurring')}>Jadwal <ArrowRight size={14} /></MotionButton>} />
        {upcoming.length ? <div className="recent-list">
          {upcoming.map(item => <div className="recent-row" key={item.id}>
            <span className="bill-icon"><CalendarDays size={15} /></span>
            <div className="recent-details"><strong>{item.title}</strong><span>{dateLabel(item.nextDate)} · {data.wallets.find(wallet => wallet.id === item.walletId)?.name || 'Dompet tidak tersedia'}</span></div>
            <strong className="amount"><NumberMotion>{rupiah(item.amount)}</NumberMotion></strong>
          </div>)}
        </div> : <Empty title="Belum ada tagihan terjadwal" detail="Tambahkan jadwal untuk melihat tagihan berikutnya." />}
      </div>
      <div className="card padded-card dashboard-compact-card">
        <SectionHeading title="Simpanan & Goals" action={<MotionButton className="text-link" onClick={() => go('investments')}>Kelola <ArrowRight size={14} /></MotionButton>} />
        {savingsWallets.length ? <div className="budget-mini-list">
          {savingsWallets.slice(0, 2).map(({ wallet, balance }) => <div className="budget-mini" key={wallet.id}>
            <div className="budget-title">
              <span>{wallet.name}</span>
              <strong className={wallet.goal && balance >= wallet.goal ? 'green-text' : undefined}><NumberMotion>{wallet.investmentAsset === 'gold' ? goldGrams(goldHoldingGrams(data, wallet.id)) : wallet.goal ? `${Math.round(Math.min(balance, wallet.goal) / wallet.goal * 100)}%` : rupiah(balance)}</NumberMotion></strong>
            </div>
            {wallet.investmentAsset === 'gold' && !goldPricePerGramIdr
              ? <p className="small-note">Estimasi nilai belum tersedia</p>
              : wallet.goal ? <GoalBar balance={balance} goal={wallet.goal} /> : <p className="small-note">{wallet.investmentAsset === 'gold' ? <>Estimasi <NumberMotion>{rupiah(balance)}</NumberMotion></> : 'Belum ada goal untuk simpanan ini.'}</p>}
          </div>)}
        </div> : <Empty title="Belum ada simpanan" detail="Buat simpanan untuk dana darurat atau tujuan lain." action={<MotionButton className="button button-dark" onClick={() => open({ kind: 'wallet', investment: true })}>Buat simpanan</MotionButton>} />}
      </div>
    </div>
  </section>;
}

const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const isoDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const parseDate = (value: string) => value ? new Date(`${value}T12:00:00`) : new Date();

function useDismissPopover(open: boolean, close: () => void) {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !group.current?.contains(event.target)) close();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      group.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
      close();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, close]);
  return group;
}

function DatePicker({ label, value, onChange, min, max, open, onOpenChange }: {
  label: string; value: string; onChange: (value: string) => void; min?: string; max?: string;
  open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const selected = parseDate(value);
  const [view, setView] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  useEffect(() => { if (open) setView(new Date(selected.getFullYear(), selected.getMonth(), 1)); }, [open, value]);
  const firstDay = (view.getDay() + 6) % 7;
  const days = Array.from({ length: firstDay + new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate() }, (_, index) => index < firstDay ? null : new Date(view.getFullYear(), view.getMonth(), index - firstDay + 1));
  const display = value ? selected.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : label;
  return <div className="date-picker"><button type="button" className="date-picker-trigger" aria-expanded={open} onClick={() => onOpenChange(!open)}><CalendarDays size={15} /><span>{display}</span><ChevronDown size={14} /></button>{open && <div className="calendar-popover" role="dialog" aria-label={`Pilih ${label}`}><div className="calendar-head"><MotionButton type="button" aria-label="Bulan sebelumnya" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}><ChevronLeft size={16} /></MotionButton><strong>{monthNames[view.getMonth()]} {view.getFullYear()}</strong><MotionButton type="button" aria-label="Bulan berikutnya" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}><ChevronRight size={16} /></MotionButton></div><div className="calendar-weekdays">{['Sn', 'Sl', 'Rb', 'Km', 'Jm', 'Sb', 'Mg'].map(day => <span key={day}>{day}</span>)}</div><div className="calendar-days">{days.map((day, index) => day ? <MotionButton type="button" key={isoDate(day)} className={isoDate(day) === value ? 'selected' : ''} disabled={Boolean((min && isoDate(day) < min) || (max && isoDate(day) > max))} onClick={() => { onChange(isoDate(day)); onOpenChange(false); }}>{day.getDate()}</MotionButton> : <span key={`blank-${index}`} />)}</div><div className="calendar-actions"><MotionButton type="button" onClick={() => { onChange(''); onOpenChange(false); }}>Hapus</MotionButton><MotionButton type="button" onClick={() => { onChange(isoDate(new Date())); onOpenChange(false); }}>Hari ini</MotionButton></div></div>}</div>;
}

function MonthPicker({ period, onChange }: { period: Date; onChange: (period: Date) => void }) {
  const [open, setOpen] = useState(false);
  const picker = useDismissPopover(open, () => setOpen(false));
  const trigger = useRef<HTMLButtonElement>(null);
  const [year, setYear] = useState(period.getFullYear());
  const label = monthLabel(period);
  const currentMonth = new Date();

  function selectMonth(date: Date) {
    onChange(new Date(date.getFullYear(), date.getMonth(), 1));
    setYear(date.getFullYear());
    setOpen(false);
    trigger.current?.focus();
  }

  return <div className="month-picker" ref={picker}>
    <input className="period-native-input" type="month" aria-label="Pilih bulan" tabIndex={-1}
      value={monthKey(period)}
      onChange={event => {
        if (event.target.value) selectMonth(parseDate(event.target.value + '-01'));
      }}
    />
    <button ref={trigger} type="button" className="period-select" aria-label={`Ubah bulan tampilan, ${label}`}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
      <CalendarDays size={16} aria-hidden="true" />
      <span className="period-label">{label}</span>
      <ChevronDown className="period-chevron" size={14} aria-hidden="true" />
    </button>
    {open && <div className="month-popover" role="dialog" aria-label="Pilih bulan">
      <div className="calendar-head">
        <MotionButton type="button" aria-label="Tahun sebelumnya" onClick={() => setYear(year - 1)}><ChevronLeft size={16} /></MotionButton>
        <strong>{year}</strong>
        <MotionButton type="button" aria-label="Tahun berikutnya" onClick={() => setYear(year + 1)}><ChevronRight size={16} /></MotionButton>
      </div>
      <div className="month-grid">{monthNames.map((month, index) => {
        const selected = period.getFullYear() === year && period.getMonth() === index;
        return <MotionButton type="button" key={month} className={selected ? 'selected' : ''} aria-pressed={selected}
          onClick={() => selectMonth(new Date(year, index, 1))}>{month.slice(0, 3)}</MotionButton>;
      })}</div>
      <div className="calendar-actions">
        <MotionButton type="button" onClick={() => selectMonth(currentMonth)}>Kembali ke {monthLabel(currentMonth)}</MotionButton>
      </div>
    </div>}
  </div>;
}

function TransactionFilterPanel({ data, wallet, setWallet, type, setType, categoryFilter, setCategoryFilter, startDate, setStartDate, endDate, setEndDate, entries }: {
  data: FinanceData; wallet: string; setWallet: (value: string) => void; type: string; setType: (value: string) => void;
  categoryFilter: string; setCategoryFilter: (value: string) => void; startDate: string; setStartDate: (value: string) => void;
  endDate: string; setEndDate: (value: string) => void; entries: Entry[];
}) {
  const [open, setOpen] = useState<'wallet' | 'type' | 'category' | 'start' | 'end' | null>(null);
  const filters = useDismissPopover(open !== null, () => setOpen(null));
  const categories = [...new Set(entries.map(entry => entry.category))].sort();
  const options = open === 'wallet' ? [{ value: 'all', label: 'Semua dompet' }, ...data.wallets.map(item => ({ value: item.id, label: item.name }))] : open === 'type' ? [
    { value: 'all', label: 'Semua tipe' }, { value: 'income', label: 'Pemasukan' }, { value: 'expense', label: 'Pengeluaran' }, { value: 'transfer', label: 'Transfer' },
  ] : [{ value: 'all', label: 'Semua kategori' }, ...categories.map(value => ({ value, label: value }))];
  const selected = open === 'wallet' ? wallet : open === 'type' ? type : categoryFilter;
  const change = open === 'wallet' ? setWallet : open === 'type' ? setType : setCategoryFilter;
  return <div className="filter-controls" ref={filters}>
    {(['wallet', 'type', 'category'] as const).map(kind => <div className="filter-select" key={kind}>
      <button type="button" className="select-wrap filter-select-trigger" aria-expanded={open === kind} onClick={() => setOpen(open === kind ? null : kind)}>
        {kind === 'wallet' ? <WalletIcon size={16} aria-hidden="true" />
          : kind === 'type' ? <ArrowLeftRight size={16} aria-hidden="true" /> : <Filter size={16} aria-hidden="true" />}
        <span>{kind === 'wallet' ? (wallet === 'all' ? 'Semua dompet' : data.wallets.find(item => item.id === wallet)?.name) : kind === 'type' ? ({ all: 'Semua tipe', income: 'Pemasukan', expense: 'Pengeluaran', transfer: 'Transfer' } as Record<string, string>)[type] : categoryFilter === 'all' ? 'Semua kategori' : categoryFilter}</span><ChevronDown size={14} />
      </button>
      {open === kind && <div className="filter-select-menu" role="listbox">{options.map(option => <button type="button" role="option" aria-selected={selected === option.value} key={option.value} onClick={() => { change(option.value); setOpen(null); }}>{option.label}</button>)}</div>}
    </div>)}
    <DatePicker label="Dari tanggal" value={startDate} max={endDate || undefined} onChange={setStartDate} open={open === 'start'} onOpenChange={value => setOpen(value ? 'start' : null)} />
    <DatePicker label="Sampai tanggal" value={endDate} min={startDate || undefined} onChange={setEndDate} open={open === 'end'} onOpenChange={value => setOpen(value ? 'end' : null)} />
  </div>;
}

function transactionAmount(entry: Entry) {
  if (entry.goldMovement) return `${entry.goldMovement === 'deposit' ? '+' : '−'}${goldGrams(entry.investmentGrams ?? 0)}`;
  return `${entry.type === 'expense' ? '-' : entry.type === 'income' ? '+' : ''}${rupiah(entry.amount)}`;
}

function Transactions({ data, entries, open, remove, searchRef }: {
  searchRef: React.RefObject<HTMLInputElement | null>;
  data: FinanceData;
  entries: Entry[];
  open: (editor: Editor) => void;
  remove: (entry: Entry) => void;
}) {
  const [query, setQuery] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [type, setType] = useState('all');
  const [wallet, setWallet] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = window.setTimeout(() => setSearchTerm(query.trim().toLowerCase()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  const walletNames = useMemo(() => new Map(data.wallets.map(wallet => [wallet.id, wallet.name])), [data.wallets]);
  const filtered = useMemo(() => newestTransactions(entries.filter(entry => {
    const destination = goldDestinationWalletId(entry);
    const matchesWallet = wallet === 'all' || [entry.walletId, entry.targetWalletId, entry.goldSourceWalletId, destination].includes(wallet);
    const amount = entry.goldMovement ? goldGrams(entry.investmentGrams ?? 0) : entry.amount;
    const text = `${entry.title} ${entry.category} ${entryNote(entry)} ${amount} ${walletNames.get(destination) ?? ''}`;
    return matchesWallet && (type === 'all' || entry.type === type)
      && (categoryFilter === 'all' || entry.category === categoryFilter)
      && (!startDate || entry.date >= startDate) && (!endDate || entry.date <= endDate)
      && text.toLowerCase().includes(searchTerm);
  })), [entries, walletNames, type, wallet, categoryFilter, startDate, endDate, searchTerm]);
  const description = (entry: Entry) => {
    const destination = goldDestinationWalletId(entry);
    const note = entryNote(entry);
    if (destination) return [`Ke ${walletNames.get(destination) ?? 'Dompet dihapus'}`, note].filter(Boolean).join(' · ');
    if (note) return note;
    if (entry.goldMovement === 'deposit') return `Sumber: ${walletNames.get(entry.goldSourceWalletId ?? '') ?? 'tanpa sumber'}`;
    if (entry.goldMovement) return 'Tabungan emas';
    if (entry.type === 'transfer') return `Ke ${walletNames.get(entry.targetWalletId ?? '') ?? 'dompet lain'}`;
    return entry.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
  };
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const visible = filtered.slice((Math.min(page, pages) - 1) * 10, Math.min(page, pages) * 10);
  return <><PageHeading eyebrow="BUKU BESAR" title="Semua Transaksi" description="Cari, saring, dan kelola catatan transaksi Anda." action={<MotionButton className="button button-dark transaction-action" onClick={() => open({ kind: 'transaction' })}><Plus size={18} /> Catat Transaksi</MotionButton>} /><div className="card filter-card"><div className="field-search"><Search size={18} /><input ref={searchRef} aria-label="Cari transaksi" placeholder="Cari transaksi, kategori, nominal..." value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} /></div><MotionButton className="button button-outline filter-export" onClick={() => downloadCsv(data, filtered)}><Download size={16} /> CSV</MotionButton><TransactionFilterPanel data={data} wallet={wallet} setWallet={value => { setWallet(value); setPage(1); }} type={type} setType={value => { setType(value); setPage(1); }} categoryFilter={categoryFilter} setCategoryFilter={value => { setCategoryFilter(value); setPage(1); }} startDate={startDate} setStartDate={value => { setStartDate(value); setPage(1); }} endDate={endDate} setEndDate={value => { setEndDate(value); setPage(1); }} entries={entries} /></div><div className="card table-card"><div className="table-top"><div><h2>Riwayat Transaksi</h2><p>{filtered.length} transaksi ditemukan</p></div><span className="subtle-badge">Terbaru dulu</span></div>{visible.length ? <><div className="table-scroll"><table><thead><tr><th>TANGGAL</th><th>TRANSAKSI</th><th>KATEGORI</th><th>DOMPET</th><th className="align-right">NOMINAL</th><th className="align-right">AKSI</th></tr></thead><tbody>{visible.map(entry => <tr key={entry.id}><td className="muted-cell">{dateLabel(entry.date)}</td><td><div className="table-title"><EntrySymbol type={entry.type} /><span><strong>{entry.title}</strong><small>{description(entry)}</small></span></div></td><td><span className="category-badge"><i style={{ background: categoryColors[entry.category] || '#94a3b8' }} />{entry.category}</span></td><td className="muted-cell">{data.wallets.find(w => w.id === entry.walletId)?.name || 'Dompet dihapus'}</td><td className={`align-right amount ${entry.type}`}><NumberMotion>{transactionAmount(entry)}</NumberMotion></td><td className="align-right"><MotionButton className="row-action" onClick={() => open({ kind: 'transaction', item: entry })} aria-label={`Ubah ${entry.title}`}>Ubah</MotionButton><MotionButton className="row-action delete" onClick={() => remove(entry)} aria-label={`Hapus ${entry.title}`}><Trash2 size={16} /></MotionButton></td></tr>)}</tbody></table></div><div className="table-bottom"><span>Menampilkan {visible.length} dari {filtered.length} transaksi</span><div><MotionButton disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</MotionButton><span>{Math.min(page, pages)} / {pages}</span><MotionButton disabled={page >= pages} onClick={() => setPage(page + 1)}>Berikutnya</MotionButton></div></div></> : <Empty title="Tidak ada transaksi" detail="Coba ubah filter atau catat transaksi baru." action={<MotionButton className="button button-dark transaction-action" onClick={() => open({ kind: 'transaction' })}>Catat transaksi</MotionButton>} />}</div></>;
}

function Wallets({ data, open, remove, commit }: { data: FinanceData; open: (editor: Editor) => void; remove: (wallet: Wallet) => void; commit: (next: FinanceData, message: string) => void }) {
  const wallets = data.wallets.filter(w => w.type !== 'investment');
  const active = wallets.filter(w => !w.archived);
  return <><PageHeading eyebrow="SUMBER DANA" title="Dompet & Akun" description="Semua saldo Anda, tersusun dalam satu tempat." action={<MotionButton className="button button-dark" onClick={() => open({ kind: 'wallet' })}><Plus size={18} /> Tambah Dompet</MotionButton>} /><div className="wallet-summary card"><div><span>Total saldo gabungan</span><strong className="lead-finance-value"><NumberMotion>{rupiah(active.reduce((a, w) => a + walletBalance(data, w.id), 0))}</NumberMotion></strong><small>Dari {active.length} dompet aktif</small></div><div className="wallet-summary-icon"><WalletIcon size={29} /></div></div><div className="wallet-grid">{active.map((wallet, index) => <div className={`wallet-card card ${index === 0 ? 'featured' : ''}`} key={wallet.id}><div className="wallet-card-top"><span className="wallet-card-icon" style={{ color: wallet.color }}><CreditCard size={21} /></span><span className="wallet-type">{wallet.type === 'bank' ? 'REKENING BANK' : wallet.type === 'ewallet' ? 'E-WALLET' : wallet.type === 'credit' ? 'KARTU KREDIT' : 'TUNAI'}</span></div><div><h2>{wallet.name}</h2><span>Saldo saat ini</span><strong><NumberMotion>{rupiah(walletBalance(data, wallet.id))}</NumberMotion></strong></div><div className="wallet-card-actions"><MotionButton onClick={() => open({ kind: 'wallet', item: wallet })}>Ubah</MotionButton><MotionButton onClick={() => commit({ ...data, wallets: data.wallets.map(w => w.id === wallet.id ? { ...w, archived: true } : w) }, 'Dompet diarsipkan')}>Arsipkan</MotionButton><MotionButton className="delete" onClick={() => remove(wallet)}>Hapus</MotionButton></div></div>)}<MotionButton className="add-wallet-card" onClick={() => open({ kind: 'wallet' })}><span><Plus size={24} /></span><strong><RollingLabel>Tambah Dompet Baru</RollingLabel></strong><small>Pisahkan dana sesuai kebutuhan</small></MotionButton></div>{wallets.some(w => w.archived) && <div className="archived-section"><h2>Dompet diarsipkan</h2>{wallets.filter(w => w.archived).map(w => <div className="archived-row" key={w.id}><span>{w.name}</span><MotionButton onClick={() => commit({ ...data, wallets: data.wallets.map(x => x.id === w.id ? { ...x, archived: false } : x) }, 'Dompet diaktifkan')}>Aktifkan kembali</MotionButton></div>)}</div>}</>;
}

function Budgets({ data, period, open, commit }: { data: FinanceData; period: Date; open: (editor: Editor) => void; commit: (next: FinanceData, message: string) => void }) {
  const budgets = budgetsForMonth(data, period);
  const { budgetLimit, spending, budgetRemaining } = budgetTotals(data, budgets);
  const hasRecurring = budgets.some(({ budget }) => budget.repeatEveryDays);
  return <>
    <PageHeading
      eyebrow="RENCANA KEUANGAN"
      title="Anggaran"
      description={`Tampilan ${monthLabel(period)}. ${hasRecurring ? 'Anggaran bulanan dihitung dari tanggal 1 hingga akhir bulan.' : 'Buat anggaran bulanan berulang atau pilih periode sekali pakai.'}`}
      action={<MotionButton className="button button-dark" onClick={() => open({ kind: 'budget' })}><Plus size={18} /> Atur Anggaran</MotionButton>}
    />
    <div className="budget-summary card">
      <div><span>Total dianggarkan</span><strong><NumberMotion>{rupiah(budgetLimit)}</NumberMotion></strong></div>
      <div><span>Total terpakai</span><strong><NumberMotion>{rupiah(spending)}</NumberMotion></strong></div>
      <div><span>Sisa tersedia</span><strong className={budgetRemaining < 0 ? 'danger-text' : 'green-text'}><NumberMotion>{rupiah(budgetRemaining)}</NumberMotion></strong></div>
      <div className="budget-summary-progress"><BudgetBar spent={spending} limit={budgetLimit} /></div>
    </div>
    {budgets.length ? <div className="budget-grid">{budgets.map(({ budget, range }) => {
      const spent = budgetSpent(data, budget, range);
      const status = budgetStatus(spent, budget.limit);
      const color = categoryColors[budget.category] || '#64748b';
      const name = budget.title || budget.category;
      return <div className="card budget-card" key={budget.id}>
        <div className="budget-card-head">
          <span className="budget-icon" style={{ color, background: `${color}18` }}><BarChart3 size={20} /></span>
          <span className={`status-pill ${status.tone}`}>{status.label}</span>
        </div>
        <h2 className="budget-name">{name}</h2>
        {budget.title && <small className="budget-category">{budget.category}</small>}
        <small className="budget-range">{budgetRangeLabel(budget, range)}</small>
        <div className="budget-figures"><strong><NumberMotion>{rupiah(spent)}</NumberMotion></strong><span> / <NumberMotion>{rupiah(budget.limit)}</NumberMotion></span></div>
        <BudgetBar spent={spent} limit={budget.limit} />
        <div className="budget-card-footer">
          <span>{status.percent}% digunakan</span>
          <div>
            <MotionButton onClick={() => open({ kind: 'budget', item: budget })}>Ubah</MotionButton>
            <MotionButton className="delete" onClick={() => {
              const prompt = budget.repeatEveryDays ? `Hapus anggaran ${name} untuk semua bulan?` : `Hapus anggaran ${name}?`;
              if (confirm(prompt)) commit({ ...data, budgets: data.budgets.filter(item => item.id !== budget.id) }, 'Anggaran dihapus');
            }}>Hapus</MotionButton>
          </div>
        </div>
      </div>;
    })}</div> : <div className="card">
      <Empty title="Mulai dari satu kategori" detail="Tetapkan batas belanja yang berulang setiap bulan." action={<MotionButton className="button button-dark" onClick={() => open({ kind: 'budget' })}>Buat anggaran</MotionButton>} />
    </div>}
  </>;
}

function RecurringPage({ data, open, commit, serverMode }: { data: FinanceData; open: (editor: Editor) => void; commit: (next: FinanceData, message: string) => void; serverMode: boolean }) {
  const [filter, setFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [page, setPage] = useState(1);
  const filtered = data.recurring.filter(r => filter === 'all' || r.type === filter).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const visible = filtered.slice((Math.min(page, pages) - 1) * 10, Math.min(page, pages) * 10);
  const expense = data.recurring.filter(r => r.type === 'expense' && r.active).reduce((a, r) => a + r.amount, 0);
  const income = data.recurring.filter(r => r.type === 'income' && r.active).reduce((a, r) => a + r.amount, 0);
  const upcoming = data.recurring.filter(r => r.active).sort((a, b) => a.nextDate.localeCompare(b.nextDate))[0];
  return <>
    <PageHeading eyebrow="OTOMATISASI" title="Tagihan Berulang" description="Pantau pemasukan dan tagihan yang datang secara rutin." action={<MotionButton className="button button-dark" onClick={() => open({ kind: 'recurring' })}><Plus size={18} /> Buat Jadwal</MotionButton>} />
    <div className="recurring-stats">
      <div className="card"><span>Tagihan rutin</span><strong className="lead-finance-value"><NumberMotion>{rupiah(expense)}</NumberMotion></strong><small>Per siklus jadwal aktif</small></div>
      <div className="card"><span>Pemasukan terjadwal</span><strong className="lead-finance-value"><NumberMotion>{rupiah(income)}</NumberMotion></strong><small>Per siklus jadwal aktif</small></div>
      <div className="card"><span>Jadwal berikutnya</span><strong className="date-stat">{upcoming ? dateLabel(upcoming.nextDate) : '—'}</strong><small>{upcoming?.title || 'Belum ada jadwal aktif'}</small></div>
    </div>
    <div className="card table-card">
      <div className="table-top recurring-top">
        <div><h2>Daftar Jadwal</h2><p>{filtered.length} jadwal tersimpan</p></div>
        <div className="segmented">
          <MotionButton className={filter === 'all' ? 'selected' : ''} onClick={() => { setFilter('all'); setPage(1); }}>Semua</MotionButton>
          <MotionButton className={filter === 'expense' ? 'selected' : ''} onClick={() => { setFilter('expense'); setPage(1); }}>Pengeluaran</MotionButton>
          <MotionButton className={filter === 'income' ? 'selected' : ''} onClick={() => { setFilter('income'); setPage(1); }}>Pemasukan</MotionButton>
        </div>
      </div>
      {visible.length ? <>
        <div className="schedule-list">{visible.map(item => <div className="schedule-row" key={item.id}>
          <EntrySymbol type={item.type} />
          <div className="schedule-details"><strong>{item.title}</strong><span>{item.frequency === 'weekly' ? 'Mingguan' : item.frequency === 'yearly' ? 'Tahunan' : 'Bulanan'} · {data.wallets.find(w => w.id === item.walletId)?.name || 'Dompet'} · Berikutnya {dateLabel(item.nextDate)}</span></div>
          <strong className={`amount ${item.type}`}>{item.type === 'income' ? '+' : '-'}<NumberMotion>{rupiah(item.amount)}</NumberMotion></strong>
          <label className="switch" aria-label={`${item.active ? 'Jeda' : 'Aktifkan'} ${item.title}`}><input type="checkbox" checked={item.active} onChange={e => commit({ ...data, recurring: data.recurring.map(r => r.id === item.id ? { ...r, active: e.target.checked } : r) }, e.target.checked ? 'Jadwal diaktifkan' : 'Jadwal dijeda')} /><span /></label>
          <div className="schedule-actions">
            <MotionButton onClick={() => downloadIcs(item)} title="Unduh kalender" aria-label={`Unduh jadwal ${item.title} ke kalender`}><CalendarDays size={17} /></MotionButton>
            <MotionButton onClick={() => open({ kind: 'recurring', item })} title="Ubah" aria-label={`Ubah ${item.title}`}><Settings size={17} /></MotionButton>
            <MotionButton onClick={() => { if (confirm(`Hapus jadwal “${item.title}”?`)) commit({ ...data, recurring: data.recurring.filter(r => r.id !== item.id) }, 'Jadwal dihapus'); }} title="Hapus" aria-label={`Hapus ${item.title}`}><Trash2 size={17} /></MotionButton>
          </div>
        </div>)}</div>
        <div className="table-bottom"><span>Menampilkan {visible.length} dari {filtered.length} jadwal</span><div><MotionButton disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</MotionButton><span>{Math.min(page, pages)} / {pages}</span><MotionButton disabled={page >= pages} onClick={() => setPage(page + 1)}>Berikutnya</MotionButton></div></div>
      </> : <Empty title="Belum ada jadwal" detail="Atur tagihan atau pemasukan rutin pertama Anda." action={<MotionButton className="button button-dark" onClick={() => open({ kind: 'recurring' })}>Buat jadwal</MotionButton>} />}
    </div>
    <p className="small-note"><CircleHelp size={15} /> {serverMode ? 'Jadwal aktif diproses otomatis setiap hari pukul 08.00 WIB. Unduh file kalender untuk pengingat pribadi.' : 'Dalam mode demo, jadwal menjadi pengingat. Unduh file kalender untuk menambahkannya ke Google Calendar.'}</p>
  </>;
}

function Reports({ data, period, range, entries, onRangeChange, onExportError }: {
  data: FinanceData;
  period: Date;
  range: ReportDateRange;
  entries: Entry[];
  onRangeChange: (range: ReportDateRange) => void;
  onExportError: () => void;
}) {
  const days = dateRangeDayCount(range.startDate, range.endDate);
  const validRange = days > 0;
  const monthCount = dateRangeMonthCount(range.startDate, range.endDate);
  const reportTrend = useMemo(() => cashflowForDateRange(data, range.startDate, range.endDate), [data, range]);
  const reportCategories = useMemo(() => byCategoryForDateRange(data, range.startDate, range.endDate), [data, range]);
  const previous = previousDateRange(range.startDate, range.endDate);
  const previousEntries = entriesForDateRange(data, previous.startDate, previous.endDate);
  const previousCategories = byCategoryForDateRange(data, previous.startDate, previous.endDate);
  const totals = transactionTotals(entries);
  const previousExpense = previousEntries.filter(entry => entry.type === 'expense').reduce((sum, entry) => sum + entry.amount, 0);
  const top = [...entries].filter(entry => entry.type === 'expense').sort((a, b) => b.amount - a.amount).slice(0, 5);
  const averageIncome = monthCount ? Math.round(totals.income / monthCount) : 0;
  const savingsRate = totals.income ? Math.round((totals.income - totals.expense) / totals.income * 100) : 0;
  const periodLabel = validRange ? dateLabel(range.startDate) + ' – ' + dateLabel(range.endDate) : 'Rentang tanggal tidak valid';
  const categoryScale = Math.max(...reportCategories.map(category => category.value), 1);
  const categoryRows = reportCategories.map(category => {
    const before = previousCategories.find(item => item.name === category.name)?.value || 0;
    const color = categoryColors[category.name] || '#94a3b8';
    return (
      <div key={category.name}>
        <div className="category-report-name">
          <span><i style={{ background: color }} />{category.name}</span>
          <strong><NumberMotion>{rupiah(category.value)}</NumberMotion></strong>
        </div>
        <div className="mini-bars">
          <span style={{ width: `${Math.min(100, category.value / categoryScale * 100)}%`, background: color }} />
          <span className="last-month-bar" style={{ width: `${Math.min(100, before / categoryScale * 100)}%` }} />
        </div>
      </div>
    );
  });
  const granularity = reportGranularity(days);
  const cashflowLabel = granularity === 'daily' ? 'Rincian harian' : granularity === 'weekly' ? 'Ringkasan mingguan' : 'Ringkasan bulanan';

  return (
    <>
      <PageHeading
        eyebrow="ANALITIK"
        title="Laporan Keuangan"
        description="Atur periode laporan, lalu ekspor data transaksi ke PDF, Excel, atau CSV."
        action={(
          <>
            <MotionButton className="button button-outline" disabled={!validRange} onClick={() => downloadCsv(data, entries, range)}><Download size={17} /> CSV</MotionButton>
            <MotionButton className="button button-outline" disabled={!validRange} onClick={() => { void downloadXlsx(data, entries, range).catch(onExportError); }}><Download size={17} /> Excel</MotionButton>
            <MotionButton className="button button-dark" disabled={!validRange} onClick={() => window.print()}><FileText size={17} /> Simpan PDF</MotionButton>
          </>
        )}
      />
      <div className="report-controls">
        <div className="report-date-fields">
          <label>Tanggal mulai
            <input aria-label="Tanggal mulai laporan" type="date" value={range.startDate} max={range.endDate || undefined} onChange={event => onRangeChange({ ...range, startDate: event.target.value })} />
          </label>
          <label>Tanggal akhir
            <input aria-label="Tanggal akhir laporan" type="date" value={range.endDate} min={range.startDate || undefined} onChange={event => onRangeChange({ ...range, endDate: event.target.value })} />
          </label>
        </div>
        <div className="report-quick-ranges" role="group" aria-label="Preset rentang laporan">
          <strong>Rentang cepat</strong>
          <div className="segmented" aria-label="Pilih rentang cepat">
            {reportPresets.map(months => {
              const preset = calendarReportRange(period, months);
              const selected = sameReportRange(range, preset);
              return <MotionButton key={months} type="button" className={selected ? 'selected' : ''} aria-pressed={selected} onClick={() => onRangeChange(preset)}>
                {months} bulan
              </MotionButton>;
            })}
          </div>
        </div>
      </div>
      {!validRange && <p className="report-range-error" role="alert">Tanggal mulai harus lebih awal atau sama dengan tanggal akhir.</p>}
      <div className="report-period-caption">Periode laporan: <strong>{periodLabel}</strong> · {validRange ? `${days} hari · ${entries.length} transaksi` : 'Periksa kembali tanggal yang dipilih'}</div>
      <div className="report-stats">
        <div className="card"><span>Rata-rata pemasukan / bulan</span><strong className="lead-finance-value"><NumberMotion>{rupiah(averageIncome)}</NumberMotion></strong></div>
        <div className="card"><span>Total pengeluaran</span><strong className="lead-finance-value"><NumberMotion>{rupiah(totals.expense)}</NumberMotion></strong></div>
        <div className="card"><span>Rasio tabungan periode ini</span><strong><NumberMotion>{`${savingsRate}%`}</NumberMotion></strong></div>
      </div>
      <div className="card chart-card report-chart">
        <SectionHeading title="Pergerakan Arus Kas" subtitle={`${cashflowLabel} · ${periodLabel}`} />
        <div className="report-area">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={reportTrend}>
              <defs><linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-income)" stopOpacity={.28} /><stop offset="100%" stopColor="var(--chart-income)" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="3 4" />
              <XAxis dataKey="name" interval={days <= 31 ? 2 : 'preserveStartEnd'} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
              <YAxis axisLine={false} tickLine={false} width="auto" tickFormatter={rupiahAxisTick} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
              <Tooltip content={<ChartTip />} />
              <Area isAnimationActive={false} dataKey="pemasukan" name="Pemasukan" type="monotone" stroke="var(--chart-income)" fill="url(#incomeFill)" strokeWidth={3} />
              <Area isAnimationActive={false} dataKey="pengeluaran" name="Pengeluaran" type="monotone" stroke="var(--chart-expense)" fill="transparent" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="report-bottom">
        <div className="card padded-card">
          <SectionHeading title="Pengeluaran per Kategori" subtitle={`${periodLabel} dibanding periode sebelumnya dengan durasi yang sama`} />
          <div className="category-report-list">
            {categoryRows.length ? categoryRows : <Empty title="Belum ada data" detail="Catat pengeluaran untuk melihat analitik." />}
          </div>
          <p className="small-note">Total pengeluaran periode sebelumnya: <NumberMotion>{rupiah(previousExpense)}</NumberMotion></p>
        </div>
        <div className="card padded-card">
          <SectionHeading title="Pengeluaran Terbesar" subtitle={`Lima transaksi teratas · ${periodLabel}`} />
          <div className="top-spend-list">
            {top.map((entry, index) => (
              <div key={entry.id}>
                <span className="rank">{String(index + 1).padStart(2, '0')}</span>
                <div><strong>{entry.title}</strong><small>{entry.category} · {dateLabel(entry.date)}</small></div>
                <strong><NumberMotion>{rupiah(entry.amount)}</NumberMotion></strong>
              </div>
            ))}
            {!top.length && <Empty title="Belum ada pengeluaran" detail="Tidak ada transaksi pengeluaran pada periode ini." />}
          </div>
        </div>
      </div>
    </>
  );
}
function SettingsPage({ data, dark, onThemeChange, commit, serverMode, saving, conflict, onRestore, onLogout, minimalNumberMotion, onNumberMotionChange, accountSettings }: {
  data: FinanceData; dark: boolean; onThemeChange: (next: boolean) => void;
  commit: (next: FinanceData, message: string, transactionSaved?: boolean, pendingConflictIsSuccess?: boolean) => Promise<boolean>;
  serverMode: boolean; saving: boolean; conflict: boolean;
  onRestore: (data: FinanceData, theme: 'light' | 'dark') => Promise<boolean>; onLogout: () => void;
  minimalNumberMotion: boolean; onNumberMotionChange: (minimal: boolean) => void; accountSettings: React.ReactNode;
}) {
  const [name, setName] = useState(data.name);
  useEffect(() => setName(data.name), [data.name]);
  return <>
    <PageHeading eyebrow="PREFERENSI" title="Pengaturan" description="Sesuaikan pengalaman FinTrack untuk kebutuhan Anda." />
    <div className="settings-grid">
      <div className="card padded-card">
        <SectionHeading title="Profil" subtitle="Nama yang ditampilkan pada dasbor" />
        <form className="settings-form" onSubmit={event => {
          event.preventDefault();
          if (name.trim()) void commit({ ...data, name: name.trim() }, 'Profil diperbarui');
        }}>
          <label>Nama tampilan<input value={name} onChange={event => setName(event.target.value)} required maxLength={60} /></label>
          <MotionButton className="button button-dark" type="submit" disabled={saving || conflict}>Simpan perubahan</MotionButton>
        </form>
      </div>
      {accountSettings}
      <div className="card padded-card">
        <SectionHeading title="Tampilan" subtitle="Pilih tema yang nyaman untuk Anda" />
        <SettingSwitch label="Mode gelap" hint="Warna lebih redup untuk malam hari" icon={<Moon size={19} aria-hidden="true" />}
          checked={dark} onChange={onThemeChange} />
        <SettingSwitch label="Animasi angka minimal" hint="Tampilkan angka langsung tanpa efek acak" icon={<Activity size={19} aria-hidden="true" />}
          checked={minimalNumberMotion} onChange={onNumberMotionChange} />
      </div>
      <div className="card padded-card">
        <SectionHeading title="Data & Privasi" subtitle={serverMode ? 'Data tersimpan di akun Anda' : 'Mode demo menyimpan data hanya di browser ini'} />
        <p className="setting-description">{serverMode ? 'Sesi terlindungi cookie HTTP-only. Data disimpan dalam PostgreSQL.'
          : 'Data demo dapat hilang jika penyimpanan browser dibersihkan. Ekspor CSV sebelum berpindah perangkat.'}</p>
        <MotionButton className="button button-outline" onClick={() => downloadCsv(data, data.entries)}><Download size={17} /> Ekspor semua transaksi</MotionButton>
        {serverMode && <MotionButton className="button button-outline logout-button" onClick={onLogout}><Power size={17} aria-hidden="true" /> Keluar</MotionButton>}
      </div>
      <div className="card padded-card">
        <SectionHeading title="Backup & Pemulihan" subtitle="Cadangkan atau pulihkan seluruh data keuangan" />
        <BackupPanel data={data} theme={dark ? 'dark' : 'light'} disabled={saving || conflict} onRestore={onRestore} />
      </div>
      <div className="card padded-card">
        <SectionHeading title="Legal" subtitle="Ketentuan layanan dan kebijakan privasi FinTrack" />
        <LegalLinks />
      </div>
      <CategorySettings data={data} saving={saving} conflict={conflict} commit={commit} />
    </div>
  </>;
}

function EditorDialog({ editor, data, period, saving, opener, onClose, onSave }: { editor: Exclude<NonNullable<Editor>, { kind: 'investment-transfer' }>; data: FinanceData; period: Date; saving: boolean; opener: HTMLElement | null; onClose: () => void; onSave: (item: Entry | Wallet | Budget | Recurring, initialEntry?: Omit<Entry, 'id'>) => void }) {
  const current = editor.item;
  const currentWallet = editor.kind === 'wallet' ? editor.item : undefined;
  const investment = editor.kind === 'wallet' && editor.investment;
  const wallets = data.wallets.filter(w => !w.archived && w.type !== 'investment');
  const [type, setType] = useState<EntryType>(editor.kind === 'transaction' || editor.kind === 'recurring' ? editor.item?.type || 'expense' : 'expense');
  const [title, setTitle] = useState(editor.kind === 'transaction' || editor.kind === 'recurring' ? editor.item?.title || '' : editor.kind === 'wallet' ? editor.item?.name || '' : '');
  const [amount, setAmount] = useState(editor.kind === 'transaction' || editor.kind === 'recurring' ? String(editor.item?.amount || '') : editor.kind === 'budget' ? String(editor.item?.limit || '') : '');
  const [walletId, setWalletId] = useState(editor.kind === 'transaction' || editor.kind === 'recurring' ? editor.item?.walletId || wallets[0]?.id || '' : '');
  const [targetWalletId, setTargetWalletId] = useState(editor.kind === 'transaction' ? editor.item?.targetWalletId || '' : '');
  const [category, setCategory] = useState(editor.kind === 'transaction' || editor.kind === 'recurring' || editor.kind === 'budget' ? editor.item?.category || 'Makanan & Minuman' : '');
  const [date, setDate] = useState(editor.kind === 'transaction' ? editor.item?.date || today() : editor.kind === 'recurring' ? editor.item?.nextDate || today() : today());
  const [note, setNote] = useState(editor.kind === 'transaction' ? editor.item?.note || '' : '');
  const [receipt, setReceipt] = useState(editor.kind === 'transaction' ? editor.item?.receipt || '' : '');
  const [walletType, setWalletType] = useState<Wallet['type']>(editor.kind === 'wallet' ? editor.item?.type || 'bank' : 'bank');
  const [color, setColor] = useState(editor.kind === 'wallet' ? editor.item?.color || '#10b981' : '#10b981');
  const [hasGoal, setHasGoal] = useState(editor.kind === 'wallet' ? Boolean(editor.item?.goal) : false);
  const [goalAmount, setGoalAmount] = useState(editor.kind === 'wallet' && editor.item?.goal ? String(editor.item.goal) : '');
  const [investmentAsset, setInvestmentAsset] = useState<NonNullable<Wallet['investmentAsset']>>(editor.kind === 'wallet' ? editor.item?.investmentAsset ?? 'money' : 'money');
  const [frequency, setFrequency] = useState<Recurring['frequency']>(editor.kind === 'recurring' ? editor.item?.frequency || 'monthly' : 'monthly');
  const editedBudget = editor.kind === 'budget' ? editor.item : undefined;
  const [budgetTitle, setBudgetTitle] = useState(editedBudget?.title || '');
  const [budgetMode, setBudgetMode] = useState<'cycle' | 'month' | 'range'>(() => {
    if (!editedBudget || editedBudget.repeatEveryDays) return 'cycle';
    return editedBudget.startDate ? 'range' : 'month';
  });
  const budgetMonth = editedBudget?.period || (editedBudget && !editedBudget.startDate ? monthKey(new Date()) : monthKey(period));
  const defaultStart = today().startsWith(monthKey(period)) ? today() : monthRange(monthKey(period)).start;
  const [startDate, setStartDate] = useState(editedBudget?.startDate || defaultStart);
  const [startMonth, setStartMonth] = useState(editedBudget?.startDate?.slice(0, 7) || budgetMonth);
  const [endDate, setEndDate] = useState(editedBudget?.endDate || addDays(editedBudget?.startDate || defaultStart, 29));
  const [error, setError] = useState('');
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = money(amount);
    if (value <= 0 && editor.kind !== 'wallet') { setError('Masukkan nominal lebih dari nol.'); return; }
    if (editor.kind === 'transaction') {
      if (!walletId || (type === 'transfer' && (!targetWalletId || targetWalletId === walletId))) { setError('Pilih dompet asal dan tujuan yang berbeda.'); return; }
      onSave({ id: editor.item?.id || id(), type, amount: value, title: title.trim() || (type === 'transfer' ? 'Transfer antar dompet' : 'Transaksi'), walletId, targetWalletId: type === 'transfer' ? targetWalletId : undefined, category: type === 'transfer' ? 'Lainnya' : category, note: note.trim(), date, receipt });
    } else if (editor.kind === 'wallet') {
      if (!title.trim()) { setError(investment ? 'Isi nama simpanan.' : 'Isi nama dompet.'); return; }
      const goalValue = investment && hasGoal ? money(goalAmount) : 0;
      if (investment && hasGoal && goalValue <= 0) { setError('Isi target dana goal.'); return; }
      const newWalletId = editor.item?.id || id();
      const initialEntry = !current && !investment && value > 0 ? { type: 'income' as const, amount: value, walletId: newWalletId, category: 'Lainnya', title: 'Saldo Awal', note: '', date: today() } : undefined;
      onSave({ id: newWalletId, name: title.trim(), type: investment ? 'investment' : walletType, openingBalance: 0, color, archived: editor.item?.archived || false, goal: investment && hasGoal ? goalValue : undefined, investmentAsset: investment ? investmentAsset : undefined, preferredWalletId: investment ? currentWallet?.preferredWalletId : undefined }, initialEntry);
    } else if (editor.kind === 'budget') {
      if (budgetMode === 'cycle' && !isBudgetMonth(startMonth)) {
        setError('Pilih bulan mulai antara Januari 1900 dan Desember 2199, misalnya 2026-12.');
        return;
      }
      if (budgetMode === 'range' && (!startDate || !endDate || endDate < startDate)) { setError('Tanggal selesai harus sama dengan atau setelah tanggal mulai.'); return; }
      if (budgetMode === 'range' && countDays(startDate, endDate) > 366) { setError('Rentang anggaran maksimal 366 hari.'); return; }
      const dates: Pick<Budget, 'period' | 'startDate' | 'endDate' | 'repeatEveryDays'> = budgetMode === 'cycle' ? { startDate: `${startMonth}-01`, repeatEveryDays: MONTHLY_BUDGET_REPEAT_MARKER }
        : budgetMode === 'range' ? { startDate, endDate }
          : { period: budgetMonth };
      const next: Budget = { id: editor.item?.id || id(), title: budgetTitle.trim() || undefined, category, limit: value, ...dates };
      const clash = data.budgets.find(b => b.category === category && b.id !== next.id && budgetsOverlap(b, next));
      if (clash) { setError(clash.repeatEveryDays ? `Kategori ini sudah memiliki anggaran berulang sejak ${dateLabel(budgetRange(clash).start)}.` : `Kategori ini sudah memiliki anggaran pada ${budgetRangeLabel(clash)}.`); return; }
      onSave(next);
    } else {
      if (!title.trim() || !walletId) { setError('Isi nama dan dompet jadwal.'); return; }
      onSave({ id: editor.item?.id || id(), title: title.trim(), type: type === 'income' ? 'income' : 'expense', amount: value, walletId, category, frequency, nextDate: date, anchorDay: editor.item?.nextDate === date ? editor.item.anchorDay || Number(date.slice(-2)) : Number(date.slice(-2)), active: editor.item?.active ?? true });
    }
  };
  const heading = editor.kind === 'transaction' ? 'Catat Transaksi' : editor.kind === 'wallet' ? (investment ? 'Simpanan' : 'Dompet') : editor.kind === 'budget' ? 'Anggaran' : 'Jadwal Berulang';
  const dialogTitle = current ? `Ubah ${heading}` : editor.kind === 'transaction' ? heading + ' Baru' : investment ? 'Buat Simpanan' : `Tambah ${heading}`;
  return <EditorModal title={dialogTitle} eyebrow={current ? 'UBAH DATA' : 'DATA BARU'} submitLabel={`Simpan ${editor.kind === 'transaction' ? 'Transaksi' : heading}`} saving={saving} error={error} opener={opener} onClose={onClose} onSubmit={submit}>
    {(editor.kind === 'transaction' || editor.kind === 'recurring') && <div className="type-tabs" role="group" aria-label="Tipe transaksi" style={{ '--tab-count': editor.kind === 'transaction' ? 3 : 2, '--tab-active': type === 'expense' ? 0 : type === 'income' ? 1 : 2 } as CSSProperties}>{(['expense', 'income', ...(editor.kind === 'transaction' ? ['transfer'] : [])] as EntryType[]).map(t => <MotionButton type="button" className={type === t ? `active ${t}` : ''} onClick={() => { setType(t); setCategory(t === 'income' ? 'Gaji' : 'Makanan & Minuman'); }} key={t}>{t === 'expense' ? 'Pengeluaran' : t === 'income' ? 'Pemasukan' : 'Transfer'}</MotionButton>)}</div>}
    {editor.kind === 'budget' && <label>Judul anggaran (opsional)<input value={budgetTitle} onChange={e => setBudgetTitle(e.target.value)} placeholder="Contoh: Uang makan 30 hari" maxLength={100} /></label>}
    {editor.kind === 'budget' && <label>Kategori<select value={category} onChange={e => setCategory(e.target.value)}>{[...new Set([...expenseCategories, ...data.budgets.map(b => b.category)])].map(c => <option key={c}>{c}</option>)}</select></label>}
    {(editor.kind === 'transaction' || editor.kind === 'recurring' || editor.kind === 'wallet') && <label>{editor.kind === 'wallet' ? (investment ? 'Nama simpanan' : 'Nama dompet') : editor.kind === 'recurring' ? 'Nama jadwal' : 'Judul transaksi'}<input value={title} onChange={e => setTitle(e.target.value)} placeholder={editor.kind === 'wallet' ? (investment ? 'Contoh: Dana darurat' : 'Contoh: Bank BCA') : editor.kind === 'recurring' ? 'Contoh: Listrik bulanan' : 'Contoh: Belanja makan siang'} maxLength={100} autoFocus /></label>}
    {investment && <div className="setting-toggle goal-toggle">
      <div><Target size={18} aria-hidden="true" /><span><strong>Tambahkan goal</strong><small>Atur target dana agar progres simpanan terlihat</small></span></div>
      <label className="switch" aria-label="Aktifkan goal simpanan">
        <input type="checkbox" checked={hasGoal} onChange={e => setHasGoal(e.target.checked)} />
        <span />
      </label>
    </div>}
    {investment && !current && <label>Jenis simpanan<select value={investmentAsset} onChange={event => setInvestmentAsset(event.target.value as NonNullable<Wallet['investmentAsset']>)}><option value="money">Simpanan rupiah</option><option value="gold">Tabungan emas</option></select><small className="small-note">Jenis tidak bisa diubah setelah simpanan dibuat.</small></label>}
    {investment && hasGoal && <label>Target dana<div className="amount-input"><span>Rp</span><MoneyInput value={goalAmount} onValueChange={setGoalAmount} label="Target nominal goal" /></div></label>}
    {editor.kind === 'wallet' && !investment && !current && <label>Saldo awal (opsional)<div className="amount-input"><span>Rp</span><MoneyInput value={amount} onValueChange={setAmount} label="Saldo awal dompet" /></div><p className="small-note">Akan otomatis dicatat sebagai transaksi pemasukan "Saldo Awal".</p></label>}
    {!investment && editor.kind !== 'wallet' && <label>{editor.kind === 'budget' ? 'Batas anggaran' : 'Nominal'}<div className="amount-input"><span>Rp</span><MoneyInput value={amount} onValueChange={setAmount} label="Nominal rupiah" /></div></label>}
    {editor.kind === 'budget' && <>
      <label>Periode<select value={budgetMode} onChange={e => { setBudgetMode(e.target.value as typeof budgetMode); setError(''); }}>
        <option value="cycle">Berulang setiap bulan</option>
        <option value="month">Satu bulan kalender ({monthLabel(new Date(`${budgetMonth}-01T12:00:00`))})</option>
        <option value="range">Rentang tanggal sekali pakai</option>
      </select></label>
      {budgetMode === 'cycle' && <>
        <label>Bulan mulai<input type="month" min={BUDGET_MONTH_MIN} max={BUDGET_MONTH_MAX} value={startMonth} required onChange={e => setStartMonth(e.target.value)} /></label>
        <p className="small-note">Batas berlaku dari tanggal 1 hingga akhir bulan. Sisa anggaran dimulai ulang setiap tanggal 1.</p>
        {editedBudget?.repeatEveryDays && <p className="small-note">Perubahan berlaku untuk semua bulan anggaran ini.</p>}
      </>}
      {budgetMode === 'range' && <>
        <div className="form-row">
          <label>Tanggal mulai<input type="date" value={startDate} required onChange={e => { const next = e.target.value; if (next && startDate && endDate >= startDate) setEndDate(addDays(next, countDays(startDate, endDate) - 1)); setStartDate(next); }} /></label>
          <label>Tanggal selesai<input type="date" value={endDate} min={startDate || undefined} required onChange={e => setEndDate(e.target.value)} /></label>
        </div>
        <div className="budget-duration">
          <MotionButton type="button" className="button button-outline" disabled={!startDate} onClick={() => setEndDate(addDays(startDate, 29))}>30 hari</MotionButton>
          {startDate && endDate >= startDate && <span role="status">Durasi {countDays(startDate, endDate)} hari</span>}
        </div>
      </>}
    </>}
    {editor.kind === 'wallet' && !investment && <div className="form-row"><label>Jenis dompet<select value={walletType} onChange={e => setWalletType(e.target.value as Wallet['type'])}><option value="bank">Rekening bank</option><option value="ewallet">E-Wallet</option><option value="cash">Tunai</option><option value="credit">Kartu kredit</option></select></label><WalletColorPicker color={color} name={title} onChange={setColor} /></div>}
    {(editor.kind === 'transaction' || editor.kind === 'recurring') && <><div className="form-row"><label>Dompet asal<select value={walletId} onChange={e => setWalletId(e.target.value)} required>{wallets.map(w => <option value={w.id} key={w.id}>{w.name}</option>)}</select></label>{type === 'transfer' ? <label>Dompet tujuan<select value={targetWalletId} onChange={e => setTargetWalletId(e.target.value)} required><option value="">Pilih dompet</option>{wallets.filter(w => w.id !== walletId).map(w => <option value={w.id} key={w.id}>{w.name}</option>)}</select></label> : <label>Kategori<select value={category} onChange={e => setCategory(e.target.value)}>{[...new Set([...(type === 'income' ? incomeCategories : expenseCategories), ...data.budgets.map(b => b.category), ...data.entries.map(e => e.category)])].map(c => <option key={c}>{c}</option>)}</select></label>}</div><div className="form-row"><label>{editor.kind === 'recurring' ? 'Jadwal berikutnya' : 'Tanggal'}<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>{editor.kind === 'recurring' && <label>Frekuensi<select value={frequency} onChange={e => setFrequency(e.target.value as Recurring['frequency'])}><option value="weekly">Mingguan</option><option value="monthly">Bulanan</option><option value="yearly">Tahunan</option></select></label>}</div></>}
    {editor.kind === 'transaction' && <><label>Catatan (opsional)<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Tambahkan detail transaksi..." rows={2} maxLength={500} /></label><label className="receipt-label">Foto struk (opsional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 1_000_000) { setError('Ukuran struk maksimal 1 MB.'); return; } const reader = new FileReader(); reader.onload = () => setReceipt(String(reader.result)); reader.readAsDataURL(file); }} />{receipt && <span className="receipt-ready"><Check size={15} /> Struk siap disimpan <MotionButton type="button" onClick={() => setReceipt('')}>Hapus</MotionButton></span>}</label></>}
  </EditorModal>;
}

function AuthScreen({ available, connectionIssue, options, sessionNotice, onSuccess, onLocal }: {
  available: boolean;
  connectionIssue: boolean;
  options: AuthOptions;
  sessionNotice: string;
  onSuccess: () => Promise<void>;
  onLocal: () => void;
}) {
  const [notice, setNotice] = useState('');
  const [register, setRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrongPassword, setWrongPassword] = useState(false);
  const [resetStep, setResetStep] = useState<'email' | 'otp' | 'password' | null>(null);
  const [resetOtp, setResetOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [otpDeadline, setOtpDeadline] = useState(0);
  const [resendDeadline, setResendDeadline] = useState(0);
  const [resetClock, setResetClock] = useState(Date.now());
  const resetRequestId = useRef(0);

  useEffect(() => {
    if (!resetStep) return;
    const timer = window.setInterval(() => setResetClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resetStep]);

  useEffect(() => {
    const url = new URL(location.href);
    const verification = url.searchParams.get('verification');
    if (verification) {
      if (verification === 'success') setNotice('Email terverifikasi. Silakan masuk.');
      else setError('Tautan verifikasi tidak valid atau kedaluwarsa. Masuk untuk meminta tautan baru.');
      url.searchParams.delete('verification');
      history.replaceState(null, '', url);
    }
    const reason = url.searchParams.get('auth_error');
    if (!reason) return;
    setError('Masuk dengan Google gagal. Coba lagi.');
    url.searchParams.delete('auth_error');
    history.replaceState(null, '', url);
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setWrongPassword(false);
    try {
      const action = register ? 'register' : 'login';
      const response = await fetch('/api/v1/auth/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const body = await response.json();
      if (action === 'login' && response.status === 401) setWrongPassword(true);
      if (!response.ok) throw new Error(body.error || 'Permintaan gagal. Coba lagi.');
      if (register) {
        setRegister(false);
        setPassword('');
        setNotice('Permintaan diterima. Silakan masuk. Jika Anda menerima email verifikasi, buka tautannya terlebih dahulu.');
        return;
      }
      await onSuccess();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Terjadi kesalahan');
    } finally {
      setBusy(false);
    }
  };
  const toggleRegister = () => {
    resetRequestId.current++;
    setResetStep(null);
    setBusy(false);
    setNotice('');
    setRegister(!register);
    setPassword('');
    setError('');
    setWrongPassword(false);
  };
  const clearReset = () => {
    resetRequestId.current++;
    setResetStep(null);
    setResetOtp('');
    setResetToken('');
    setResetPassword('');
    setConfirmResetPassword('');
    setOtpDeadline(0);
    setResendDeadline(0);
    setBusy(false);
    setError('');
    setNotice('');
  };
  const requestResetCode = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const requestId = ++resetRequestId.current;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/v1/auth/password-reset/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
      });
      const body = await response.json();
      if (requestId !== resetRequestId.current) return;
      if (!response.ok) throw new Error(body.error || 'Kode tidak dapat dikirim. Coba lagi.');
      const now = Date.now();
      setResetClock(now);
      setOtpDeadline(now + 240_000);
      setResendDeadline(now + 60_000);
      setResetOtp('');
      setResetToken('');
      setResetStep('otp');
      setNotice('Jika alamat ini terdaftar, kode verifikasi akan dikirim ke email tersebut.');
    } catch (requestError) {
      if (requestId === resetRequestId.current) setError(requestError instanceof Error ? requestError.message : 'Kode tidak dapat dikirim. Coba lagi.');
    } finally {
      if (requestId === resetRequestId.current) setBusy(false);
    }
  };
  const verifyResetCode = async (event: React.FormEvent) => {
    event.preventDefault();
    const requestId = ++resetRequestId.current;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/v1/auth/password-reset/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, otp: resetOtp }),
      });
      const body = await response.json();
      if (requestId !== resetRequestId.current) return;
      if (!response.ok) throw new Error(body.error || 'Kode tidak valid atau kedaluwarsa.');
      if (typeof body.token !== 'string' || !body.token) throw new Error('Verifikasi tidak dapat dilanjutkan. Minta kode baru.');
      setResetToken(body.token);
      setResetStep('password');
    } catch (requestError) {
      if (requestId === resetRequestId.current) setError(requestError instanceof Error ? requestError.message : 'Kode tidak valid atau kedaluwarsa.');
    } finally {
      if (requestId === resetRequestId.current) setBusy(false);
    }
  };
  const submitResetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (new TextEncoder().encode(resetPassword).length > 72) {
      setError('Kata sandi maksimal 72 byte UTF-8.');
      return;
    }
    if (resetPassword !== confirmResetPassword) {
      setError('Konfirmasi kata sandi belum cocok.');
      return;
    }
    const requestId = ++resetRequestId.current;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/v1/auth/password-reset/reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, token: resetToken, password: resetPassword }),
      });
      const body = await response.json();
      if (requestId !== resetRequestId.current) return;
      if (!response.ok) throw new Error(body.error || 'Kata sandi tidak dapat diperbarui. Minta kode baru.');
      clearReset();
      setPassword('');
      setRegister(false);
      setNotice('Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.');
    } catch (requestError) {
      if (requestId === resetRequestId.current) setError(requestError instanceof Error ? requestError.message : 'Kata sandi tidak dapat diperbarui.');
    } finally {
      if (requestId === resetRequestId.current) setBusy(false);
    }
  };
  const remaining = (deadline: number) => Math.max(0, Math.ceil((deadline - resetClock) / 1000));
  const countdown = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <main className={`auth-page ${authStyles.page}`}>
      <div className="auth-form-side">
        <div className="auth-brand"><BrandMark /><strong>FinTrack</strong></div>
        <div className="auth-form-wrap">
          <span className="eyebrow">KEUANGAN LEBIH JELAS</span>
          <h1>{resetStep ? resetStep === 'email' ? 'Lupa kata sandi?' : resetStep === 'otp' ? 'Verifikasi email' : 'Buat kata sandi baru' : !available ? 'Masuk ke FinTrack' : register ? 'Daftar akun FinTrack' : 'Selamat datang kembali'}</h1>
          <p>{resetStep === 'email' ? 'Masukkan email akun Anda untuk menerima kode verifikasi.' : resetStep === 'otp' ? `Masukkan kode 6 digit yang dikirim ke email Anda. Kode berlaku ${countdown(remaining(otpDeadline))}.` : resetStep === 'password' ? 'Pilih kata sandi baru untuk akun FinTrack Anda.' : available ? 'Kelola arus kas, anggaran, dan tabungan Anda dalam satu dasbor.' : connectionIssue ? 'Akun online sedang tidak dapat diakses.' : 'Akun online belum tersedia.'}</p>
          {sessionNotice && <p role="status">{sessionNotice}</p>}
          {available && resetStep === 'email' && <form onSubmit={requestResetCode}>
            <label>Alamat email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required disabled={busy} autoComplete="email" placeholder="nama@email.com" /></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <MotionButton className="button button-dark auth-submit" type="submit" disabled={busy}>{busy ? 'Mengirim…' : 'Kirim kode verifikasi'} <ArrowRight size={17} /></MotionButton>
            <p className="auth-switch"><MotionButton type="button" disabled={busy} onClick={clearReset}>Kembali ke masuk</MotionButton></p>
          </form>}
          {available && resetStep === 'otp' && <form onSubmit={verifyResetCode}>
            <label htmlFor="reset-otp">Kode verifikasi</label>
            <input id="reset-otp" value={resetOtp} onChange={event => setResetOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} aria-describedby="reset-otp-help" placeholder="000000" />
            {notice && <p role="status">{notice}</p>}
            <p id="reset-otp-help" className="small-note">Sisa waktu kode: <strong>{countdown(remaining(otpDeadline))}</strong></p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <MotionButton className="button button-dark auth-submit" type="submit" disabled={busy || resetOtp.length !== 6 || remaining(otpDeadline) === 0}>{busy ? 'Memverifikasi…' : 'Verifikasi kode'} <ArrowRight size={17} /></MotionButton>
            <div className="auth-reset-actions"><MotionButton type="button" disabled={busy || remaining(resendDeadline) > 0} onClick={() => requestResetCode()}>{remaining(resendDeadline) > 0 ? `Kirim ulang dalam ${countdown(remaining(resendDeadline))}` : 'Kirim ulang kode'}</MotionButton><MotionButton type="button" disabled={busy} onClick={clearReset}>Kembali ke masuk</MotionButton></div>
          </form>}
          {available && resetStep === 'password' && <form onSubmit={submitResetPassword}>
            <PasswordField label="Kata sandi baru" value={resetPassword} onChange={event => setResetPassword(event.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" placeholder="Minimal 8 karakter" />
            <PasswordField label="Konfirmasi kata sandi baru" value={confirmResetPassword} onChange={event => setConfirmResetPassword(event.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" placeholder="Ulangi kata sandi baru" />
            {error && <p className="form-error" role="alert">{error}</p>}
            <MotionButton className="button button-dark auth-submit" type="submit" disabled={busy}>{busy ? 'Memperbarui…' : 'Simpan kata sandi'} <ArrowRight size={17} /></MotionButton>
            <p className="auth-switch"><MotionButton type="button" disabled={busy} onClick={clearReset}>Kembali ke masuk</MotionButton></p>
          </form>}
          {available && !resetStep && <form onSubmit={submit}>
            {register && <label>Nama lengkap<input value={name} onChange={e => setName(e.target.value)} required maxLength={60} /></label>}
            <label>Alamat email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required disabled={busy} autoComplete="email" placeholder="nama@email.com" /></label>
            <PasswordField key={register ? 'register' : 'login'} label="Kata sandi" value={password} invalid={wrongPassword} onChange={e => { setPassword(e.target.value); setWrongPassword(false); }} required minLength={8} maxLength={register ? 72 : 128} autoComplete={register ? 'new-password' : 'current-password'} placeholder="Minimal 8 karakter" />
            {notice && <p role="status">{notice}</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <MotionButton className="button button-dark auth-submit" type="submit" disabled={busy}>
              {busy ? 'Memproses…' : register ? 'Buat Akun' : 'Masuk ke Dasbor'} <ArrowRight size={17} />
            </MotionButton>
          </form>}
          {available && !resetStep && options.google && <p className="auth-switch"><a href="/api/v1/auth/google"><RollingLabel>Lanjutkan dengan Google</RollingLabel></a></p>}
          {available && !resetStep && !register && <p className="auth-switch"><MotionButton type="button" disabled={busy} onClick={() => { resetRequestId.current++; setNotice(''); setError(''); setResetStep('email'); }}>Lupa kata sandi?</MotionButton></p>}
          {available && !resetStep && <p className="auth-switch">{register ? 'Sudah punya akun?' : 'Belum punya akun?'} <MotionButton type="button" disabled={busy} onClick={toggleRegister}>{register ? 'Masuk' : 'Daftar gratis'}</MotionButton></p>}
          {available ? (
            <div className="auth-demo"><span>Data tersimpan di browser ini.</span><MotionButton type="button" disabled={busy} onClick={onLocal}>Gunakan tanpa akun <ArrowRight size={15} /></MotionButton></div>
          ) : (
            <div>
              <p>Anda bisa mencatat transaksi dan anggaran di browser ini.</p>
              <MotionButton className="button button-dark auth-submit" type="button" onClick={onLocal}>Gunakan tanpa akun <ArrowRight size={17} /></MotionButton>
            </div>
          )}
        </div>
        <small className="auth-copyright">© {new Date().getFullYear()} FinTrack Web</small>
      </div>
      <AuthWelcome />
    </main>
  );
}
