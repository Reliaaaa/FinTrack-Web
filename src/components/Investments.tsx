import { useId, useMemo, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, PiggyBank, Plus, Wallet as WalletIcon } from 'lucide-react';
import { goldDestinationWalletId, goldHoldingGrams, goldWithdrawalNote, newestTransactions, remainingGoldSources, goalPercent, isDigitalWallet, isFundingWallet, investmentMovement, investmentShare, walletBalance, walletMarketValue, type Entry, type FinanceData, type InvestmentMovement, type Wallet } from '@/lib/finance';
import { dateLabel, formatGramInput, goldGrams, normalizeGramInput, parseGramInput, rupiah } from '@/lib/format';
import type { GoldQuote } from '@/lib/gold';
import { EditorModal } from './EditorModal';
import { MotionButton } from './MotionButton';
import { NumberMotion } from './NumberMotion';
import { MoneyInput } from './MoneyInput';

const depositPercent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });

export function GoalBar({ balance, goal }: { balance: number; goal: number }) {
  const percent = goalPercent(balance, goal);
  const reached = balance >= goal;
  return <>
    <div className="progress-track" role="progressbar" aria-valuenow={Math.min(balance, goal)} aria-valuemin={0} aria-valuemax={goal} aria-label="Progres target simpanan">
      <span style={{ width: `${percent}%` }} />
    </div>
    <div className="progress-label">
      <span>{reached ? 'Target tercapai' : `${percent}% dari target`}</span>
      <span><NumberMotion>{rupiah(balance)}</NumberMotion> / <NumberMotion>{rupiah(goal)}</NumberMotion></span>
    </div>
  </>;
}

type SavingsCardsProps = {
  data: FinanceData;
  onCreate: () => void;
  onRename: (wallet: Wallet) => void;
  onRemove: (wallet: Wallet) => void;
  onTransfer: (movement: InvestmentMovement) => void;
  onAddWallet: () => void;
  goldQuote: GoldQuote | null;
  goldQuoteError: string;
};

