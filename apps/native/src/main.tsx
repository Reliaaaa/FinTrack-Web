import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChartNoAxesCombined, CircleGauge, HardDrive, LayoutDashboard, LogIn, Plus, ReceiptText, Wallet as WalletIcon, X } from 'lucide-react';
import { budgetsForMonth, budgetSpent, expenseCategories, incomeCategories, monthKey, walletBalance, type Budget, type Entry, type EntryType, type FinanceData } from '../../../src/lib/finance';
import { dateLabel, rupiah } from '../../../src/lib/format';
import { metrics } from '../../../src/lib/metrics';
import { load, save, type Snapshot } from './storage';
import { invoke, isTauri } from '@tauri-apps/api/core';
import './style.css';

const navigation = [
  { name: 'Dasbor', icon: LayoutDashboard },
  { name: 'Transaksi', icon: ReceiptText },
  { name: 'Dompet', icon: WalletIcon },
  { name: 'Anggaran', icon: CircleGauge },
] as const;
type Page = typeof navigation[number]['name'];
type Editor = { kind: 'transaction'; entry?: Entry } | { kind: 'wallet' } | { kind: 'budget'; budget?: Budget };
const labels: Record<EntryType, string> = { income: 'Pemasukan', expense: 'Pengeluaran', transfer: 'Transfer' };
const walletTypes = { cash: 'Tunai', bank: 'Bank', ewallet: 'E-wallet', credit: 'Kredit', investment: 'Simpanan' };
const webLogin = 'https://fintrack-web671.vercel.app/login';
const amountLimit = 1_000_000_000_000;
const today = () => {
  const now = new Date();
  return `${monthKey(now)}-${String(now.getDate()).padStart(2, '0')}`;
};

function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [page, setPage] = useState<Page>('Dasbor');
  const [month, setMonth] = useState(monthKey(new Date()));
  const [editor, setEditor] = useState<Editor>();
  const [message, setMessage] = useState('');
  const [openingAccount, setOpeningAccount] = useState(false);
  const editing = useRef(false);

  async function openWebAccount() {
    setOpeningAccount(true);
    setMessage('');
    try {
      if (isTauri()) await invoke('open_web_account');
      else window.open(webLogin, '_blank', 'noopener,noreferrer');
    } catch {
      setMessage('Jendela akun web belum bisa dibuka. Coba lagi.');
    } finally {
      setOpeningAccount(false);
    }
  }

  function reload() {
    setMessage('');
    load().then(setSnapshot, error => setMessage(String(error.message ?? error)));
  }

  useEffect(() => { reload(); }, []);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey && event.key.toLowerCase() === 'n') || !snapshot || editor) return;
      event.preventDefault();
      setEditor({ kind: 'transaction' });
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [editor, snapshot]);

  async function update(data: FinanceData, success: string) {
    if (!snapshot || editing.current) throw new Error('Tunggu hingga perubahan selesai disimpan.');
    editing.current = true;
    try {
      setSnapshot(await save(snapshot.revision, data));
      setEditor(undefined);
      setMessage(success);
    } finally { editing.current = false; }
  }

  if (!snapshot) return <main className="loading" aria-live="polite">
    <h1>FinTrack</h1><p>{message || 'Memuat data keuangan…'}</p>
    {message && <button onClick={reload}>Coba lagi</button>}
  </main>;

  const { data } = snapshot;
  const period = new Date(`${month}-01T12:00:00`);
  const summary = metrics(data, period);
  const entries = [...summary.entries].sort((a, b) => b.date.localeCompare(a.date));
  const budgets = budgetsForMonth(data, period);
  const openEntry = (entry?: Entry) => setEditor({ kind: 'transaction', entry });

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span><ChartNoAxesCombined size={21} /></span><div>FinTrack<small>Windows</small></div></div>
      <nav aria-label="Navigasi utama">
        {navigation.map(({ name, icon: Icon }) => <button key={name} aria-current={page === name ? 'page' : undefined} onClick={() => setPage(name)}><Icon size={19} />{name}</button>)}
      </nav>
      <div className="sidebar-footer">
        <button className="account-button" onClick={openWebAccount} disabled={openingAccount}><LogIn size={18} />{openingAccount ? 'Membuka akun…' : 'Masuk ke akun web'}</button>
        <div className="device"><HardDrive size={17} /><div><strong>Mode lokal</strong><small>Catatan di sini tersimpan terpisah dari akun web.</small></div></div>
      </div>
    </aside>
    <main className="workspace">
      <header className="toolbar">
        <label>Bulan<input type="month" value={month} onChange={event => { if (event.target.value) setMonth(event.target.value); }} /></label>
        <button className="primary" onClick={() => openEntry()} aria-keyshortcuts="Control+n"><Plus size={19} /> Catat transaksi</button>
      </header>
      <div className="content">
        <h1>{page}</h1>
        {page === 'Dasbor' && <>
          <div className="summary">
            <Stat label="Total saldo" value={summary.balance} icon={<WalletIcon size={19} />} />
            <Stat label="Pemasukan" value={summary.income} icon={<ArrowDownLeft size={19} />} />
            <Stat label="Pengeluaran" value={summary.expense} icon={<ArrowUpRight size={19} />} />
          </div>
          <div className="dashboard-grid">
            <section className="panel"><div className="section-title"><h2>Transaksi terbaru</h2><button className="quiet" onClick={() => setPage('Transaksi')}>Lihat transaksi</button></div>
              <EntryList data={data} entries={entries.slice(0, 5)} open={openEntry} />
            </section>
            <section className="panel"><div className="section-title"><h2>Anggaran</h2><button className="quiet" onClick={() => setPage('Anggaran')}>Lihat anggaran</button></div>
              {!budgets.length && <p className="empty">Belum ada anggaran pada periode ini.</p>}
              {budgets.slice(0, 4).map(({ budget, range }) => <BudgetProgress key={budget.id} budget={budget} spent={budgetSpent(data, budget, range)} />)}
            </section>
          </div>
        </>}
        {page === 'Transaksi' && <section className="panel"><div className="section-title"><h2>Riwayat transaksi</h2><span>{entries.length} transaksi</span></div><EntryList data={data} entries={entries} open={openEntry} /></section>}
        {page === 'Dompet' && <section className="panel"><div className="section-title"><h2>Saldo dompet</h2><button onClick={() => setEditor({ kind: 'wallet' })}><Plus size={17} /> Tambah dompet</button></div>
          <ul className="ledger">{data.wallets.map(wallet => <li key={wallet.id}><span className="row-icon"><WalletIcon size={18} /></span><span><strong>{wallet.name}</strong><small>{walletTypes[wallet.type]}</small></span><strong className="amount">{rupiah(walletBalance(data, wallet.id))}</strong></li>)}</ul>
        </section>}
        {page === 'Anggaran' && <section className="panel"><div className="section-title"><h2>Batas pengeluaran</h2><button onClick={() => setEditor({ kind: 'budget' })}><Plus size={17} /> Buat anggaran</button></div>
          {!budgets.length && <p className="empty">Belum ada anggaran pada periode ini.</p>}
          {budgets.map(({ budget, range }) => <div className="budget-row" key={budget.id}><BudgetProgress budget={budget} spent={budgetSpent(data, budget, range)} /><button className="quiet" onClick={() => setEditor({ kind: 'budget', budget })} aria-label={`Ubah ${budget.category}`}>Ubah</button></div>)}
        </section>}
        <p role="status" className="message">{message}</p>
      </div>
    </main>
    {editor && <EditorDialog editor={editor} data={data} month={month} update={update} close={() => setEditor(undefined)} reload={reload} />}
  </div>;
}

