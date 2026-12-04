import { z } from 'zod';
import { MONTHLY_BUDGET_REPEAT_MARKER, countDays, isBudgetMonth, isFundingWallet } from '../lib/finance';
const name = z.string().trim().min(1).max(100);
const amount = z.number().finite().nonnegative().max(1_000_000_000_000);
const id = z.string().min(1).max(100);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
const wallet = z.object({ id, name, type: z.enum(['bank', 'ewallet', 'cash', 'credit', 'investment']), openingBalance: amount, color: z.string().regex(/^#[0-9a-fA-F]{6}$/), archived: z.boolean().optional(), goal: amount.positive().optional(), investmentAsset: z.enum(['money', 'gold']).optional(), preferredWalletId: id.optional() });
const entry = z.object({ id, type: z.enum(['income', 'expense', 'transfer']), amount, walletId: id, targetWalletId: id.optional(), category: name, title: name, note: z.string().max(500).optional(), date, receipt: z.string().max(1_500_000).refine(v => !v || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)).optional(), investmentGrams: z.number().positive().max(1_000_000_000).refine(value => Number.isSafeInteger(Math.round(value * 1_000_000))).optional(), investmentCostBasis: amount.positive().int().optional(), goldMovement: z.enum(['deposit', 'withdrawal']).optional(), goldSourceWalletId: id.optional() });
const budget = z.object({
  id,
  title: name.optional(),
  category: name,
  limit: amount.positive(),
  period: z.string().refine(isBudgetMonth).optional(),
  startDate: date.optional(),
  endDate: date.optional(),
  repeatEveryDays: z.literal(MONTHLY_BUDGET_REPEAT_MARKER).optional(),
}).refine(value => {
  if (value.repeatEveryDays) return Boolean(value.startDate && !value.endDate && !value.period);
  return Boolean(value.startDate) === Boolean(value.endDate)
    && (!value.startDate || !value.endDate || (value.startDate <= value.endDate && countDays(value.startDate, value.endDate) <= 366));
}, { message: 'Rentang tanggal anggaran tidak valid' });
const recurring = z.object({ id, title: name, type: z.enum(['income', 'expense']), amount: amount.positive(), walletId: id, category: name, frequency: z.enum(['weekly', 'monthly', 'yearly']), nextDate: date, anchorDay: z.number().int().min(1).max(31).optional(), active: z.boolean() });
export const financeSchema = z.object({ wallets: z.array(wallet).max(100), entries: z.array(entry).max(10000), budgets: z.array(budget).max(200), recurring: z.array(recurring).max(500), name: z.string().trim().min(1).max(60) }).superRefine((data, ctx) => {
  const wallets = new Map(data.wallets.map(w => [w.id, w]));
  const investments = new Map(data.wallets.filter(w => w.type === 'investment').map(w => [w.id, 0]));
  const goldHoldings = new Map(data.wallets.filter(w => w.type === 'investment' && w.investmentAsset === 'gold').map(w => [w.id, 0]));
  for (const [index, item] of data.entries.entries()) {
    const source = wallets.get(item.walletId);
    const target = item.targetWalletId ? wallets.get(item.targetWalletId) : undefined;
    const sourceIsGold = source?.type === 'investment' && source.investmentAsset === 'gold';
    const targetIsGold = target?.type === 'investment' && target.investmentAsset === 'gold';
    if (item.goldMovement) {
      const funding = item.goldSourceWalletId ? wallets.get(item.goldSourceWalletId) : undefined;
      const weight = item.investmentGrams ?? 0;
      if (item.type !== 'transfer' || !sourceIsGold || item.amount !== 0 || item.targetWalletId || item.investmentCostBasis !== undefined || weight < 0.000001 || Number(weight.toFixed(6)) !== weight ||
          (item.goldSourceWalletId && (item.goldMovement !== 'deposit' || !funding || !isFundingWallet(funding)))) {
        ctx.addIssue({ code: 'custom', message: 'Catatan emas dalam gram tidak valid', path: ['entries', index] });
        continue;
      }
      goldHoldings.set(source.id, (goldHoldings.get(source.id) ?? 0) + (item.goldMovement === 'deposit' ? weight : -weight));
      continue;
    }
    if (item.amount <= 0 || item.goldSourceWalletId !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'Nominal atau sumber transaksi tidak valid', path: ['entries', index] });
    }
    if (!source || (item.type === 'transfer' && (!target || source.id === target.id))) {
      ctx.addIssue({ code: 'custom', message: 'Dompet transaksi tidak valid', path: ['entries', index] });
      continue;
    }
    if ((source.type === 'investment' || (item.type === 'transfer' && target?.type === 'investment')) && !Number.isInteger(item.amount)) {
      ctx.addIssue({ code: 'custom', message: 'Nominal transfer simpanan harus dalam rupiah utuh', path: ['entries', index, 'amount'] });
    }
    if (sourceIsGold || targetIsGold) {
      if (item.type !== 'transfer' || item.investmentGrams === undefined) {
        ctx.addIssue({ code: 'custom', message: 'Transfer tabungan emas harus mencatat berat dalam gram', path: ['entries', index, 'investmentGrams'] });
      }
    } else if (item.investmentGrams !== undefined || item.investmentCostBasis !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'Data berat emas hanya berlaku untuk transfer tabungan emas', path: ['entries', index] });
    }
    if (item.investmentCostBasis !== undefined && !sourceIsGold) {
      ctx.addIssue({ code: 'custom', message: 'Modal emas hanya berlaku untuk penarikan dari tabungan emas', path: ['entries', index, 'investmentCostBasis'] });
    }
    if (source.type === 'investment') {
      if (item.type !== 'transfer' || !target || !isFundingWallet(target)) {
        ctx.addIssue({ code: 'custom', message: 'Tujuan penarikan simpanan tidak valid', path: ['entries', index] });
        continue;
      }
      investments.set(source.id, (investments.get(source.id) ?? 0) - (sourceIsGold ? item.investmentCostBasis ?? item.amount : item.amount));
      if (sourceIsGold && item.investmentGrams !== undefined) goldHoldings.set(source.id, (goldHoldings.get(source.id) ?? 0) - item.investmentGrams);
    }
    if (item.type === 'transfer' && target?.type === 'investment') {
      if (!isFundingWallet(source)) {
        ctx.addIssue({ code: 'custom', message: 'Asal setoran simpanan tidak valid', path: ['entries', index] });
        continue;
      }
      investments.set(target.id, (investments.get(target.id) ?? 0) + item.amount);
      if (targetIsGold && item.investmentGrams !== undefined) goldHoldings.set(target.id, (goldHoldings.get(target.id) ?? 0) + item.investmentGrams);
    }
  }
  for (const [index, w] of data.wallets.entries()) {
    if (w.type === 'investment' && (w.openingBalance !== 0 || (investments.get(w.id) ?? 0) < 0)) {
      ctx.addIssue({ code: 'custom', message: 'Saldo simpanan tidak valid', path: ['wallets', index] });
    }
    if (w.type === 'investment' && Math.round((goldHoldings.get(w.id) ?? 0) * 1_000_000) < 0) {
      ctx.addIssue({ code: 'custom', message: 'Berat emas tidak boleh kurang dari nol', path: ['wallets', index] });
    }
    if (w.type !== 'investment' && (w.investmentAsset !== undefined || w.preferredWalletId !== undefined)) {
      ctx.addIssue({ code: 'custom', message: 'Pengaturan aset hanya berlaku untuk simpanan', path: ['wallets', index] });
    }
    if (w.type === 'investment' && w.preferredWalletId) {
      const preferred = wallets.get(w.preferredWalletId);
      if (!preferred || !['bank', 'ewallet'].includes(preferred.type)) {
        ctx.addIssue({ code: 'custom', message: 'Dompet pilihan untuk simpanan harus rekening bank atau e-wallet', path: ['wallets', index, 'preferredWalletId'] });
      }
    }
    if (w.goal !== undefined && w.type !== 'investment') {
      ctx.addIssue({ code: 'custom', message: 'Goal hanya berlaku untuk simpanan', path: ['wallets', index, 'goal'] });
    }
  }
  for (const [index, item] of data.recurring.entries()) {
    const wallet = wallets.get(item.walletId);
    if (!wallet || wallet.type === 'investment') ctx.addIssue({ code: 'custom', message: 'Dompet jadwal tidak valid', path: ['recurring', index] });
  }
  for (const key of ['wallets', 'entries', 'budgets', 'recurring'] as const) if (new Set(data[key].map(item => item.id)).size !== data[key].length) ctx.addIssue({ code: 'custom', message: `ID ${key} duplikat`, path: [key] });
});
