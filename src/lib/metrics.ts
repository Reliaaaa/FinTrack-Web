import { FinanceData, monthEntries, walletMarketValue, budgetsForMonth, budgetSpent, digitalWalletBalances } from './finance';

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
  const monthlyBudgets = budgetsForMonth(data, date);
  const budgetLimit = monthlyBudgets.reduce((a, b) => a + b.limit, 0);
  const spending = monthlyBudgets.reduce((a, b) => a + budgetSpent(data, b), 0);
  return { entries, income, expense, balance, digitalBalance, cashBalance, budgetLimit, spending, budgetRemaining: budgetLimit - spending, savingsRate: income ? Math.round((income - expense) / income * 100) : 0 };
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

export function cashflow(data: FinanceData, date: Date, months = 6) {
  const count = Math.max(1, Math.min(12, Math.floor(months)));
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(date.getFullYear(), date.getMonth() - count + 1 + i, 1);
    const entries = monthEntries(data, d);
    const monthName = new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(d);
    return { name: count === 12 ? `${monthName} '${String(d.getFullYear()).slice(-2)}` : monthName, pemasukan: entries.filter(e => e.type === 'income').reduce((a, e) => a + e.amount, 0), pengeluaran: entries.filter(e => e.type === 'expense').reduce((a, e) => a + e.amount, 0) };
  });
}