function Stat({ label, value, icon }: { label: string; value: number; icon: ReactNode }) {
  return <section className="panel stat"><span className="row-icon">{icon}</span><p>{label}</p><strong>{rupiah(value)}</strong></section>;
}

function EntryList({ data, entries, open }: { data: FinanceData; entries: Entry[]; open: (entry: Entry) => void }) {
  if (!entries.length) return <p className="empty">Belum ada transaksi pada periode ini.</p>;
  return <ul className="ledger">{entries.map(entry => {
    const Icon = entry.type === 'income' ? ArrowDownLeft : entry.type === 'expense' ? ArrowUpRight : ArrowLeftRight;
    return <li key={entry.id}><span className={`row-icon ${entry.type}`}><Icon size={18} /></span>
      <span><strong>{entry.title}</strong><small>{dateLabel(entry.date)} · {data.wallets.find(wallet => wallet.id === entry.walletId)?.name}</small></span>
      <strong className={`amount ${entry.type}`}>{entry.type === 'transfer' ? rupiah(entry.amount) : rupiah(entry.type === 'expense' ? -entry.amount : entry.amount, true)}</strong>
      <button className="quiet" onClick={() => open(entry)} aria-label={`Ubah ${entry.title}`}>Ubah</button>
    </li>;
  })}</ul>;
}

function BudgetProgress({ budget, spent }: { budget: Budget; spent: number }) {
  return <div className="budget"><strong>{budget.category}</strong><progress aria-label={`Penggunaan anggaran ${budget.category}`} value={Math.min(spent, budget.limit)} max={budget.limit} /><small>{rupiah(spent)} dari {rupiah(budget.limit)}</small></div>;
}

