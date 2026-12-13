import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetStatus, byCategoryForDateRange, cashflowForDateRange, dateRangeDayCount, dateRangeMonthCount, entriesForDateRange, previousDateRange } from '../src/lib/metrics.ts';

const data = { name: 'Pengguna', wallets: [], budgets: [], recurring: [], entries: [
  { id: 'start', date: '2026-11-01', type: 'income', title: 'Gaji', category: 'Gaji', walletId: 'bank', amount: 100000 },
  { id: 'middle', date: '2026-11-15', type: 'expense', title: 'Makan', category: 'Makanan', walletId: 'cash', amount: 17000 },
  { id: 'transfer', date: '2026-11-20', type: 'transfer', title: 'Pindah', category: 'Transfer', walletId: 'bank', targetWalletId: 'cash', amount: 5000 },
  { id: 'end', date: '2026-11-30', type: 'expense', title: 'Listrik', category: 'Tagihan', walletId: 'cash', amount: 30000 },
  { id: 'outside', date: '2026-12-01', type: 'expense', title: 'Desember', category: 'Makanan', walletId: 'cash', amount: 20000 },
] };

test('rentang inklusif mengecualikan transaksi di luar tanggal', () => {
  assert.deepEqual(entriesForDateRange(data, '2026-11-01', '2026-11-30').map(entry => entry.id), ['start', 'middle', 'transfer', 'end']);
  assert.deepEqual(entriesForDateRange(data, '2026-11-30', '2026-11-01'), []);
  assert.deepEqual(entriesForDateRange(data, '2026-02-30', '2026-03-01'), []);
});

test('kategori hanya menjumlahkan pengeluaran pada periode', () => {
  assert.deepEqual(byCategoryForDateRange(data, '2026-11-01', '2026-11-30'), [{ name: 'Tagihan', value: 30000 }, { name: 'Makanan', value: 17000 }]);
});

test('arus kas harian dan mingguan inklusif serta transfer netral', () => {
  const daily = cashflowForDateRange(data, '2026-11-15', '2026-11-20');
  assert.equal(daily.length, 6);
  assert.equal(daily.reduce((sum, row) => sum + row.pemasukan, 0), 0);
  assert.equal(daily.reduce((sum, row) => sum + row.pengeluaran, 0), 17000);
  const weekly = cashflowForDateRange(data, '2026-11-01', '2027-01-15');
  assert.ok(weekly.length > 1);
  assert.equal(weekly.reduce((sum, row) => sum + row.pemasukan, 0), 100000);
  assert.equal(weekly.reduce((sum, row) => sum + row.pengeluaran, 0), 67000);
});

test('durasi dan periode pembanding mengikuti jumlah hari kalender', () => {
  assert.equal(dateRangeDayCount('2026-11-01', '2026-11-30'), 30);
  assert.equal(dateRangeMonthCount('2026-10-15', '2026-11-14'), 2);
  assert.deepEqual(previousDateRange('2026-11-01', '2026-11-30'), { startDate: '2026-10-02', endDate: '2026-10-31' });
  assert.deepEqual(previousDateRange('invalid', '2026-11-30'), { startDate: '', endDate: '' });
});

test('grafik satu bulan kalender mencakup semua tanggal dan rentang lebih dari tiga bulan memakai poin bulanan', () => {
  assert.equal(cashflowForDateRange(data, '2026-12-01', '2026-12-31').length, 31);
  assert.equal(cashflowForDateRange(data, '2028-02-01', '2028-02-29').length, 29);
  assert.equal(cashflowForDateRange(data, '2026-10-01', '2026-12-31').length, 14);
  assert.equal(cashflowForDateRange(data, '2026-09-01', '2026-12-31').length, 4);
});

test('status anggaran membedakan kurang dari 80%, tepat 100%, dan lebih dari 100% tanpa pembulatan', () => {
  assert.equal(budgetStatus(0, 0).tone, 'none');
  assert.equal(budgetStatus(7999, 10000).tone, 'green');
  assert.equal(budgetStatus(8000, 10000).tone, 'amber');
  assert.equal(budgetStatus(10000, 10000).tone, 'amber');
  assert.equal(budgetStatus(10001, 10000).tone, 'rose');
});
