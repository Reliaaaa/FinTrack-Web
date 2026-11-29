import { NextResponse } from 'next/server';
import { fetchGoldpriceSpot, GoldpriceError } from '@/server/goldprice';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const spot = await fetchGoldpriceSpot();
    return NextResponse.json(spot, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60' } });
  } catch (error) {
    if (error instanceof GoldpriceError) return NextResponse.json({ error: error.message }, { status: error.status, headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json({ error: 'Goldprice API request failed.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
