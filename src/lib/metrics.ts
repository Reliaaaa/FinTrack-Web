import { FinanceData, monthEntries, walletMarketValue, budgetsForMonth, budgetSpent, digitalWalletBalances } from './finance';

export function budgetStatus(spent: number, limit: number) {
  if (limit <= 0) return { tone: 'none', label: 'Belum ada anggaran', percent: 0 } as const;
  const percent = Math.round(spent / limit * 100);
  if (spent > limit) return { tone: 'rose', label: 'Melebihi batas', percent } as const;
  if (spent * 100 >= limit * 80) return { tone: 'amber', label: 'Mendekati batas', percent } as const;
  return { tone: 'green', label: 'Terkendali', percent } as const;
}

export function budgetTotals(data: FinanceData, cycles: ReturnType<typeof budgetsForMonth>) {
  const budgetLimit = cycles.reduce((sum, { budget }) => sum + budget.limit, 0);
  const spending = cycles.reduce((sum, { budget, range }) => sum + budgetSpent(data, budget, range), 0);
  return { budgetLimit, spending, budgetRemaining: budgetLimit - spending };
}

export function metrics(data: FinanceData, date: Date, goldPricePerGramIdr?: number) {
  const entries = monthEntries(data, date);
  const income = entries.filter(e => e.type === 'income').reduce((a, e) => a + e.amount, 0);
  const expense = entries.filter(e => e.type === 'expense').reduce((a, e) => a + e.amount, 0);
  let balance = 0;
  let digitalBalance = 0;
  let cashBalance = 0;
  for (const wallet of data.wallets) {
    const amount = walletMarketValue(data, wallet.id, goldPricePerGramIdr);
    balance += amount;
    if (wallet.type === 'cash') cashBalance += amount;
  }
  digitalBalance = digitalWalletBalances(data).reduce((sum, item) => sum + item.balance, 0);
  const budget = budgetTotals(data, budgetsForMonth(data, date));
  return { entries, income, expense, balance, digitalBalance, cashBalance, ...budget, savingsRate: income ? Math.round((income - expense) / income * 100) : 0 };
}

export function byCategory(data: FinanceData, date: Date) {
  return categoriesFromEntries(monthEntries(data, date));
}

function categoriesFromEntries(entries: FinanceData['entries']) {
  const expenses = entries.filter(e => e.type === 'expense');
  return [...new Set(expenses.map(e => e.category))].map(category => ({ name: category, value: expenses.filter(e => e.category === category).reduce((a, e) => a + e.amount, 0) })).sort((a, b) => b.value - a.value);
}

export function entriesForMonths(data: FinanceData, date: Date, months = 1) {
  const count = Math.max(1, Math.min(12, Math.floor(months)));
  const start = new Date(date.getFullYear(), date.getMonth() - count + 1, 1);
  const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`;
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const endKey = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}`;
  return data.entries.filter(entry => entry.date.slice(0, 7) >= startKey && entry.date.slice(0, 7) < endKey);
}

export function byCategoryForMonths(data: FinanceData, date: Date, months = 1) {
  return categoriesFromEntries(entriesForMonths(data, date, months));
}

export type ReportDateRange = { startDate: string; endDate: string };

function validDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function utcDate(value: string) {
  return new Date(value + 'T00:00:00.000Z');
}

export function entriesForDateRange(data: FinanceData, startDate: string, endDate: string) {
  if (!validDateKey(startDate) || !validDateKey(endDate) || startDate > endDate) return [];
  return data.entries.filter(entry => entry.date >= startDate && entry.date <= endDate);
}

export function byCategoryForDateRange(data: FinanceData, startDate: string, endDate: string) {
  return categoriesFromEntries(entriesForDateRange(data, startDate, endDate));
}

export function dateRangeDayCount(startDate: string, endDate: string) {
  if (!validDateKey(startDate) || !validDateKey(endDate) || startDate > endDate) return 0;
  return Math.round((utcDate(endDate).getTime() - utcDate(startDate).getTime()) / 86_400_000) + 1;
}

export function dateRangeMonthCount(startDate: string, endDate: string) {
  if (!dateRangeDayCount(startDate, endDate)) return 0;
  const [startYear, startMonth] = startDate.split('-').map(Number);
  const [endYear, endMonth] = endDate.split('-').map(Number);
  return (endYear - startYear) * 12 + endMonth - startMonth + 1;
}

