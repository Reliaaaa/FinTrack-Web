export type GoldQuote = {
  pricePerGramIdr: number;
  goldUsdPerOunce: number;
  usdIdr: number;
  updatedAt: string;
  fxUpdatedAt: string;
};

type GoldApiResponse = { symbol?: string; currency?: string; price?: number; updatedAt?: string };
type FxApiResponse = { result?: string; rates?: { IDR?: number }; time_last_update_utc?: string };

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
    const [goldResponse, fx] = await Promise.all([
      fetch('https://api.gold-api.com/price/XAU/USD', { cache: 'no-store', signal: AbortSignal.timeout(10_000) }),
      fetchFxRate(),
    ]);
    if (!goldResponse.ok) throw new Error('Harga emas belum tersedia.');
    const gold = await goldResponse.json() as GoldApiResponse;
    if (gold.symbol !== 'XAU' || gold.currency !== 'USD' || !gold.price || !Number.isFinite(gold.price)) throw new Error('Harga emas tidak valid.');
    const value: GoldQuote = {
      goldUsdPerOunce: gold.price,
      usdIdr: fx.usdIdr,
      pricePerGramIdr: goldSpotIdrPerGram(gold.price, fx.usdIdr),
      updatedAt: gold.updatedAt ?? '',
      fxUpdatedAt: fx.updatedAt,
    };
    quoteCache = { value, expiresAt: Date.now() + quoteCacheMs };
    return value;
  })();
  return pendingQuote.finally(() => { pendingQuote = undefined; });
}
