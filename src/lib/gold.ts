export type GoldQuote = {
  pricePerGramIdr: number;
  goldUsdPerOunce: number;
  usdIdr: number;
  updatedAt: string;
  fxUpdatedAt: string;
  delayedMinutes?: number;
  isStale: boolean;
};

type GoldApiResponse = { error?: string; symbol?: string; quote_currency?: string; unit?: string; contract_type?: string; price?: string; computed_at?: string; delayed_minutes?: number; is_stale?: boolean };
type FxApiResponse = { result?: string; rates?: { IDR?: number }; time_last_update_utc?: string };

export class GoldQuoteError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'GoldQuoteError';
  }
}

const gramsPerTroyOunce = 31.1035;
const quoteCacheMs = 30_000;
const fxCacheMs = 6 * 60 * 60 * 1000;
let quoteCache: { value: GoldQuote; expiresAt: number } | undefined;
let fxCache: { usdIdr: number; updatedAt: string; expiresAt: number } | undefined;
let pendingQuote: Promise<GoldQuote> | undefined;

export function goldSpotIdrPerGram(goldUsdPerTroyOunce: number, usdIdr: number) {
  return goldUsdPerTroyOunce * usdIdr / gramsPerTroyOunce;
}

async function fetchFxRate() {
  if (fxCache && fxCache.expiresAt > Date.now()) return fxCache;
  const response = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error('Kurs USD/IDR tidak tersedia.');
  const body = await response.json() as FxApiResponse;
  if (body.result !== 'success' || !body.rates?.IDR || !Number.isFinite(body.rates.IDR)) throw new Error('Kurs USD/IDR tidak valid.');
  fxCache = { usdIdr: body.rates.IDR, updatedAt: body.time_last_update_utc ?? '', expiresAt: Date.now() + fxCacheMs };
  return fxCache;
}

export function fetchGoldQuote(): Promise<GoldQuote> {
  if (quoteCache && quoteCache.expiresAt > Date.now()) return Promise.resolve(quoteCache.value);
  if (pendingQuote) return pendingQuote;
  pendingQuote = (async () => {
    const goldResponse = await fetch('/api/v1/gold/spot', { signal: AbortSignal.timeout(10_000) });
    let gold: GoldApiResponse;
    try { gold = await goldResponse.json() as GoldApiResponse; }
    catch { throw new Error('Harga emas belum tersedia.'); }
    if (!goldResponse.ok) throw new GoldQuoteError(typeof gold.error === 'string' ? gold.error : 'Harga emas belum tersedia.', goldResponse.status);
    const goldUsdPerOunce = Number(gold.price);
    if (gold.symbol !== 'XAU' || gold.quote_currency !== 'USD' || gold.unit !== 'troy_ounce' || gold.contract_type !== 'spot' || !Number.isFinite(goldUsdPerOunce) || goldUsdPerOunce <= 0 || typeof gold.is_stale !== 'boolean') throw new Error('Harga emas tidak valid.');
    const fx = await fetchFxRate();
    const value: GoldQuote = {
      goldUsdPerOunce,
      usdIdr: fx.usdIdr,
      pricePerGramIdr: goldSpotIdrPerGram(goldUsdPerOunce, fx.usdIdr),
      updatedAt: gold.computed_at ?? '',
      fxUpdatedAt: fx.updatedAt,
      delayedMinutes: gold.delayed_minutes,
      isStale: gold.is_stale,
    };
    quoteCache = { value, expiresAt: Date.now() + quoteCacheMs };
    return value;
  })();
  return pendingQuote.finally(() => { pendingQuote = undefined; });
}
