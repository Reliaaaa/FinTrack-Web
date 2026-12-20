import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData, addDays, budgetSpent, budgetsForMonth, budgetsOverlap, countDays, digitalWalletBalances, goldHoldingGrams, goldWithdrawalNote, newestTransactions, remainingGoldSources, walletBalance, walletMarketValue, nextOccurrence } from '../src/lib/finance.ts';
import { createFinanceBackup, parseFinanceBackup } from '../src/lib/backup.ts';
import { byCategoryForMonths, cashflow, entriesForMonths, metrics } from '../src/lib/metrics.ts';
import { financeSchema } from '../src/server/validation.ts';
import { icsText, transactionRows } from '../src/lib/export.ts';
import { goldSpotIdrPerGram } from '../src/lib/gold.ts';

test('transfer moves money without changing total wealth', () => {
  const data = { name: 'A', wallets: [{ id: 'a', name: 'A', type: 'cash', openingBalance: 1000, color: '#000000' }, { id: 'b', name: 'B', type: 'cash', openingBalance: 0, color: '#000000' }], entries: [{ id: 't', type: 'transfer', walletId: 'a', targetWalletId: 'b', category: 'Lainnya', title: 'Transfer', amount: 250, date: '2026-11-15' }], budgets: [], recurring: [] };
  assert.equal(walletBalance(data, 'a'), 750);
  assert.equal(walletBalance(data, 'b'), 250);
  assert.equal(metrics(data, new Date(2026, 10, 15)).balance, 1000);
  assert.equal(metrics(data, new Date(2026, 10, 15)).expense, 0);
});

test('archiving a wallet does not change net worth', () => {
  const data = seedData(new Date(2026, 10, 15));
  const before = metrics(data, new Date(2026, 10, 15)).balance;
  data.wallets[0].archived = true;
  assert.equal(metrics(data, new Date(2026, 10, 15)).balance, before);
});

test('monthly totals respect the selected month', () => {
  const data = seedData(new Date(2026, 10, 15));
  const current = metrics(data, new Date(2026, 10, 15));
  const previous = metrics(data, new Date(2026, 9, 15));
  assert.equal(current.income, 14500000);
  assert.ok(current.expense > 0);
  assert.ok(previous.income > 0);
  assert.notEqual(current.expense, previous.expense);
});

test('report ranges include the selected number of months and average empty months as zero', () => {
  const data = {
    name: 'A', wallets: [], budgets: [], recurring: [],
    entries: [
      { id: 'old', type: 'income', amount: 900, walletId: 'w', category: 'Gaji', title: 'Lama', date: '2025-11-10' },
      { id: 'oct', type: 'income', amount: 300, walletId: 'w', category: 'Gaji', title: 'Okt', date: '2026-10-10' },
      { id: 'nov', type: 'expense', amount: 100, walletId: 'w', category: 'Belanja', title: 'Nov', date: '2026-11-10' },
    ],
  };
  const date = new Date(2026, 10, 15);
  assert.deepEqual(entriesForMonths(data, date, 3).map(entry => entry.id), ['oct', 'nov']);
  const weekly = cashflow(data, date, 3);
  assert.equal(weekly.length, 13);
  assert.equal(weekly.reduce((sum, week) => sum + week.pemasukan, 0), 300);
  assert.equal(weekly.reduce((sum, week) => sum + week.pengeluaran, 0), 100);
  const daily = cashflow(data, date, 1);
  assert.equal(daily.length, 30);
  assert.equal(daily.reduce((sum, day) => sum + day.pengeluaran, 0), 100);
  assert.deepEqual(byCategoryForMonths(data, date, 3), [{ name: 'Belanja', value: 100 }]);
  assert.equal(cashflow(data, date, 12).length, 12);
  assert.equal(cashflow(data, date, 12)[0].name, "Des '25");
});

