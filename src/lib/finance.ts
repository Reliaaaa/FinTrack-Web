export type EntryType = 'income' | 'expense' | 'transfer';
export type Wallet = { id: string; name: string; type: 'bank' | 'ewallet' | 'cash' | 'credit' | 'investment'; openingBalance: number; color: string; archived?: boolean; goal?: number; investmentAsset?: 'money' | 'gold'; preferredWalletId?: string };
export type Entry = { id: string; type: EntryType; amount: number; walletId: string; targetWalletId?: string; category: string; title: string; note?: string; date: string; receipt?: string; investmentGrams?: number; investmentCostBasis?: number; goldMovement?: InvestmentMovement['direction']; goldSourceWalletId?: string };
// Keep the stored value compatible with existing snapshots and backups.
export const MONTHLY_BUDGET_REPEAT_MARKER = 30;
export const BUDGET_MONTH_MIN = '1900-01';
export const BUDGET_MONTH_MAX = '2199-12';
export type Budget = { id: string; category: string; limit: number; title?: string; period?: string; startDate?: string; endDate?: string; repeatEveryDays?: typeof MONTHLY_BUDGET_REPEAT_MARKER };
type DateRange = { start: string; end: string };
export type Recurring = { id: string; title: string; type: 'income' | 'expense'; amount: number; walletId: string; category: string; frequency: 'weekly' | 'monthly' | 'yearly'; nextDate: string; anchorDay?: number; active: boolean };
export type FinanceData = { wallets: Wallet[]; entries: Entry[]; budgets: Budget[]; recurring: Recurring[]; name: string };
export type InvestmentMovement = { investmentId: string; direction: 'deposit' | 'withdrawal' };

export function newestTransactions(entries: readonly Entry[]) {
  // Same-day entries keep the saved order. New transactions are prepended.
  return [...entries].sort((a, b) => b.date.localeCompare(a.date));
}

// Shared with Android for grams-only withdrawals in existing snapshots.
const goldDestinationPrefix = 'Dompet tujuan emas: ';

export function goldDestinationWalletId(entry?: Entry) {
  if (entry?.goldMovement !== 'withdrawal' || !entry.note?.startsWith(goldDestinationPrefix)) return '';
  return entry.note.slice(goldDestinationPrefix.length).split('\n', 1)[0].trim();
}

export function entryNote(entry?: Entry) {
  const note = entry?.note ?? '';
  if (entry?.goldMovement !== 'withdrawal' || !note.startsWith(goldDestinationPrefix)) return note;
  const nextLine = note.indexOf('\n');
  return nextLine < 0 ? '' : note.slice(nextLine + 1);
}

export function goldWithdrawalNote(entry: Entry | undefined, walletId: string) {
  const note = entryNote(entry);
  return walletId ? goldDestinationPrefix + walletId + (note ? '\n' + note : '') : note;
}

export function isFundingWallet(wallet: Wallet) {
  return wallet.type !== 'investment' && wallet.type !== 'credit';
}

export function isDigitalWallet(wallet: Wallet) {
  return wallet.type === 'bank' || wallet.type === 'ewallet';
}

export function goalPercent(balance: number, goal: number): number {
  return goal > 0 ? Math.min(100, Math.round((balance / goal) * 100)) : 0;
}

export function investmentMovement(wallets: Wallet[], entry: Entry): InvestmentMovement | undefined {
  if (entry.type !== 'transfer') return;
  if (entry.goldMovement) return { investmentId: entry.walletId, direction: entry.goldMovement };
  const target = wallets.find(wallet => wallet.id === entry.targetWalletId);
  if (target?.type === 'investment') return { investmentId: target.id, direction: 'deposit' };
  const source = wallets.find(wallet => wallet.id === entry.walletId);
  if (source?.type === 'investment') return { investmentId: source.id, direction: 'withdrawal' };
}

