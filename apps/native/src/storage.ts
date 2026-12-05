import { invoke, isTauri } from '@tauri-apps/api/core';
import { financeSchema } from '../../../src/server/validation';
import { newFinanceData, type FinanceData } from '../../../src/lib/finance';
import { fetchGoldQuote } from '../../../src/lib/gold';

type Snapshot = { revision: number; data: FinanceData };
const previewKey = 'fintrack-windows-preview';

export async function load(): Promise<Snapshot> {
  const saved = isTauri()
    ? await invoke<Snapshot | null>('load_finances')
    : JSON.parse(localStorage.getItem(previewKey) ?? 'null') as Snapshot | null;
  if (!saved) return { revision: 0, data: newFinanceData('FinTrack') };
  const parsed = financeSchema.safeParse(saved.data);
  if (!parsed.success || !Number.isSafeInteger(saved.revision) || saved.revision < 1) {
    throw new Error('Data tersimpan tidak dapat dibaca.');
  }
  return { ...saved, data: parsed.data };
}

export async function save(revision: number, data: FinanceData): Promise<Snapshot> {
  const parsed = financeSchema.safeParse(data);
  if (!parsed.success) throw new Error('Periksa nilai, tanggal, dan dompet yang dipilih.');
  if (isTauri()) {
    const updated = await invoke<number>('save_finances', { revision, data: parsed.data });
    return { revision: updated, data: parsed.data };
  }
  if ((await load()).revision !== revision) throw new Error('Data sudah berubah. Muat ulang sebelum menyimpan.');
  const snapshot = { revision: revision + 1, data: parsed.data };
  localStorage.setItem(previewKey, JSON.stringify(snapshot));
  return snapshot;
}

export type { Snapshot };

let revision: number | undefined;

export const nativeFinance = {
  async load() {
    const snapshot = await load();
    revision = snapshot.revision;
    return snapshot.data;
  },
  async save(data: FinanceData) {
    if (revision === undefined) throw new Error('Muat data FinTrack sebelum menyimpan.');
    const snapshot = await save(revision, data);
    revision = snapshot.revision;
  },
  goldQuote() {
    if (!isTauri()) return fetchGoldQuote();
    return fetchGoldQuote(async () => {
      const result = await invoke<{ status: number; body: string }>('load_live_gold').catch(() => {
        throw new Error('Harga emas terbaru memerlukan koneksi internet.');
      });
      return new Response(result.body, { status: result.status });
    });
  },
  async openAccount() {
    if (isTauri()) await invoke('open_web_account');
    else window.open('https://fintrack-web671.vercel.app/login', '_blank', 'noopener,noreferrer');
  },
};
