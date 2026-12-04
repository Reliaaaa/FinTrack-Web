export function rupiah(amount: number, signed = false): string {
  const text = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Math.abs(amount));
  return signed ? `${amount >= 0 ? '+' : '-'}${text}` : amount < 0 ? `-${text}` : text;
}

export function formatAmountInput(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function normalizeGramInput(value: string): string {
  const cleaned = value.replace(/\./g, ',').replace(/[^\d,]/g, '');
  const separator = cleaned.indexOf(',');
  if (separator < 0) return cleaned;
  const whole = cleaned.slice(0, separator) || '0';
  const fraction = cleaned.slice(separator + 1).replace(/,/g, '').slice(0, 6);
  return `${whole},${fraction}`;
}

export function parseGramInput(value: string): number {
  return Number(value.replace(',', '.'));
}

export function formatGramInput(value: number): string {
  return Number.isFinite(value) && value > 0 ? value.toLocaleString('id-ID', { useGrouping: false, maximumFractionDigits: 6 }) : '';
}

export function goldGrams(value: number): string {
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: 6 })} gram`;
}

export function compact(amount: number): string {
  if (Math.abs(amount) >= 1_000_000) return `Rp ${(amount / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} jt`;
  if (Math.abs(amount) >= 1_000) return `Rp ${(amount / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 0 })} rb`;
  return rupiah(amount);
}

const axisNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 });

export function rupiahAxisTick(amount: number): string {
  const magnitude = Math.abs(amount);
  if (magnitude >= 1_000_000) return `${axisNumber.format(amount / 1_000_000)} jt`;
  if (magnitude >= 1_000) return `${axisNumber.format(amount / 1_000)} rb`;
  return axisNumber.format(amount);
}

export function dateLabel(value: string): string {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

export function monthLabel(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(date);
}