export function goldHoldingGrams(data: FinanceData, walletId: string, excludeEntryId?: string): number {
  return Math.round(data.entries.reduce((grams, entry) => {
    if (entry.id === excludeEntryId || entry.type !== 'transfer') return grams;
    if (entry.goldMovement) {
      if (entry.walletId !== walletId) return grams;
      const weight = entry.investmentGrams ?? 0;
      return grams + (entry.goldMovement === 'deposit' ? weight : -weight);
    }
    const incoming = entry.targetWalletId === walletId ? entry.investmentGrams ?? 0 : 0;
    const outgoing = entry.walletId === walletId ? entry.investmentGrams ?? 0 : 0;
    return grams + incoming - outgoing;
  }, 0) * 1_000_000) / 1_000_000;
}

export function remainingGoldSources(entries: readonly Entry[], walletId: string) {
  const deposits: { date: string; sourceId: string; weight: number }[] = [];
  let withdrawn = 0;
  for (const entry of entries) {
    if (entry.type !== 'transfer' || !entry.investmentGrams) continue;
    const weight = Math.round(entry.investmentGrams * 1_000_000);
    if (entry.goldMovement ? entry.walletId === walletId && entry.goldMovement === 'deposit' : entry.targetWalletId === walletId) {
      deposits.push({ date: entry.date, sourceId: entry.goldMovement ? entry.goldSourceWalletId ?? '' : entry.walletId, weight });
    } else if (entry.walletId === walletId) {
      withdrawn += weight;
    }
  }
  // Consume the oldest deposits first, including ties in reverse saved order.
  deposits.reverse().sort((a, b) => a.date.localeCompare(b.date));
  const sources = new Map<string, number>();
  for (const { weight, sourceId } of deposits) {
    const consumed = Math.min(weight, withdrawn);
    withdrawn -= consumed;
    if (weight > consumed) sources.set(sourceId, (sources.get(sourceId) ?? 0) + weight - consumed);
  }
  return [...sources].map(([sourceId, weight]) => ({ sourceId, grams: weight / 1_000_000 })).sort((a, b) => b.grams - a.grams);
}

export function walletMarketValue(data: FinanceData, walletId: string, goldPricePerGramIdr?: number): number {
  const wallet = data.wallets.find(item => item.id === walletId);
  if (wallet?.type === 'investment' && wallet.investmentAsset === 'gold') {
    if (goldPricePerGramIdr && goldPricePerGramIdr > 0) return goldHoldingGrams(data, walletId) * goldPricePerGramIdr;
    if (data.entries.some(entry => entry.walletId === walletId && entry.goldMovement)) return 0;
  }
  return walletBalance(data, walletId);
}

export function investmentShare(investment: number, netWorth: number, valuationComplete: boolean): number | null {
  if (!valuationComplete || !Number.isFinite(investment) || !Number.isFinite(netWorth) || netWorth <= 0) return null;
  return investment / netWorth;
}

