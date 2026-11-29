export type GoldpriceSpot = {
  symbol: 'XAU';
  quote_currency: 'USD';
  unit: 'troy_ounce';
  contract_type: 'spot';
  price: string;
  is_stale: boolean;
  computed_at?: string;
  delayed_minutes?: number;
};

type GoldpriceResponse = Partial<GoldpriceSpot>;
type GoldpriceRequestOptions = {
  apiKey?: string;
  fetcher?: typeof fetch;
  wait?: (milliseconds: number) => Promise<void>;
};

export class GoldpriceError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'GoldpriceError';
  }
}

const endpoint = 'https://api.goldprice.dev/v1/spot/XAU-USD-SPOT';
const maxRetries = 3;

const wait = (milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds));

export async function fetchGoldpriceSpot(options: GoldpriceRequestOptions = {}): Promise<GoldpriceSpot> {
  const apiKey = options.apiKey ?? process.env.GOLDPRICE_API_KEY;
  if (!apiKey?.trim()) throw new GoldpriceError('GOLDPRICE_API_KEY belum diatur atau tidak valid.', 401);

  const fetcher = options.fetcher ?? fetch;
  const pause = options.wait ?? wait;
  let retries = 0;
  while (true) {
    let response: Response;
    try {
      response = await fetcher(endpoint, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new GoldpriceError('Permintaan harga emas gagal.', 502);
    }

    if (response.status === 401) throw new GoldpriceError('GOLDPRICE_API_KEY belum diatur atau tidak valid.', 401);
    if (response.status === 429) {
      const retryAfterHeader = response.headers.get('Retry-After');
      const retryAfter = retryAfterHeader === null ? Number.NaN : Number(retryAfterHeader);
      if (!Number.isFinite(retryAfter) || retryAfter < 0) {
        throw new GoldpriceError('Goldprice mengirim nilai Retry-After yang tidak valid.', 429);
      }
      const seconds = Math.ceil(retryAfter);
      if (seconds > 60) throw new GoldpriceError(`Goldprice meminta tunggu ${seconds} detik. Permintaan dihentikan karena jedanya lebih dari satu menit.`, 429);
      if (retries >= maxRetries) throw new GoldpriceError('Goldprice masih membatasi permintaan setelah tiga kali percobaan ulang.', 429);
      retries += 1;
      await pause(seconds * 1000);
      continue;
    }
    if (!response.ok) throw new GoldpriceError(`Permintaan harga emas gagal (HTTP ${response.status}).`, 502);

    let body: GoldpriceResponse;
    try { body = await response.json() as GoldpriceResponse; }
    catch { throw new GoldpriceError('Goldprice mengirim respons yang tidak valid.', 502); }
    if (body.symbol !== 'XAU' || body.quote_currency !== 'USD' || body.unit !== 'troy_ounce' || body.contract_type !== 'spot' || typeof body.price !== 'string' || !Number.isFinite(Number(body.price)) || typeof body.is_stale !== 'boolean') {
      throw new GoldpriceError('Goldprice mengirim harga spot yang tidak valid.', 502);
    }
    return body as GoldpriceSpot;
  }
}