test('dashboard wallet totals distinguish digital money, cash, and saved funds', () => {
  const date = new Date(2026, 10, 15);
  const data = seedData(date);
  const baseline = metrics(data, date);
  assert.equal(baseline.cashBalance, walletBalance(data, 'cash'));
  assert.equal(baseline.digitalBalance, baseline.balance - baseline.cashBalance);

  data.wallets.push(
    { id: 'credit', name: 'Kartu kredit', type: 'credit', openingBalance: 0, color: '#235347' },
    { id: 'investment', name: 'Dana darurat', type: 'investment', openingBalance: 0, color: '#235347' },
  );
  data.entries.push(
    { id: 'cash-to-bank', type: 'transfer', walletId: 'cash', targetWalletId: 'bca', amount: 100000, category: 'Lainnya', title: 'Setor tunai', date: '2026-11-15' },
    { id: 'bank-to-savings', type: 'transfer', walletId: 'bca', targetWalletId: 'investment', amount: 200000, category: 'Investasi', title: 'Dana darurat', date: '2026-11-15' },
    { id: 'credit-expense', type: 'expense', walletId: 'credit', amount: 30000, category: 'Lainnya', title: 'Pembayaran kartu', date: '2026-11-15' },
  );

  const updated = metrics(data, date);
  assert.equal(updated.cashBalance, baseline.cashBalance - 100000);
  assert.equal(updated.digitalBalance, baseline.digitalBalance + 100000 - 200000);
  assert.equal(updated.balance, baseline.balance - 30000);
});

test('digital wallet balances use current transactions and omit cash, credit, and investment', () => {
  const data = {
    name: 'A',
    wallets: [
      { id: 'bank', name: 'BCA', type: 'bank', openingBalance: 100, color: '#000000' },
      { id: 'ewallet', name: 'SeaBank', type: 'ewallet', openingBalance: 900, color: '#000000' },
      { id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 50, color: '#000000' },
      { id: 'credit', name: 'Kartu kredit', type: 'credit', openingBalance: 40, color: '#000000' },
      { id: 'investment', name: 'Investasi', type: 'investment', openingBalance: 30, color: '#000000' },
      { id: 'archived', name: 'Arsip', type: 'bank', openingBalance: 20, color: '#000000', archived: true },
    ],
    entries: [
      { id: 'purchase', type: 'expense', walletId: 'bank', amount: 20, category: 'Belanja', title: 'Belanja', date: '2026-11-01' },
      { id: 'top-up', type: 'transfer', walletId: 'bank', targetWalletId: 'ewallet', amount: 10, category: 'Lainnya', title: 'Top up', date: '2026-11-02' },
    ], budgets: [], recurring: [],
  };
  const balances = digitalWalletBalances(data);
  assert.deepEqual(balances.map(({ wallet, balance }) => [wallet.name, balance]), [['BCA', 70], ['SeaBank', 910], ['Arsip', 20]]);
  assert.equal(balances.reduce((sum, item) => sum + item.balance, 0), 1000);
});