export function SavingsCards({ data, onCreate, onRename, onRemove, onTransfer, onAddWallet, goldQuote, goldQuoteError }: SavingsCardsProps) {
  const savings = data.wallets.filter(wallet => wallet.type === 'investment').map(wallet => ({
    wallet,
    balance: walletBalance(data, wallet.id),
    marketValue: walletMarketValue(data, wallet.id, goldQuote?.pricePerGramIdr),
  }));
  const savingsTotal = savings.reduce((total, item) => total + item.marketValue, 0);
  const price = goldQuote?.pricePerGramIdr;
  const missingGoldValuation = !(price && Number.isFinite(price) && price > 0)
    && savings.some(({ wallet }) => wallet.investmentAsset === 'gold' && goldHoldingGrams(data, wallet.id) > 0);
  const netWorth = data.wallets.reduce((total, wallet) => wallet.type === 'investment'
    ? total : total + walletMarketValue(data, wallet.id, price), savingsTotal);
  const share = investmentShare(savingsTotal, netWorth, !missingGoldValuation);
  const hasMoneySavings = savings.some(({ wallet }) => wallet.investmentAsset !== 'gold');
  const fundingWallets = data.wallets.filter(wallet => isDigitalWallet(wallet) && !wallet.archived);
  const canDeposit = fundingWallets.some(wallet => walletBalance(data, wallet.id) > 0);
  const usedSavings = new Set(data.entries.flatMap(entry => [entry.walletId, entry.targetWalletId]));
  const names = new Map(data.wallets.map(wallet => [wallet.id, wallet.name]));

  return <>
    <div className="wallet-summary card">
      <div>
        <span>Total dana tersimpan</span>
        <strong className="lead-finance-value"><NumberMotion>{rupiah(savingsTotal)}</NumberMotion></strong>
        <small>{savings.length} simpanan</small>
        <small>{share === null ? 'Tidak dapat dihitung' : `${depositPercent.format(share)} dari total kekayaan bersih`}</small>
        {missingGoldValuation && <small>Sebagian nilai emas belum dapat dihitung.</small>}
      </div>
      <div className="wallet-summary-icon"><PiggyBank size={28} aria-hidden="true" /></div>
    </div>

    {!savings.length ? (
      <section className="card savings-empty">
        <div className="savings-icon"><PiggyBank size={24} aria-hidden="true" /></div>
        <h2>Belum ada simpanan</h2>
        <p>Buat simpanan untuk dana darurat, biaya sekolah, atau tujuan lain.</p>
        <MotionButton className="button button-dark" onClick={onCreate}><Plus size={17} /> Buat simpanan pertama</MotionButton>
      </section>
    ) : <>
      {hasMoneySavings && !fundingWallets.length && (
        <div className="demo-banner">
          <WalletIcon size={17} aria-hidden="true" />
          <span>Tambahkan dompet bank, e-wallet, atau tunai untuk memindahkan dana.</span>
          <MotionButton onClick={onAddWallet}>Tambah dompet <ArrowRight size={15} /></MotionButton>
        </div>
      )}
      {hasMoneySavings && fundingWallets.length > 0 && !canDeposit && (
        <p className="small-note">Catat pemasukan di dompet untuk mulai menyetor ke simpanan.</p>
      )}
      <div className="wallet-grid">
        {savings.map(({ wallet, balance, marketValue }) => {
          const gold = wallet.investmentAsset === 'gold';
          const grams = gold ? goldHoldingGrams(data, wallet.id) : 0;
          const sources = gold ? remainingGoldSources(data.entries, wallet.id) : [];
          const remainingGrams = sources.reduce((sum, source) => sum + source.grams, 0);
          return <article className="card savings-card" key={wallet.id} aria-label={wallet.name}>
            <div className="savings-card-head">
              <div className="savings-icon"><PiggyBank size={19} aria-hidden="true" /></div>
              <MotionButton className="text-link" onClick={() => onRename(wallet)} aria-label={`Ubah nama ${wallet.name}`}>Ubah</MotionButton>
            </div>
            <div className="savings-balance">
              <h2>{wallet.name}</h2>
              <strong><NumberMotion>{gold ? goldGrams(grams) : rupiah(marketValue)}</NumberMotion></strong>
            </div>
            {gold && <div className="savings-valuation">
              <span>{goldQuote ? <>Estimasi nilai <NumberMotion>{rupiah(marketValue)}</NumberMotion></> : 'Estimasi nilai belum tersedia'}</span>
              <small>{goldQuote ? <><NumberMotion>{rupiah(goldQuote.pricePerGramIdr)}</NumberMotion>/gram{goldQuote.delayedMinutes ? ` · tertunda ${goldQuote.delayedMinutes} menit` : goldQuote.isStale ? ' · harga tertunda' : ''}</> : goldQuoteError || 'Memuat harga emas…'}</small>
              <small>Sumber harga <a href="https://goldprice.dev" target="_blank" rel="noreferrer">goldprice.dev</a></small>
            </div>}
            {gold && remainingGrams > 0 && <div className="savings-valuation">
              <strong>Sumber emas tersisa</strong>
              <dl className="savings-source-list">
                {sources.map(({ sourceId, grams }) => <div key={sourceId}>
                  <dt>{names.get(sourceId) ?? 'Tanpa sumber'}</dt>
                  <dd><NumberMotion>{depositPercent.format(grams / remainingGrams)}</NumberMotion></dd>
                </div>)}
              </dl>
            </div>}
            {wallet.goal ? (gold && !goldQuote ? <p className="small-note">Target <NumberMotion>{rupiah(wallet.goal)}</NumberMotion> · menunggu harga emas</p> : <GoalBar balance={marketValue} goal={wallet.goal} />) : <p className="small-note">Belum ada goal. Ubah simpanan untuk mengatur target.</p>}
            <div className="savings-actions">
              <MotionButton className="button button-dark" disabled={!gold && !canDeposit} onClick={() => onTransfer({ investmentId: wallet.id, direction: 'deposit' })}>
                <ArrowDownLeft size={16} aria-hidden="true" /> Setor
              </MotionButton>
              <MotionButton className="button button-outline" disabled={gold ? grams <= 0 : balance <= 0 || !fundingWallets.length} onClick={() => onTransfer({ investmentId: wallet.id, direction: 'withdrawal' })}>
                <ArrowUpRight size={16} aria-hidden="true" /> Tarik
              </MotionButton>
              {!usedSavings.has(wallet.id) && <MotionButton className="text-link savings-remove" onClick={() => onRemove(wallet)} aria-label={`Hapus ${wallet.name}`}>Hapus</MotionButton>}
            </div>
          </article>;
        })}
      </div>
    </>}
  </>;
}

