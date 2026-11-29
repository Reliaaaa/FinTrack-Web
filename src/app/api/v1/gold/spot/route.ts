import { NextResponse } from 'next/server';
import { fetchGoldpriceSpot, GoldpriceError } from '@/server/goldprice';
import { fetchUsdIdr } from '@/server/exchange-rate';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const spot = await fetchGoldpriceSpot();
    const fx = await fetchUsdIdr();
    return NextResponse.json({ ...spot, usd_idr: fx.usdIdr, fx_updated_at: fx.updatedAt }, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60' } });
  } catch (error) {
    if (error instanceof GoldpriceError) return NextResponse.json({ error: error.message }, { status: error.status, headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Harga emas dan kurs belum tersedia.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
