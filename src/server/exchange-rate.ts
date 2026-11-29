type FxApiResponse = { result?: string; rates?: { IDR?: number }; time_last_update_utc?: string };

export type UsdIdrRate = { usdIdr: number; updatedAt: string };

const fxCacheMs = 6 * 60 * 60 * 1000;
let fxCache: (UsdIdrRate & { expiresAt: number }) | undefined;

export async function fetchUsdIdr(): Promise<UsdIdrRate> {
  if (fxCache && fxCache.expiresAt > Date.now()) return fxCache;
  let response: Response;
  try {
    response = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new Error('Koneksi ke layanan kurs USD/IDR gagal.');
  }
  if (!response.ok) throw new Error('Layanan kurs USD/IDR belum tersedia.');
  let body: FxApiResponse;
  try { body = await response.json() as FxApiResponse; }
  catch { throw new Error('Layanan kurs USD/IDR mengirim respons yang tidak valid.'); }
  if (body.result !== 'success' || !body.rates?.IDR || !Number.isFinite(body.rates.IDR)) throw new Error('Kurs USD/IDR tidak valid.');
  fxCache = { usdIdr: body.rates.IDR, updatedAt: body.time_last_update_utc ?? '', expiresAt: Date.now() + fxCacheMs };
  return fxCache;
}