const historyFilters = [
  { id: 'all', label: 'Semua' },
  { id: 'deposit', label: 'Setoran' },
  { id: 'withdrawal', label: 'Penarikan' },
] as const;
const historyPageSize = 40;

export function InvestmentHistory({ data, onEditEntry, onViewTransactions }: {
  data: FinanceData;
  onEditEntry: (entry: Entry) => void;
  onViewTransactions: () => void;
}) {
  const [filter, setFilter] = useState<(typeof historyFilters)[number]['id']>('all');
  const [limit, setLimit] = useState(historyPageSize);
  const { history, wallets } = useMemo(() => {
    const wallets = new Map(data.wallets.map(wallet => [wallet.id, wallet]));
    const history = newestTransactions(data.entries).flatMap(entry => {
      const source = wallets.get(entry.walletId);
      const target = wallets.get(entry.targetWalletId ?? '');
      const movements: { entry: Entry; wallet: Wallet; direction: InvestmentMovement['direction']; relatedId?: string }[] = [];
      if (entry.goldMovement) {
        if (source?.type === 'investment') movements.push({
          entry, wallet: source, direction: entry.goldMovement,
          relatedId: entry.goldMovement === 'deposit' ? entry.goldSourceWalletId : goldDestinationWalletId(entry),
        });
      } else {
        if (source?.type === 'investment' && (entry.type === 'transfer' || entry.type === 'expense')) {
          movements.push({ entry, wallet: source, direction: 'withdrawal', relatedId: entry.targetWalletId });
        }
        if (target?.type === 'investment' && entry.type === 'transfer') {
          movements.push({ entry, wallet: target, direction: 'deposit', relatedId: entry.walletId });
        }
        if (source?.type === 'investment' && entry.type === 'income') {
          movements.push({ entry, wallet: source, direction: 'deposit' });
        }
      }
      return movements;
    });
    return { history, wallets };
  }, [data.entries, data.wallets]);
  const visible = filter === 'all' ? history : history.filter(movement => movement.direction === filter);

  return <section className="card padded-card savings-history" aria-label="Riwayat Investasi">
    <div className="section-heading">
      <div>
        <div className="segmented" role="group" aria-label="Jenis riwayat investasi">
          {historyFilters.map(option => <MotionButton key={option.id} className={filter === option.id ? 'selected' : undefined}
            aria-pressed={filter === option.id} onClick={() => { setFilter(option.id); setLimit(historyPageSize); }}>
            {option.label}
          </MotionButton>)}
        </div>
        <p className="small-note" aria-live="polite">{visible.length} catatan · Terbaru dulu</p>
      </div>
      {history.length > 0 && <MotionButton className="text-link" onClick={onViewTransactions}>Semua transaksi <ArrowRight size={15} /></MotionButton>}
    </div>
    {visible.length ? <ul className="savings-activity">
      {visible.slice(0, limit).map(({ entry, wallet, direction, relatedId }) => {
        const deposit = direction === 'deposit';
        const Icon = deposit ? ArrowDownLeft : ArrowUpRight;
        const related = relatedId ? wallets.get(relatedId)?.name ?? 'Dompet dihapus' : '';
        const route = !related ? wallet.name : deposit ? `${related} → ${wallet.name}` : `${wallet.name} → ${related}`;
        const gold = wallet.investmentAsset === 'gold' && entry.investmentGrams !== undefined;
        const editable = gold && investmentMovement(data.wallets, entry)?.investmentId === wallet.id;
        return <li key={entry.id + direction}>
          <span className="savings-icon"><Icon size={18} aria-hidden="true" /></span>
          <div className="savings-activity-details">
            <strong>{entry.title}</strong>
            <small>{deposit ? 'Setoran' : 'Penarikan'} · {dateLabel(entry.date)}</small>
            <small>{route}</small>
            {editable && <MotionButton className="text-link" onClick={() => onEditEntry(entry)} aria-label={`Ubah ${entry.title}`}>Ubah</MotionButton>}
          </div>
          <strong className={deposit ? 'green-text' : 'investment-history-withdrawal'}>{deposit ? '+' : '−'}<NumberMotion>{gold ? goldGrams(entry.investmentGrams ?? 0) : rupiah(entry.amount)}</NumberMotion></strong>
        </li>;
      })}
    </ul> : <p className="small-note">{filter === 'all' ? 'Setoran dan penarikan akan muncul di sini.' : 'Belum ada catatan untuk filter ini.'}</p>}
    {visible.length > limit && <MotionButton className="button button-outline investment-history-more" onClick={() => setLimit(value => value + historyPageSize)}>Tampilkan lebih banyak</MotionButton>}
  </section>;
}

