import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { transactionRows, transactionTotals } from '@/lib/export';
import { dateLabel, monthLabel, rupiah } from '@/lib/format';
import { monthKey, monthRange, type Entry, type FinanceData } from '@/lib/finance';
import { byCategoryForDateRange, cashflowForDateRange, type ReportDateRange } from '@/lib/metrics';

export function PrintReport({ data, entries, period, range }: { data: FinanceData; entries: readonly Entry[]; period: Date; range?: ReportDateRange }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const prepare = () => flushSync(() => setPrinting(true));
    const finish = () => setPrinting(false);
    window.addEventListener('beforeprint', prepare);
    window.addEventListener('afterprint', finish);
    return () => {
      window.removeEventListener('beforeprint', prepare);
      window.removeEventListener('afterprint', finish);
    };
  }, []);

  if (!printing) return null;

  const rows = transactionRows(data, entries);
  const totals = transactionTotals(entries);
  const reportPeriod = range
    ? dateLabel(range.startDate) + ' – ' + dateLabel(range.endDate)
    : monthLabel(period);
  const month = monthRange(monthKey(period));
  const start = range?.startDate ?? month.start;
  const end = range?.endDate ?? month.end;
  const reportData = { ...data, entries: [...entries] };
  const categories = byCategoryForDateRange(reportData, start, end).slice(0, 5);
  const cashflow = cashflowForDateRange(reportData, start, end);
  const chartMax = Math.max(1, ...cashflow.map(point => Math.max(point.pemasukan, point.pengeluaran)));
  const labelInterval = Math.ceil(cashflow.length / 6);
  return (
    <article className="print-report">
      <header className="print-report-header">
        <span className="print-report-brand">FinTrack</span>
        <h1>{range ? 'Laporan Keuangan' : 'Laporan Keuangan Bulanan'}</h1>
        <p>{reportPeriod} · {rows.length} transaksi · IDR</p>
      </header>
      <section className="print-balance">
        <span>Arus kas bersih</span>
        <strong>{rupiah(totals.net)}</strong>
        <small>Pemasukan dikurangi pengeluaran</small>
      </section>
      <dl className="print-report-totals">
        <div><dt>Pemasukan</dt><dd>{rupiah(totals.income)}</dd></div>
        <div><dt>Pengeluaran</dt><dd>{rupiah(totals.expense)}</dd></div>
      </dl>
      <div className="print-insights">
        <section className="print-panel">
          <h2>Pergerakan arus kas</h2>
          {totals.income > 0 || totals.expense > 0 ? <>
            <div className="print-legend"><span>Pemasukan</span><span>Pengeluaran</span></div>
            <div className="print-chart" role="img" aria-label="Grafik batang pemasukan dan pengeluaran selama periode laporan">
              {cashflow.map((point, index) => <div key={index}>
                <i style={{ height: `${100 * point.pemasukan / chartMax}%` }} />
                <i style={{ height: `${100 * point.pengeluaran / chartMax}%` }} />
              </div>)}
            </div>
            <div className="print-chart-labels">{cashflow.filter((_, index) => index % labelInterval === 0).map((point, index) => <small key={index}>{point.name}</small>)}</div>
          </> : <p>Belum ada arus kas pada periode ini.</p>}
        </section>
        <section className="print-panel">
          <h2>Pengeluaran per kategori</h2>
          {categories.length ? <ul className="print-categories">
            {categories.map(({ name, value }) => <li key={name}>
              <span>{name}</span><strong>{rupiah(value)}</strong>
              <div aria-hidden="true"><i style={{ width: `${totals.expense ? 100 * value / totals.expense : 0}%` }} /></div>
            </li>)}
          </ul> : <p>Belum ada pengeluaran pada periode ini.</p>}
        </section>
      </div>
      <h2>Rincian transaksi</h2>
      <p className="print-report-note">Transfer antardompet sebesar {rupiah(totals.transfer)} tercatat di tabel dan tidak masuk arus kas bersih.</p>
      {rows.length ? (
        <table>
          <colgroup>
            <col className="print-date" /><col /><col className="print-wallet" /><col className="print-amount" />
          </colgroup>
          <thead><tr><th scope="col">Tanggal</th><th scope="col">Transaksi</th><th scope="col">Dompet</th><th scope="col">Nominal</th></tr></thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <td>{dateLabel(row.date)}</td>
                <td><strong>{row.title}</strong><small>{row.type} · {row.category}</small>{row.note && <small className="print-report-entry-note">{row.note}</small>}</td>
                <td>{row.source || '—'}{row.destination && <small>Ke {row.destination}</small>}</td>
                <td className={`print-report-${row.kind}`}>{row.grams && row.amount === 0 ? row.grams : rupiah(row.kind === 'expense' ? -row.amount : row.amount, row.kind === 'income')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="print-report-empty">Belum ada transaksi pada periode ini.</p>}
      <footer>FinTrack · Laporan transaksi pribadi</footer>
    </article>
  );
}
