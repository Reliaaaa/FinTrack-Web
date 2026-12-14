import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { monthKey, monthRange, type FinanceData } from '@/lib/finance';
import { dateLabel, monthLabel, rupiah } from '@/lib/format';
import { cashflowForDateRange } from '@/lib/metrics';

export function DailyExpenseChart({ period, data }: { period: Date; data: FinanceData }) {
  const periodKey = monthKey(period);
  const { start, end } = monthRange(periodKey);
  const days = useMemo(() => cashflowForDateRange(data, start, end), [data, start, end]);
  const [selected, setSelected] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const peak = Math.max(1, ...days.map(day => day.pengeluaran));
  const monthTotal = days.reduce((sum, day) => sum + day.pengeluaran, 0);
  const dateFor = (index: number) => dateLabel(`${periodKey}-${String(index + 1).padStart(2, '0')}`);

  const moveSelection = (event: KeyboardEvent<HTMLDivElement>) => {
    const { key } = event;
    const previous = key === 'ArrowLeft' ? selected - 1 : selected + 1;
    const index = key === 'Home' ? 0 : key === 'End' ? days.length - 1 : Math.max(0, Math.min(days.length - 1, previous));
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    setSelected(index);
    buttons.current[index]?.focus();
  };

  return <section className="daily-expense-chart" aria-label="Pengeluaran harian">
    <header className="daily-expense-header">
      <div>
        <h3>Pengeluaran Harian</h3>
        <p>{monthLabel(period)}</p>
      </div>
      <div>
        <span>Total bulan ini</span>
        <strong>{rupiah(monthTotal)}</strong>
      </div>
    </header>
    <p className="daily-expense-note">Pilih batang untuk melihat nominal. Geser untuk tanggal lainnya.</p>
    <div className="daily-expense-bars" role="toolbar" aria-label="Pilih tanggal pengeluaran" onKeyDown={moveSelection}>
      {days.map((day, index) => <button
        key={day.name}
        ref={button => { buttons.current[index] = button; }}
        type="button"
        tabIndex={selected === index ? 0 : -1}
        aria-pressed={selected === index}
        aria-label={`${dateFor(index)}: ${rupiah(day.pengeluaran)}`}
        onClick={() => setSelected(index)}
      >
        <span className="daily-expense-slot" aria-hidden="true">
          <span style={{ height: `${day.pengeluaran / peak * 100}%` }} />
        </span>
        <span aria-hidden="true">{index + 1}</span>
      </button>)}
    </div>
    {days[selected] && <output className="daily-expense-detail">
      <span>{dateFor(selected)}</span>
      <strong>{rupiah(days[selected].pengeluaran)}</strong>
    </output>}
  </section>;
}
