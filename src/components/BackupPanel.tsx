'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileJson, ShieldCheck, Upload, X } from 'lucide-react';
import type { FinanceData } from '@/lib/finance';
import { download } from '@/lib/export';
import { createFinanceBackup, parseFinanceBackup, type FinanceBackup } from '@/lib/backup';
import { MotionButton } from './MotionButton';

type BackupPanelProps = {
  data: FinanceData;
  theme: 'light' | 'dark';
  disabled?: boolean;
  onRestore: (data: FinanceData, theme: 'light' | 'dark') => Promise<boolean>;
};

const formatCount = (value: number) => new Intl.NumberFormat('id-ID').format(value);
const dateStamp = () => new Date().toISOString().slice(0, 10);

export function BackupPanel({ data, theme, disabled = false, onRestore }: BackupPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<FinanceBackup | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const downloadBackup = () => {
    const backup = createFinanceBackup(data, theme);
    download(
      new Blob([JSON.stringify(backup)], { type: 'application/json;charset=utf-8' }),
      `fintrack-backup-${dateStamp()}.json`,
    );
  };

  const selectBackup = async (file?: File) => {
    setPending(null);
    setError('');
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Ukuran file backup maksimal 10 MB.');
      return;
    }

    setReading(true);
    try {
      const content: unknown = JSON.parse(await file.text());
      const parsed = parseFinanceBackup(content);
      if (!parsed.success) {
        setError('File tidak valid, berisi data yang rusak, atau menggunakan versi backup yang belum didukung.');
        return;
      }
      setPending(parsed.data);
    } catch {
      setError('File tidak dapat dibaca. Pastikan file merupakan JSON backup FinTrack yang utuh.');
    } finally {
      setReading(false);
    }
  };

  const restore = async () => {
    if (!pending || disabled || restoring) return;
    const confirmed = window.confirm(
      'Pulihkan backup ini? Seluruh data keuangan saat ini akan digantikan. FinTrack akan mengunduh salinan data saat ini sebelum pemulihan.',
    );
    if (!confirmed) return;

    setRestoring(true);
    setError('');
    try {
      const safetyCopy = createFinanceBackup(data, theme);
      download(
        new Blob([JSON.stringify(safetyCopy)], { type: 'application/json;charset=utf-8' }),
        `fintrack-backup-sebelum-restore-${dateStamp()}.json`,
      );
      const restored = await onRestore(pending.data, pending.theme);
      if (restored) {
        setPending(null);
        if (fileInput.current) fileInput.current.value = '';
      }
    } catch {
      setError('Pemulihan belum berhasil. Data saat ini tidak diganti; coba lagi setelah memeriksa koneksi.');
    } finally {
      setRestoring(false);
    }
  };

  const exportedLabel = pending
    ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(pending.exportedAt))
    : '';
  const receipts = pending?.data.entries.filter(entry => Boolean(entry.receipt)).length ?? 0;

  return (
    <section className="backup-panel" aria-label="Backup dan pemulihan">
      <div className="backup-panel-intro">
        <span className="backup-panel-icon"><ShieldCheck size={20} aria-hidden="true" /></span>
        <p>Cadangkan seluruh dompet, transaksi, anggaran, tagihan berulang, simpanan, dan foto struk dalam satu file JSON.</p>
      </div>

      <div className="backup-actions">
        <MotionButton type="button" className="button button-outline" onClick={downloadBackup} disabled={disabled}>
          <Download size={16} aria-hidden="true" /> Download Backup
        </MotionButton>
        <MotionButton type="button" className="button button-outline" onClick={() => fileInput.current?.click()} disabled={disabled || reading || restoring}>
          <Upload size={16} aria-hidden="true" /> {reading ? 'Memeriksa file…' : 'Pilih File Backup'}
        </MotionButton>
        <input
          ref={fileInput}
          className="backup-file-input"
          type="file"
          accept=".json,application/json"
          aria-label="File backup FinTrack"
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            void selectBackup(file);
            event.currentTarget.value = '';
          }}
        />
      </div>

      {pending && (
        <div className="backup-preview" aria-live="polite">
          <div className="backup-preview-heading">
            <CheckCircle2 size={18} aria-hidden="true" />
            <div><strong>File backup valid</strong><span>Dibuat {exportedLabel} · Tema {pending.theme === 'dark' ? 'gelap' : 'terang'}</span></div>
          </div>
          <div className="backup-counts">
            <div><strong>{formatCount(pending.data.wallets.length)}</strong><span>Dompet & simpanan</span></div>
            <div><strong>{formatCount(pending.data.entries.length)}</strong><span>Transaksi</span></div>
            <div><strong>{formatCount(pending.data.budgets.length)}</strong><span>Anggaran</span></div>
            <div><strong>{formatCount(pending.data.recurring.length)}</strong><span>Jadwal berulang</span></div>
            <div><strong>{formatCount(receipts)}</strong><span>Foto struk</span></div>
          </div>
          {disabled && <p className="backup-warning"><AlertTriangle size={15} /> Selesaikan penyimpanan atau konflik data sebelum memulihkan backup.</p>}
          <div className="backup-preview-actions">
            <MotionButton type="button" className="button button-dark" onClick={() => void restore()} disabled={disabled || restoring}>
              <FileJson size={16} aria-hidden="true" /> {restoring ? 'Memulihkan…' : 'Pulihkan Backup'}
            </MotionButton>
            <MotionButton type="button" className="button button-outline" onClick={() => { setPending(null); setError(''); }} disabled={restoring}>
              <X size={15} aria-hidden="true" /> Batalkan
            </MotionButton>
          </div>
        </div>
      )}

      {error && <p className="backup-error" role="alert"><AlertTriangle size={15} /> {error}</p>}
      <p className="backup-security-note">Backup berisi informasi finansial dan foto struk. Simpan file di tempat privat. Sebelum restore, salinan data saat ini akan diunduh sebagai pengaman.</p>
    </section>
  );
}
