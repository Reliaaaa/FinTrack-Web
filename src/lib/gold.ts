export type GoldQuote = {
  pricePerGramIdr: number;
  goldUsdPerOunce: number;
  usdIdr: number;
  updatedAt: string;
  fxUpdatedAt: string;
  delayedMinutes?: number;
  isStale: boolean;
};

type GoldApiResponse = { error?: string; symbol?: string; quote_currency?: string; unit?: string; contract_type?: string; price?: string; computed_at?: string; delayed_minutes?: number; is_stale?: boolean; usd_idr?: number; fx_updated_at?: string };

export class GoldQuoteError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'GoldQuoteError';
  }
}

const gramsPerTroyOunce = 31.1035;
const quoteCacheMs = 30_000;
let quoteCache: { value: GoldQuote; expiresAt: number } | undefined;
let pendingQuote: Promise<GoldQuote> | undefined;

export function goldSpotIdrPerGram(goldUsdPerTroyOunce: number, usdIdr: number) {
  return goldUsdPerTroyOunce * usdIdr / gramsPerTroyOunce;
}

export function fetchGoldQuote(request = () => fetch('/api/v1/gold/spot', { signal: AbortSignal.timeout(10_000) })): Promise<GoldQuote> {
  if (quoteCache && quoteCache.expiresAt > Date.now()) return Promise.resolve(quoteCache.value);
  if (pendingQuote) return pendingQuote;
  pendingQuote = (async () => {
    const goldResponse = await request();
    let gold: GoldApiResponse;
    try { gold = await goldResponse.json() as GoldApiResponse; }
    catch { throw new Error('Harga emas belum tersedia.'); }
    if (!goldResponse.ok) throw new GoldQuoteError(typeof gold.error === 'string' ? gold.error : 'Harga emas belum tersedia.', goldResponse.status);
    const goldUsdPerOunce = Number(gold.price);
    if (gold.symbol !== 'XAU' || gold.quote_currency !== 'USD' || gold.unit !== 'troy_ounce' || gold.contract_type !== 'spot' || !Number.isFinite(goldUsdPerOunce) || goldUsdPerOunce <= 0 || typeof gold.is_stale !== 'boolean' || !Number.isFinite(gold.usd_idr) || !gold.usd_idr || typeof gold.fx_updated_at !== 'string') throw new Error('Harga emas atau kurs USD/IDR tidak valid.');
    const value: GoldQuote = {
      goldUsdPerOunce,
      usdIdr: gold.usd_idr,
      pricePerGramIdr: goldSpotIdrPerGram(goldUsdPerOunce, gold.usd_idr),
      updatedAt: gold.computed_at ?? '',
      fxUpdatedAt: gold.fx_updated_at,
      delayedMinutes: gold.delayed_minutes,
      isStale: gold.is_stale,
    };
    quoteCache = { value, expiresAt: Date.now() + quoteCacheMs };
    return value;
  })();
  return pendingQuote.finally(() => { pendingQuote = undefined; });
}
