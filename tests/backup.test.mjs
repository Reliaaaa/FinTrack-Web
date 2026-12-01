import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFinanceBackup, parseFinanceBackup } from '../src/lib/backup.ts';

const data = {
  name: 'Tester',
  wallets: [{ id: 'cash', name: 'Tunai', type: 'cash', openingBalance: 25000, color: '#10b981' }],
  entries: [],
  budgets: [],
  recurring: [],
};

test('backup menyertakan seluruh snapshot, versi format, waktu, dan tema', () => {
  const backup = createFinanceBackup(data, 'dark', '2026-12-01T10:00:00.000Z');
  assert.deepEqual(backup, {
    format: 'fintrack-web-backup',
    version: 1,
    exportedAt: '2026-12-01T10:00:00.000Z',
    theme: 'dark',
    data,
  });
  const parsed = parseFinanceBackup(backup);
  assert.equal(parsed.success, true);
  if (parsed.success) assert.deepEqual(parsed.data.data, data);
});

test('backup menolak format atau versi yang tidak didukung', () => {
  const backup = createFinanceBackup(data, 'light', '2026-12-01T10:00:00.000Z');
  assert.equal(parseFinanceBackup({ ...backup, version: 2 }).success, false);
  assert.equal(parseFinanceBackup({ ...backup, format: 'other-app' }).success, false);
});

test('backup menolak referensi transaksi ke dompet yang tidak ada', () => {
  const invalid = {
    ...data,
    entries: [{
      id: 'entry-1', type: 'expense', amount: 1000, walletId: 'missing-wallet',
      category: 'Makanan', title: 'Makan siang', date: '2026-12-01',
    }],
  };
  const backup = createFinanceBackup(invalid, 'light', '2026-12-01T10:00:00.000Z');
  assert.equal(parseFinanceBackup(backup).success, false);
});