type InvestmentTransferDialogProps = {
  movement: InvestmentMovement;
  entry?: Entry;
  data: FinanceData;
  initialDate: string;
  saving: boolean;
  opener?: HTMLElement | null;
  onClose: () => void;
  onSave: (entry: Entry) => void;
  goldQuote: GoldQuote | null;
  goldQuoteError: string;
};

export function InvestmentTransferDialog(props: InvestmentTransferDialogProps) {
  const { data, entry, movement } = props;
  const gold = data.wallets.some(wallet => wallet.id === movement.investmentId && wallet.investmentAsset === 'gold');
  return gold && (!entry || entry.goldMovement || movement.direction === 'deposit')
    ? <GoldMovementDialog {...props} />
    : <LegacyInvestmentTransferDialog {...props} />;
}

function GoldMovementDialog({ movement, entry, data, initialDate, saving, opener, onClose, onSave, goldQuote }: InvestmentTransferDialogProps) {
  const deposit = movement.direction === 'deposit';
  const investment = data.wallets.find(wallet => wallet.id === movement.investmentId);
  const [grams, setGrams] = useState(formatGramInput(entry?.investmentGrams ?? 0));
  const legacyDeposit = deposit && entry && !entry.goldMovement;
  const previousWalletId = deposit ? entry?.goldSourceWalletId ?? '' : goldDestinationWalletId(entry);
  const [walletId, setWalletId] = useState(previousWalletId);
  const [date, setDate] = useState(entry?.date ?? initialDate);
  const [error, setError] = useState('');
  const wallets = data.wallets.filter(wallet => isFundingWallet(wallet) && (!wallet.archived || wallet.id === previousWalletId));
  const weight = parseGramInput(grams);
  const available = goldHoldingGrams(data, movement.investmentId, entry?.id);
  const action = deposit ? 'Setor emas' : 'Tarik emas';

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!Number.isFinite(weight) || weight < 0.000001 || weight > 1_000_000_000) {
      setError('Masukkan berat emas yang valid, maksimal enam angka desimal.');
      return;
    }
    if ((deposit ? available + weight : available - weight) < -0.0000005) {
      setError(deposit ? 'Berat setoran terlalu kecil untuk penarikan yang sudah dicatat.' : `Emas tersedia ${goldGrams(available)}.`);
      return;
    }
    if (legacyDeposit) {
      onSave({ ...entry, investmentGrams: weight, date });
      return;
    }
    const note = deposit ? entry?.note : goldWithdrawalNote(entry, walletId);
    if (note && note.length > 500) {
      setError('Catatan lama terlalu panjang untuk ditambah dompet tujuan. Pilih Tanpa dompet untuk menyimpan catatan lama.');
      return;
    }
    onSave({
      ...entry,
      id: entry?.id ?? crypto.randomUUID(),
      type: 'transfer',
      category: 'Investasi',
      title: entry?.title ?? (deposit ? 'Setoran emas' : 'Penarikan emas'),
      amount: 0,
      walletId: movement.investmentId,
      investmentGrams: weight,
      goldMovement: movement.direction,
      goldSourceWalletId: deposit && walletId ? walletId : undefined,
      note: note || undefined,
      date,
    });
  }

  return <EditorModal title={entry ? (deposit ? 'Ubah setoran emas' : 'Ubah penarikan emas') : action} eyebrow={investment?.name} submitLabel={entry ? 'Simpan perubahan' : action} saving={saving} error={error} opener={opener} onClose={onClose} onSubmit={submit}>
    <label>
      Berat emas (gram)
      <input inputMode="decimal" value={grams} onChange={event => setGrams(normalizeGramInput(event.target.value))} placeholder="0,000000" required autoFocus />
    </label>
    {goldQuote && weight > 0 && weight <= 1_000_000_000 && <p className="savings-available">Estimasi nilai {rupiah(weight * goldQuote.pricePerGramIdr)}</p>}
    {!deposit && <p className="savings-available">Emas tersedia {goldGrams(available)}</p>}
    {legacyDeposit ? <p className="small-note">Sumber {data.wallets.find(wallet => wallet.id === entry.walletId)?.name ?? 'Dompet dihapus'} · Transfer rupiah tetap tercatat.</p> : <label>
      {deposit ? 'Sumber setoran (opsional)' : 'Dompet tujuan (opsional)'}
      <select value={walletId} onChange={event => setWalletId(event.target.value)}>
        <option value="">{deposit ? 'Tanpa sumber' : 'Tanpa dompet'}</option>
        {previousWalletId && !wallets.some(wallet => wallet.id === previousWalletId) && <option value={previousWalletId}>Dompet tidak tersedia</option>}
        {wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}{wallet.archived ? ' (diarsipkan)' : ''}</option>)}
      </select>
      <small className="small-note">{deposit ? 'Sumber' : 'Dompet tujuan'} dicatat di riwayat. Saldo dompet tetap sama.</small>
    </label>}
    <label>Tanggal<input type="date" value={date} onChange={event => setDate(event.target.value)} required /></label>
  </EditorModal>;
}