function EditorDialog({ editor, data, month, update, close, reload }: {
  editor: Editor;
  data: FinanceData;
  month: string;
  update: (data: FinanceData, message: string) => Promise<void>;
  close: () => void;
  reload: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const entry = editor.kind === 'transaction' ? editor.entry : undefined;
  const budget = editor.kind === 'budget' ? editor.budget : undefined;
  const [type, setType] = useState<EntryType>(entry?.type ?? 'expense');
  const [source, setSource] = useState(entry?.walletId ?? data.wallets[0]?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const categories = type === 'income' ? incomeCategories : expenseCategories;

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  async function write(next: FinanceData, message: string) {
    setSaving(true);
    setError('');
    try { await update(next, message); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    finally { setSaving(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const amount = Number(field('amount'));
    if (!Number.isSafeInteger(amount) || amount < (editor.kind === 'wallet' ? 0 : 1) || amount > amountLimit) {
      setError('Masukkan nominal rupiah bulat yang valid.');
      return;
    }
    if (editor.kind === 'transaction') {
      const targetWalletId = type === 'transfer' ? field('target') : undefined;
      if (!source || (type === 'transfer' && (!targetWalletId || targetWalletId === source))) {
        setError('Pilih dompet asal dan dompet tujuan yang berbeda.');
        return;
      }
      const next: Entry = { id: entry?.id ?? crypto.randomUUID(), type, title: field('title'), category: type === 'transfer' ? 'Lainnya' : field('category'), amount, walletId: source, targetWalletId, date: field('date') };
      void write({ ...data, entries: entry ? data.entries.map(item => item.id === entry.id ? next : item) : [next, ...data.entries] }, 'Transaksi disimpan.');
    } else if (editor.kind === 'wallet') {
      const type = field('walletType') as 'cash' | 'bank' | 'ewallet';
      void write({ ...data, wallets: [...data.wallets, { id: crypto.randomUUID(), name: field('title'), type, openingBalance: amount, color: '#375534' }] }, 'Dompet ditambahkan.');
    } else {
      const category = field('category');
      if (data.budgets.some(item => item.id !== budget?.id && item.period === month && item.category === category)) {
        setError('Kategori ini sudah memiliki anggaran pada bulan tersebut.');
        return;
      }
      const next = { id: budget?.id ?? crypto.randomUUID(), category, limit: amount, period: month };
      void write({ ...data, budgets: budget ? data.budgets.map(item => item.id === budget.id ? next : item) : [...data.budgets, next] }, 'Anggaran disimpan.');
    }
  }

  return <dialog ref={dialog} aria-labelledby="editor-title" onCancel={event => { event.preventDefault(); if (!saving) close(); }}>
    <form onSubmit={submit}>
      <header><h2 id="editor-title">{editor.kind === 'wallet' ? 'Tambah dompet' : editor.kind === 'budget' ? (budget ? 'Ubah anggaran' : 'Buat anggaran') : entry ? 'Ubah transaksi' : 'Catat transaksi'}</h2><button type="button" className="quiet" onClick={close} disabled={saving} aria-label="Tutup"><X size={20} /></button></header>
      {editor.kind === 'transaction' && <label>Jenis transaksi<select value={type} onChange={event => setType(event.target.value as EntryType)}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
      {editor.kind !== 'budget' && <label>{editor.kind === 'wallet' ? 'Nama dompet' : 'Judul transaksi'}<input name="title" required maxLength={100} defaultValue={entry?.title} /></label>}
      {editor.kind === 'wallet' && <label>Jenis dompet<select name="walletType"><option value="cash">Tunai</option><option value="bank">Bank</option><option value="ewallet">E-wallet</option></select></label>}
      {(editor.kind === 'budget' || (editor.kind === 'transaction' && type !== 'transfer')) && <label>Kategori<select name="category" key={type} defaultValue={budget?.category ?? entry?.category}>{categories.map(category => <option key={category}>{category}</option>)}</select></label>}
      {editor.kind === 'transaction' && <>
        <label>{type === 'transfer' ? 'Dompet asal' : 'Dompet'}<select value={source} onChange={event => setSource(event.target.value)}>{data.wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select></label>
        {type === 'transfer' && <label>Dompet tujuan<select name="target" required defaultValue={entry?.targetWalletId ?? ''}><option value="">Pilih dompet</option>{data.wallets.filter(wallet => wallet.id !== source).map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select></label>}
        <label>Tanggal<input type="date" name="date" required defaultValue={entry?.date ?? (today().startsWith(month) ? today() : `${month}-01`)} /></label>
      </>}
      <label>{editor.kind === 'wallet' ? 'Saldo awal (Rp)' : 'Nominal (Rp)'}<input name="amount" type="number" min={editor.kind === 'wallet' ? 0 : 1} max={amountLimit} step="1" required defaultValue={entry?.amount ?? budget?.limit ?? (editor.kind === 'wallet' ? 0 : undefined)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      {error.startsWith('Data sudah berubah') && <button type="button" onClick={() => { close(); reload(); }}>Muat ulang data</button>}
      <footer>
        {entry && <button type="button" className="danger" disabled={saving} onClick={() => {
          if (!confirmDelete) { setConfirmDelete(true); return; }
          void write({ ...data, entries: data.entries.filter(item => item.id !== entry.id) }, 'Transaksi dihapus.');
        }}>{confirmDelete ? 'Ya, hapus transaksi' : 'Hapus'}</button>}
        <button className="primary" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
      </footer>
    </form>
  </dialog>;
}

createRoot(document.getElementById('root')!).render(<App />);