export const expenseCategories = ['Makanan & Minuman', 'Transportasi', 'Tagihan & Utilitas', 'Belanja', 'Hiburan', 'Kesehatan', 'Pendidikan', 'Lainnya'];
export const incomeCategories = ['Gaji', 'Bonus', 'Usaha', 'Investasi', 'Lainnya'];
export const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
export function addDays(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export const countDays = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;

export function isBudgetMonth(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= BUDGET_MONTH_MIN && value <= BUDGET_MONTH_MAX;
}

export function monthRange(key: string) {
  const [year, month] = key.split('-').map(Number);
  return { start: `${key}-01`, end: `${key}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}` };
}

// Anggaran lama tanpa tanggal tetap mengikuti bulan kalender.
export function budgetRange(budget: Budget): DateRange {
  if (budget.startDate && budget.repeatEveryDays) {
    return monthRange(budget.startDate.slice(0, 7));
  }
  if (budget.startDate && budget.endDate) return { start: budget.startDate, end: budget.endDate };
  return monthRange(budget.period || monthKey(new Date()));
}

const rangesOverlap = (a: DateRange, b: DateRange) => a.start <= b.end && b.start <= a.end;

export function budgetsOverlap(a: Budget, b: Budget) {
  const first = budgetRange(a);
  const second = budgetRange(b);
  return (Boolean(a.repeatEveryDays) || first.end >= second.start) && (Boolean(b.repeatEveryDays) || second.end >= first.start);
}

export function budgetsForMonth(data: FinanceData, date: Date) {
  const month = monthRange(monthKey(date));
  return data.budgets.flatMap(budget => {
    const initial = budgetRange(budget);
    if (budget.repeatEveryDays) return month.start >= initial.start ? [{ budget, range: month }] : [];
    return rangesOverlap(initial, month) ? [{ budget, range: initial }] : [];
  });
}

export function budgetSpent(data: FinanceData, budget: Budget, { start, end } = budgetRange(budget)): number {
  return data.entries.reduce((sum, entry) => entry.type === 'expense' && entry.category === budget.category && entry.date >= start && entry.date <= end ? sum + entry.amount : sum, 0);
}
export const categoryColors: Record<string, string> = {
  'Makanan & Minuman': '#10b981', Transportasi: '#3b82f6', 'Tagihan & Utilitas': '#f59e0b', Belanja: '#f43f5e', Hiburan: '#8b5cf6', Kesehatan: '#14b8a6', Pendidikan: '#6366f1', Gaji: '#10b981', Bonus: '#22c55e', Usaha: '#0ea5e9', Investasi: '#8b5cf6', Lainnya: '#94a3b8',
};

export function newFinanceData(name: string): FinanceData {
  return {
    name,
    wallets: [{ id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 0, color: '#10b981' }],
    entries: [],
    budgets: [],
    recurring: [],
  };
}

export function seedData(today = new Date()): FinanceData {
  const d = (day: number, offset = 0) => {
    const value = new Date(today.getFullYear(), today.getMonth() + offset, day);
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  };
  const sample: Omit<Entry, 'id'>[] = [
    { type: 'income', amount: 14500000, walletId: 'bca', category: 'Gaji', title: 'Gaji Bulanan', date: d(1) },
    { type: 'expense', amount: 1400000, walletId: 'bca', category: 'Makanan & Minuman', title: 'Belanja makan & kopi', date: d(3) },
    { type: 'expense', amount: 1650000, walletId: 'bca', category: 'Tagihan & Utilitas', title: 'Listrik & internet', date: d(5) },
    { type: 'expense', amount: 1100000, walletId: 'gopay', category: 'Belanja', title: 'Belanja bulanan', date: d(7) },
    { type: 'expense', amount: 650000, walletId: 'gopay', category: 'Transportasi', title: 'Transportasi & bensin', date: d(9) },
    { type: 'expense', amount: 450000, walletId: 'bca', category: 'Hiburan', title: 'Hiburan akhir pekan', date: d(10) },
    { type: 'expense', amount: 820000, walletId: 'bca', category: 'Kesehatan', title: 'Apotek dan pemeriksaan', date: d(11) },
    { type: 'expense', amount: 750000, walletId: 'cash', category: 'Pendidikan', title: 'Buku dan kursus', date: d(12) },
    { type: 'transfer', amount: 500000, walletId: 'bca', targetWalletId: 'gopay', category: 'Lainnya', title: 'Top up GoPay', date: d(13) },
    { type: 'expense', amount: 45000, walletId: 'gopay', category: 'Makanan & Minuman', title: 'Kopi Kenangan', date: d(Math.min(today.getDate(), 14)) },
  ];
  for (let offset = -5; offset < 0; offset++) {
    sample.push({ type: 'income', amount: 12400000 + (offset + 5) * 420000, walletId: 'bca', category: 'Gaji', title: 'Gaji Bulanan', date: d(1, offset) });
    sample.push({ type: 'expense', amount: 5700000 + (offset + 5) * 170000, walletId: 'bca', category: 'Lainnya', title: 'Pengeluaran bulanan', date: d(15, offset) });
  }
  return {
    name: 'Budi',
    wallets: [
      { id: 'bca', name: 'Bank BCA Utama', type: 'bank', openingBalance: 31000000, color: '#0f172a' },
      { id: 'gopay', name: 'GoPay & QRIS', type: 'ewallet', openingBalance: 2300000, color: '#3b82f6' },
      { id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 1900000, color: '#f59e0b' },
      { id: 'savings', name: 'Tabungan', type: 'bank', openingBalance: 13200000, color: '#10b981' },
    ],
    entries: sample.map((entry, index) => ({ ...entry, id: `sample-${index}` })),
    budgets: [
      { id: 'food', category: 'Makanan & Minuman', limit: 1500000, period: monthKey(today) },
      { id: 'transport', category: 'Transportasi', limit: 1000000, period: monthKey(today) },
      { id: 'utilities', category: 'Tagihan & Utilitas', limit: 1800000, period: monthKey(today) },
      { id: 'shopping', category: 'Belanja', limit: 2000000, period: monthKey(today) },
      { id: 'entertainment', category: 'Hiburan', limit: 1200000, period: monthKey(today) },
      { id: 'health', category: 'Kesehatan', limit: 1500000, period: monthKey(today) },
      { id: 'education', category: 'Pendidikan', limit: 1000000, period: monthKey(today) },
    ],
    recurring: [
      { id: 'salary', title: 'Gaji Bulanan', type: 'income', amount: 14500000, walletId: 'bca', category: 'Gaji', frequency: 'monthly', nextDate: d(1, 1), active: true },
      { id: 'internet', title: 'Internet rumah', type: 'expense', amount: 450000, walletId: 'bca', category: 'Tagihan & Utilitas', frequency: 'monthly', nextDate: d(20), active: true },
      { id: 'spotify', title: 'Spotify Premium', type: 'expense', amount: 55000, walletId: 'gopay', category: 'Hiburan', frequency: 'monthly', nextDate: d(24), active: true },
    ],
  };
}

export function walletBalance(data: FinanceData, id: string, excludeEntryId?: string): number {
  const wallet = data.wallets.find(w => w.id === id);
  if (!wallet) return 0;
  return data.entries.reduce((sum, entry) => {
    if (entry.id === excludeEntryId) return sum;
    const outgoingAmount = entry.type === 'transfer' && wallet.type === 'investment' && wallet.investmentAsset === 'gold'
      ? entry.investmentCostBasis ?? entry.amount
      : entry.amount;
    const outgoing = entry.walletId === id ? (entry.type === 'income' ? entry.amount : -outgoingAmount) : 0;
    const incoming = entry.type === 'transfer' && entry.targetWalletId === id ? entry.amount : 0;
    return sum + outgoing + incoming;
  }, wallet.openingBalance);
}

export function digitalWalletBalances(data: FinanceData) {
  return data.wallets
    .filter(wallet => wallet.type === 'bank' || wallet.type === 'ewallet')
    .map(wallet => ({ wallet, balance: walletBalance(data, wallet.id) }));
}

export function monthEntries(data: FinanceData, date: Date): Entry[] {
  const prefix = monthKey(date);
  return data.entries.filter(entry => entry.date.startsWith(prefix));
}

export function nextOccurrence(date: string, frequency: Recurring['frequency'], anchorDay?: number): string {
  const next = new Date(`${date}T12:00:00`);
  if (frequency === 'weekly') next.setDate(next.getDate() + 7);
  else {
    const day = anchorDay || next.getDate();
    const year = frequency === 'yearly' ? next.getFullYear() + 1 : next.getFullYear();
    const month = frequency === 'monthly' ? next.getMonth() + 1 : next.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();
    next.setFullYear(year, month, Math.min(day, lastDay));
  }
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}