function LegacyInvestmentTransferDialog({ movement, entry, data, initialDate, saving, opener, onClose, onSave, goldQuote, goldQuoteError }: InvestmentTransferDialogProps) {
  const balanceId = useId();
  const deposit = movement.direction === 'deposit';
  const investment = data.wallets.find(wallet => wallet.id === movement.investmentId);
  const previousWalletId = deposit ? entry?.walletId : entry?.targetWalletId;
  const wallets = data.wallets.filter(wallet => isDigitalWallet(wallet) && (!wallet.archived || wallet.id === previousWalletId));
  const preferredWalletId = investment?.preferredWalletId && wallets.some(wallet => wallet.id === investment.preferredWalletId) ? investment.preferredWalletId : undefined;
  const [walletId, setWalletId] = useState(() => previousWalletId ?? (deposit ? '' : preferredWalletId ?? wallets[0]?.id ?? ''));
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '');
  const [grams, setGrams] = useState(entry?.investmentGrams ? formatGramInput(entry.investmentGrams) : '');
  const [date, setDate] = useState(entry?.date ?? initialDate);
  const [error, setError] = useState('');
  const sourceId = deposit ? walletId : movement.investmentId;
  const targetId = deposit ? movement.investmentId : walletId;
  const gold = investment?.investmentAsset === 'gold';
  const spot = goldQuote?.pricePerGramIdr;
  const available = walletBalance(data, sourceId, entry?.id);
  const action = deposit ? 'Setor dana' : 'Tarik dana';
  const numericAmount = Number(amount) || 0;
  const estimatedGrams = gold && spot && numericAmount > 0 ? Number((numericAmount / spot).toFixed(6)) : 0;
  const gramsValue = grams ? parseGramInput(grams) : estimatedGrams;
  const purchasePricePerGram = gramsValue > 0 && numericAmount > 0 ? Math.round(numericAmount / gramsValue) : 0;
  const quotedAt = goldQuote?.updatedAt ? new Date(goldQuote.updatedAt) : undefined;
  const quotedAtLabel = quotedAt && Number.isFinite(quotedAt.getTime()) ? quotedAt.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '';

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (!wallets.some(wallet => wallet.id === walletId) || !investment) {
      setError('Pilih dompet untuk transfer ini.');
      return;
    }
    if (!Number.isSafeInteger(value) || value <= 0 || value > 1_000_000_000_000) {
      setError('Masukkan nominal antara Rp1 dan Rp1.000.000.000.000.');
      return;
    }
    if (deposit && value > available) {
      setError(deposit ? 'Saldo dompet asal tidak cukup.' : 'Saldo simpanan tidak cukup.');
      return;
    }
    let investmentGrams: number | undefined;
    let investmentCostBasis: number | undefined;
    if (gold) {
      if (!spot || spot <= 0) { setError('Harga emas belum tersedia. Coba lagi sebentar.'); return; }
      investmentGrams = grams ? parseGramInput(grams) : Number((value / spot).toFixed(6));
      if (!Number.isFinite(investmentGrams) || investmentGrams <= 0 || !Number.isSafeInteger(Math.round(investmentGrams * 1_000_000))) { setError('Masukkan berat emas yang valid, maksimal enam angka desimal.'); return; }
      if (deposit && goldHoldingGrams(data, movement.investmentId, entry?.id) + investmentGrams < -0.0000005) {
        setError('Berat setoran terlalu kecil untuk penarikan yang sudah dicatat.');
        return;
      }
      if (!deposit) {
        const heldGrams = goldHoldingGrams(data, movement.investmentId, entry?.id);
        if (investmentGrams > heldGrams + 0.0000005) { setError(`Emas tersedia ${heldGrams.toLocaleString('id-ID', { maximumFractionDigits: 6 })} gram.`); return; }
        const basis = walletBalance(data, movement.investmentId, entry?.id);
        investmentCostBasis = Math.min(basis, Math.round(basis * investmentGrams / heldGrams));
      }
    } else if (!deposit && value > available) {
      setError('Saldo simpanan tidak cukup.'); return;
    }
    if (entry?.targetWalletId && walletBalance(data, entry.targetWalletId, entry.id) +
      (entry.targetWalletId === targetId ? value : 0) < 0) {
      setError('Saldo tujuan sebelumnya tidak cukup untuk mengubah transfer ini.');
      return;
    }
    onSave({
      ...entry,
      id: entry?.id ?? crypto.randomUUID(),
      type: 'transfer',
      title: deposit ? 'Setoran simpanan' : 'Penarikan simpanan',
      category: 'Investasi',
      walletId: sourceId,
      targetWalletId: targetId,
      amount: value,
      date,
      investmentGrams,
      investmentCostBasis,
    });
  }

  return <EditorModal title={entry ? (deposit ? 'Ubah setoran' : 'Ubah penarikan') : action} eyebrow={investment?.name} submitLabel={entry ? 'Simpan perubahan' : action} saving={saving} error={error} opener={opener} onClose={onClose} onSubmit={submit}>
    <label>
      {deposit ? 'Dompet sumber' : 'Dompet tujuan'}
      <select value={walletId} onChange={event => setWalletId(event.target.value)} required>
        <option value="">Pilih dompet</option>
        {wallets.map(wallet => (
          <option key={wallet.id} value={wallet.id}>
            {wallet.name}{wallet.archived ? ' (diarsipkan)' : ''}
          </option>
        ))}
      </select>
    </label>
    {gold && <div className="savings-gold-quote" aria-live="polite">
      {goldQuote ? <>
        <strong>Harga spot {rupiah(spot ?? 0)} / gram</strong>
        {quotedAtLabel && <small>Diperbarui {quotedAtLabel}</small>}
        {numericAmount > 0 && gramsValue > 0 && <span>Harga {deposit ? 'beli' : 'jual'} {rupiah(purchasePricePerGram)} / gram</span>}
        {!deposit && <small>Penarikan memakai harga spot. Tersedia {goldHoldingGrams(data, movement.investmentId, entry?.id).toLocaleString('id-ID', { maximumFractionDigits: 6 })} gram.</small>}
        {goldQuote.delayedMinutes ? <small>Harga tertunda {goldQuote.delayedMinutes} menit sesuai paket penyedia.</small> : goldQuote.isStale ? <small>Data harga yang diterima ditandai tertunda oleh penyedia.</small> : null}
      </> : <span role={goldQuoteError ? 'alert' : 'status'}>{goldQuoteError || 'Mengambil harga spot emas…'}</span>}
      <small>Estimasi spot, bukan harga jual toko emas.</small>
      <small>Sumber: <a href="https://goldprice.dev" target="_blank" rel="noreferrer">goldprice.dev</a></small>
    </div>}
    <label>
      Nominal rupiah {gold ? (deposit ? 'yang disetor' : 'yang diterima') : ''}
      <div className="amount-input">
        <span>Rp</span>
        <MoneyInput value={amount} onValueChange={setAmount} label="Nominal rupiah" describedBy={balanceId} required />
      </div>
    </label>
    {gold && <label>
      {deposit ? 'Gram emas yang dibeli' : 'Gram emas yang dijual'}
      <input inputMode="decimal" pattern="[0-9]*[,.]?[0-9]*" value={grams || formatGramInput(estimatedGrams)} onChange={event => setGrams(normalizeGramInput(event.target.value))} placeholder="0,000000" aria-label={deposit ? 'Gram emas yang dibeli' : 'Gram emas yang dijual'} required />
      {deposit && <small className="small-note">Masukkan berat yang benar-benar didapat. Harga beli per gram dihitung dari uang setoran dan berat emas.</small>}
    </label>}
    <span className="savings-available" id={balanceId}>{gold ? deposit
      ? `Saldo dompet tersedia ${rupiah(Math.max(available, 0))}`
      : `Emas tersedia ${goldHoldingGrams(data, movement.investmentId, entry?.id).toLocaleString('id-ID', { maximumFractionDigits: 6 })} gram · nilai spot ${rupiah(goldHoldingGrams(data, movement.investmentId, entry?.id) * (spot ?? 0))}`
      : deposit && !walletId ? 'Pilih dompet untuk melihat saldo tersedia.' : `Saldo tersedia ${rupiah(Math.max(available, 0))}`}</span>
    <label>Tanggal<input type="date" value={date} onChange={event => setDate(event.target.value)} required /></label>
    <p className="savings-available">Untuk rekening bank dan e-wallet, lakukan transfer di aplikasi penyedia lalu catat di FinTrack.</p>
  </EditorModal>;
}