test('monthly recurrence clamps end-of-month dates', () => {
  assert.equal(nextOccurrence('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(nextOccurrence('2026-02-28', 'monthly', 31), '2026-03-31');
  assert.equal(nextOccurrence('2024-02-29', 'yearly'), '2025-02-28');
  assert.equal(nextOccurrence('2027-02-28', 'yearly', 29), '2028-02-29');
  assert.equal(nextOccurrence('2026-11-15', 'weekly'), '2026-11-22');
});

test('API rejects invalid dates and transfers to an unknown wallet', () => {
  const data = seedData(new Date(2026, 10, 15));
  data.entries[0].date = '2026-02-31';
  assert.equal(financeSchema.safeParse(data).success, false);
  data.entries[0].date = '2026-11-01';
  data.entries[0].type = 'transfer';
  data.entries[0].targetWalletId = 'someone-else-wallet';
  assert.equal(financeSchema.safeParse(data).success, false);
});

test('budget limits are separated by month', () => {
  const data = seedData(new Date(2026, 10, 15));
  const november = metrics(data, new Date(2026, 10, 15));
  const october = metrics(data, new Date(2026, 9, 15));
  assert.ok(november.budgetLimit > 0);
  assert.equal(october.budgetLimit, 0);
  data.budgets.push({ id: 'october-food', category: 'Makanan & Minuman', limit: 500000, period: '2026-10' });
  assert.equal(metrics(data, new Date(2026, 9, 15)).budgetLimit, 500000);
});

test('calendar export keeps the original day after a short month', () => {
  const text = icsText({ id: 'r', title: 'Tagihan', type: 'expense', amount: 1000, walletId: 'w', category: 'Lainnya', frequency: 'monthly', nextDate: '2026-01-31', anchorDay: 31, active: true });
  assert.match(text, /RDATE;VALUE=DATE:20260228,20260331/);
});

test('investment transfers conserve net worth and reject unbacked savings withdrawals', () => {
  const date = new Date(2026, 10, 15);
  const data = seedData(date);
  const before = metrics(data, date);
  const account = { id: 'investment', name: 'Dana darurat', type: 'investment', openingBalance: 0, color: '#235347' };
  const deposit = { id: 'setor', type: 'transfer', walletId: 'bca', targetWalletId: account.id, category: 'Investasi', title: 'Setoran', amount: 500000, date: '2026-11-15' };
  const withdrawal = { ...deposit, id: 'tarik', title: 'Penarikan', walletId: account.id, targetWalletId: 'gopay', amount: 150000 };
  const next = { ...data, wallets: [...data.wallets, account], entries: [withdrawal, deposit, ...data.entries] };
  assert.equal(financeSchema.safeParse(next).success, true);
  assert.equal(walletBalance(next, account.id), 350000);
  assert.equal(walletBalance(next, 'bca'), walletBalance(data, 'bca') - 500000);
  assert.equal(walletBalance(next, 'gopay'), walletBalance(data, 'gopay') + 150000);
  for (const key of ['balance', 'income', 'expense', 'spending']) {
    assert.equal(metrics(next, date)[key], before[key]);
  }
  assert.equal(financeSchema.safeParse({ ...next, entries: [withdrawal, ...data.entries] }).success, false);
  assert.equal(financeSchema.safeParse({ ...next, entries: [{ ...withdrawal, type: 'expense' }, deposit, ...data.entries] }).success, false);
  assert.equal(financeSchema.safeParse({ ...next, wallets: [...data.wallets, { ...account, openingBalance: 1 }] }).success, false);
});

test('gram-only gold movements preserve attributed wallet balances and validate stored holdings', () => {
  const data = {
    name: 'A', budgets: [], recurring: [],
    wallets: [
      { id: 'bank', name: 'BCA', type: 'bank', openingBalance: 1000000, color: '#000000' },
      { id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 0, color: '#000000' },
      { id: 'gold', name: 'Emas', type: 'investment', openingBalance: 0, color: '#000000', investmentAsset: 'gold' },
    ],
  };
  const deposit = { id: 'buy', type: 'transfer', goldMovement: 'deposit', goldSourceWalletId: 'bank', walletId: 'gold', amount: 0, investmentGrams: 1.25, category: 'Investasi', title: 'Setoran emas', date: '2026-11-01' };
  const cashDeposit = { ...deposit, id: 'cash-buy', investmentGrams: 0.25, goldSourceWalletId: 'cash' };
  const withdrawal = { ...deposit, id: 'withdraw', investmentGrams: 1, goldMovement: 'withdrawal', goldSourceWalletId: undefined };
  const saved = financeSchema.parse({ ...data, entries: [deposit, cashDeposit, withdrawal] });
  assert.equal(saved.entries[0].goldSourceWalletId, 'bank');
  assert.deepEqual(parseFinanceBackup(createFinanceBackup(saved, 'light')).data?.data, saved);
  assert.equal(walletBalance(saved, 'bank'), 1000000);
  assert.equal(walletBalance(saved, 'cash'), 0);
  assert.equal(goldHoldingGrams(saved, 'gold'), 0.5);
  assert.equal(walletMarketValue(saved, 'gold', 600000), 300000);
  assert.equal(financeSchema.safeParse({ ...data, entries: [cashDeposit, withdrawal] }).success, false);
  assert.equal(financeSchema.safeParse({ ...data, entries: [{ ...deposit, goldSourceWalletId: 'gold' }] }).success, false);
  assert.equal(financeSchema.safeParse({ ...data, entries: [{ ...deposit, amount: 1000 }] }).success, false);
  assert.equal(financeSchema.safeParse({ ...data, entries: [{ ...deposit, goldMovement: undefined, goldSourceWalletId: undefined, walletId: 'bank', targetWalletId: 'gold' }] }).success, false);
});

test('gold savings transfer from digital wallets and value holdings at spot price', () => {
  const data = {
    name: 'A', wallets: [
      { id: 'bank', name: 'BCA', type: 'bank', openingBalance: 1000000, color: '#000000' },
      { id: 'gold', name: 'Emas', type: 'investment', openingBalance: 0, color: '#000000', investmentAsset: 'gold', preferredWalletId: 'bank' },
      { id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 10000, color: '#000000' },
    ], entries: [{ id: 'buy', type: 'transfer', walletId: 'bank', targetWalletId: 'gold', amount: 500000, investmentGrams: 1.25, category: 'Investasi', title: 'Setor emas', date: '2026-11-01' }], budgets: [], recurring: [],
  };
  const withdrawal = { id: 'sell', type: 'transfer', walletId: 'gold', targetWalletId: 'bank', amount: 300000, investmentGrams: 0.75, investmentCostBasis: 300000, category: 'Investasi', title: 'Tarik emas', date: '2026-11-02' };
  const next = { ...data, entries: [...data.entries, withdrawal] };
  assert.equal(financeSchema.safeParse(next).success, true);
  assert.equal(goldHoldingGrams(next, 'gold'), 0.5);
  assert.equal(walletBalance(next, 'bank'), 800000);
  assert.equal(walletBalance(next, 'gold'), 200000);
  assert.equal(walletMarketValue(next, 'gold', 600000), 300000);
  assert.equal(walletMarketValue(next, 'gold'), 200000);
  assert.equal(goldSpotIdrPerGram(2000, 16000), 2000 * 16000 / 31.1035);
  assert.equal(financeSchema.safeParse({ ...next, entries: [...next.entries, { ...withdrawal, id: 'too-much', investmentGrams: 1 }] }).success, false);
  assert.equal(financeSchema.safeParse({ ...next, entries: [{ ...data.entries[0], walletId: 'cash' }] }).success, true);
});

test('a 30-day budget spans two months and counts only expenses inside its dates', () => {
  const data = seedData(new Date(2026, 10, 15));
  const budget = { id: 'trip', category: 'Transportasi', limit: 900000, startDate: '2026-11-25', endDate: addDays('2026-11-25', 29) };
  assert.equal(budget.endDate, '2026-12-24');
  assert.equal(countDays(budget.startDate, budget.endDate), 30);
  const base = { type: 'expense', walletId: 'bca', category: 'Transportasi', title: 'Uji' };
  const next = { ...data, budgets: [budget], entries: ['2026-11-24', '2026-11-25', '2026-12-24', '2026-12-25'].map((date, index) => ({ ...base, id: `t${index}`, date, amount: 10 ** (index + 1) })) };
  assert.equal(budgetSpent(next, budget), 100 + 1000);
  for (const [month, count] of [[9, 0], [10, 1], [11, 1], [12, 0]]) assert.equal(budgetsForMonth(next, new Date(2026, month, 1)).length, count);
  assert.equal(metrics(next, new Date(2026, 11, 1)).spending, 1100);
  assert.deepEqual(financeSchema.parse(next).budgets[0], budget);
  for (const bad of [{ endDate: undefined }, { endDate: '2026-11-24' }, { endDate: '2028-01-01' }]) assert.equal(financeSchema.safeParse({ ...next, budgets: [{ ...budget, ...bad }] }).success, false);
});

test('judul anggaran disimpan dan tetap opsional', () => {
  const data = seedData(new Date(2026, 10, 15));
  const titled = { ...data, budgets: [{ ...data.budgets[0], title: 'Uang makan' }, data.budgets[1]] };
  const parsed = financeSchema.parse(titled);
  assert.equal(parsed.budgets[0].title, 'Uang makan');
  assert.equal(parsed.budgets[1].title, undefined);
  assert.equal(financeSchema.safeParse({ ...data, budgets: [{ ...data.budgets[0], title: 'x'.repeat(101) }] }).success, false);
});

test('anggaran bulanan berulang mencakup bulan penuh dari bulan mulai yang tersimpan', () => {
  const budget = { id: 'food', category: 'Transportasi', limit: 90, startDate: '2028-02-15', repeatEveryDays: 30 };
  const data = seedData(new Date(2028, 1, 1));
  const base = { type: 'expense', walletId: 'cash', category: budget.category, title: 'Ongkos' };
  data.budgets = [budget];
  data.entries = ['2028-01-31', '2028-02-01', '2028-02-14', '2028-02-15', '2028-02-29', '2028-03-01', '2028-03-31', '2028-04-01']
    .map((date, index) => ({ ...base, id: `entry-${index}`, date, amount: 2 ** index }));

  assert.deepEqual(budgetsForMonth(data, new Date(2028, 0, 31)), []);
  const cases = [
    { date: new Date(2028, 1, 1), start: '2028-02-01', end: '2028-02-29', spending: 30 },
    { date: new Date(2028, 2, 31), start: '2028-03-01', end: '2028-03-31', spending: 96 },
    { date: new Date(2029, 1, 1), start: '2029-02-01', end: '2029-02-28', spending: 0 },
  ];
  for (const { date, start, end, spending } of cases) {
    assert.deepEqual(budgetsForMonth(data, date), [{ budget, range: { start, end } }]);
    const result = metrics(data, date);
    assert.equal(result.budgetLimit, 90);
    assert.equal(result.spending, spending);
    assert.equal(result.budgetRemaining, 90 - spending);
  }
  assert.equal(budgetsOverlap(budget, { ...budget, repeatEveryDays: undefined, startDate: undefined, period: '2028-01' }), false);
  assert.equal(budgetsOverlap(budget, { ...budget, repeatEveryDays: undefined, startDate: '2028-02-01', endDate: '2028-02-14' }), true);
  assert.equal(budgetsOverlap(budget, { ...budget, repeatEveryDays: undefined, startDate: undefined, period: '2028-06' }), true);

  assert.deepEqual(financeSchema.parse(data).budgets, [budget]);
  assert.deepEqual(parseFinanceBackup(createFinanceBackup(data, 'light')).data.data.budgets, [budget]);
  for (const invalid of [{ startDate: undefined }, { endDate: '2028-03-15' }, { repeatEveryDays: 29 }]) {
    assert.equal(financeSchema.safeParse({ ...data, budgets: [{ ...budget, ...invalid }] }).success, false);
  }
});

test('transaction history sorts by date and keeps the saved order across types on the same day', () => {
  const entry = (id, type, date) => ({ id, type, date });
  const entries = [
    entry('new-expense', 'expense', '2026-12-10'),
    entry('old-income', 'income', '2026-12-09'),
    entry('same-day-income', 'income', '2026-12-10'),
    entry('latest-transfer', 'transfer', '2026-12-11'),
  ];
  assert.deepEqual(newestTransactions(entries).map(item => item.id), ['latest-transfer', 'new-expense', 'same-day-income', 'old-income']);
  assert.equal(entries[0].id, 'new-expense');
});

test('gold withdrawals reduce oldest lots and record a destination without crediting rupiah', () => {
  const wallets = [
    { id: 'gold', name: 'Emas saya', type: 'investment', investmentAsset: 'gold', openingBalance: 0 },
    { id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 1000 },
    { id: 'bank', name: 'Bank', type: 'bank', openingBalance: 2000 },
  ].map(wallet => ({ ...wallet, color: '#000000' }));
  const entry = { date: '2026-12-10', category: 'Investasi', title: 'Emas', type: 'transfer' };
  const withdrawal = { ...entry, id: 'withdrawal', walletId: 'gold', amount: 0, investmentGrams: 0.75, goldMovement: 'withdrawal', note: 'Harga jual dicatat terpisah' };
  const data = {
    name: 'QA', budgets: [], recurring: [], wallets,
    entries: [
      { ...withdrawal, note: goldWithdrawalNote(withdrawal, 'bank') },
      { ...entry, id: 'deposit', walletId: 'gold', amount: 0, investmentGrams: 0.6, goldMovement: 'deposit', goldSourceWalletId: 'bank' },
      { ...entry, id: 'legacy', walletId: 'cash', targetWalletId: 'gold', amount: 500, investmentGrams: 0.5 },
    ],
  };
  assert.equal(financeSchema.safeParse(data).success, true);
  assert.equal(goldHoldingGrams(data, 'gold'), 0.35);
  assert.deepEqual(remainingGoldSources(data.entries, 'gold'), [{ sourceId: 'bank', grams: 0.35 }]);
  assert.equal(walletBalance(data, 'bank'), 2000);
  assert.equal(walletBalance(data, 'cash'), 500);
  const [row] = transactionRows(data, data.entries);
  assert.equal(row.destination, 'Bank');
  assert.equal(row.note, '0,75 gram · Harga jual dicatat terpisah');
  assert.equal(goldWithdrawalNote(data.entries[0], ''), withdrawal.note);
});
