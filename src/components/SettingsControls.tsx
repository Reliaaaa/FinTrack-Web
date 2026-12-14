import { useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { expenseCategories, incomeCategories, categoryColors, monthKey, type FinanceData } from '@/lib/finance';
import { ConfirmationDialog } from './ConfirmationDialog';
import { MotionButton } from './MotionButton';

const builtInCategories = new Set([...expenseCategories, ...incomeCategories]);

export function SettingSwitch({ label, hint, icon, checked, onChange }: {
  label: string;
  hint: string;
  icon: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="setting-toggle">
      <div>{icon}<span><strong>{label}</strong><small>{hint}</small></span></div>
      <label className="setting-switch-control">
        <span className="setting-switch-state" aria-hidden="true">{checked ? 'Aktif' : 'Nonaktif'}</span>
        <input className="setting-switch-input" type="checkbox" aria-label={label} checked={checked}
          onChange={event => onChange(event.target.checked)} />
        <span className="setting-switch-track" aria-hidden="true"><span className="setting-switch-thumb" /></span>
      </label>
    </div>
  );
}

export function CategorySettings({ data, saving, conflict, commit }: {
  data: FinanceData;
  saving: boolean;
  conflict: boolean;
  commit: (next: FinanceData, message: string, transactionSaved?: boolean, pendingConflictIsSuccess?: boolean) => Promise<boolean>;
}) {
  const [name, setName] = useState('');
  const [candidate, setCandidate] = useState('');
  const [error, setError] = useState('');
  const used = new Set([...data.entries.map(entry => entry.category), ...data.recurring.map(item => item.category)]);
  const available = [...new Set([...builtInCategories, ...data.budgets.map(budget => budget.category), ...used])];
  const candidateBudgets = data.budgets.filter(budget => budget.category === candidate).length;
  const normalizedCandidate = candidate.toLocaleLowerCase('id');
  const candidateInUse = [...used].some(category => category.toLocaleLowerCase('id') === normalizedCandidate);

  return (
    <section className="card padded-card">
      <div className="section-heading"><div><h2>Kategori</h2><p>Kategori khusus untuk pencatatan Anda</p></div></div>
      <ul className="settings-category-list">
        {available.map(category => {
          const builtIn = builtInCategories.has(category);
          return <li key={category}>
            <i aria-hidden="true" style={{ background: categoryColors[category] || '#94a3b8' }} />
            <span>{category}</span>
            {builtIn ? <small>Bawaan</small>
              : <MotionButton type="button" className="icon-button delete" aria-label={`Hapus kategori ${category}`}
                title={`Hapus kategori ${category}`} disabled={saving || conflict}
                onClick={() => { setError(''); setCandidate(category); }}><Trash2 size={16} aria-hidden="true" /></MotionButton>}
          </li>;
        })}
      </ul>
      <form className="settings-form inline" onSubmit={async event => {
        event.preventDefault();
        if (saving || conflict) return;
        const category = name.trim();
        if (!category) return;
        if (available.some(item => item.toLocaleLowerCase('id') === category.toLocaleLowerCase('id'))) {
          setError(`Kategori “${category}” sudah ada.`);
          return;
        }
        setError('');
        if (await commit({ ...data, budgets: [...data.budgets, {
          id: crypto.randomUUID(), category, limit: 1_000_000, period: monthKey(new Date()),
        }] }, 'Kategori dan anggaran dibuat', false, false)) setName('');
      }}>
        <label>Kategori baru<input value={name} onChange={event => { setName(event.target.value); setError(''); }} required
          placeholder="Nama kategori" maxLength={40} /></label>
        <MotionButton className="button button-outline" type="submit" disabled={saving || conflict}>Tambah</MotionButton>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
      {candidate && <ConfirmationDialog title={`Hapus kategori “${candidate}”?`}
        description={candidateInUse
          ? 'Kategori masih digunakan dalam transaksi atau jadwal berulang. Ubah penggunaan kategori sebelum menghapusnya.'
          : `Tindakan ini menghapus kategori dan ${candidateBudgets} anggaran terkait. Transaksi dan jadwal tidak berubah.`}
        actionLabel="Hapus kategori" confirmDisabled={candidateInUse || saving || conflict} pendingLabel="Menghapus…" onClose={() => setCandidate('')}
        onConfirm={async () => {
          if (candidateInUse) return `Kategori “${candidate}” masih digunakan dalam transaksi atau jadwal berulang.`;
          if (saving || conflict) return 'Selesaikan penyimpanan sebelumnya terlebih dahulu.';
          if (!await commit({ ...data, budgets: data.budgets.filter(budget => budget.category !== candidate) },
            `Kategori “${candidate}” dihapus`, false, false)) return `Kategori “${candidate}” belum berhasil dihapus.`;
        }} />}
    </section>
  );
}