export function previousDateRange(startDate: string, endDate: string): ReportDateRange {
  const days = dateRangeDayCount(startDate, endDate);
  if (!days) return { startDate: '', endDate: '' };
  const previousEnd = utcDate(startDate);
  previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
  const previousStart = new Date(previousEnd);
  previousStart.setUTCDate(previousStart.getUTCDate() - days + 1);
  return { startDate: dateKey(previousStart), endDate: dateKey(previousEnd) };
}

export function reportGranularity(days: number) {
  if (days <= 31) return 'daily';
  return days <= 92 ? 'weekly' : 'monthly';
}

export function cashflowForDateRange(data: FinanceData, startDate: string, endDate: string) {
  const days = dateRangeDayCount(startDate, endDate);
  if (!days) return [];
  const start = utcDate(startDate);
  const end = utcDate(endDate);
  const total = (from: Date, through: Date, name: string) => {
    const entries = entriesForDateRange(data, dateKey(from), dateKey(through));
    return {
      name,
      pemasukan: entries.filter(entry => entry.type === 'income').reduce((sum, entry) => sum + entry.amount, 0),
      pengeluaran: entries.filter(entry => entry.type === 'expense').reduce((sum, entry) => sum + entry.amount, 0),
    };
  };
  const labelDay = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const labelMonth = new Intl.DateTimeFormat('id-ID', { month: 'short', year: '2-digit', timeZone: 'UTC' });

  const granularity = reportGranularity(days);
  if (granularity === 'daily') {
    const result: ReturnType<typeof total>[] = [];
    for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      result.push(total(cursor, cursor, labelDay.format(cursor)));
    }
    return result;
  }

  if (granularity === 'weekly') {
    const result: ReturnType<typeof total>[] = [];
    for (let cursor = new Date(start); cursor <= end;) {
      const through = new Date(cursor);
      through.setUTCDate(through.getUTCDate() + 6);
      if (through > end) through.setTime(end.getTime());
      result.push(total(cursor, through, labelDay.format(cursor) + '–' + labelDay.format(through)));
      cursor = new Date(through);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return result;
  }

  const result: ReturnType<typeof total>[] = [];
  for (let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)); cursor <= end;) {
    const monthEnd = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0));
    const from = cursor < start ? start : cursor;
    const through = monthEnd > end ? end : monthEnd;
    result.push(total(from, through, labelMonth.format(cursor)));
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }
  return result;
}

export function cashflow(data: FinanceData, date: Date, months = 6) {
  const count = Math.max(1, Math.min(12, Math.floor(months)));
  const dateKey = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  const totals = (start: Date, end: Date, name: string) => {
    const startKey = dateKey(start);
    const endKey = dateKey(end);
    const entries = data.entries.filter(entry => entry.date >= startKey && entry.date <= endKey);
    return { name, pemasukan: entries.filter(entry => entry.type === 'income').reduce((sum, entry) => sum + entry.amount, 0), pengeluaran: entries.filter(entry => entry.type === 'expense').reduce((sum, entry) => sum + entry.amount, 0) };
  };

  if (count === 1) {
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 29);
    return Array.from({ length: 30 }, (_, index) => {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const label = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(day);
      return totals(day, day, label);
    });
  }

  if (count === 3) {
    const start = new Date(date.getFullYear(), date.getMonth() - count + 1, 1);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const weeks: ReturnType<typeof totals>[] = [];
    for (let cursor = start; cursor <= end;) {
      const weekEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 6);
      if (weekEnd > end) weekEnd.setTime(end.getTime());
      const label = `${cursor.getDate()} ${new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(cursor)}–${weekEnd.getDate()} ${new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(weekEnd)}`;
      weeks.push(totals(cursor, weekEnd, label));
      cursor = new Date(weekEnd.getFullYear(), weekEnd.getMonth(), weekEnd.getDate() + 1);
    }
    return weeks;
  }

  return Array.from({ length: count }, (_, index) => {
    const month = new Date(date.getFullYear(), date.getMonth() - count + 1 + index, 1);
    const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    const monthName = new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(month);
    const label = count === 12 ? `${monthName} '${String(month.getFullYear()).slice(-2)}` : monthName;
    return totals(month, monthEnd, label);
  });
}
