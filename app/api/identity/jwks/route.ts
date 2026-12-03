import { NextResponse } from 'next/server';
import { publicJwk } from '@/lib/identity/crypto';

export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json({ keys: [await publicJwk()] }, { headers: { 'cache-control': 'public, max-age=300, must-revalidate' } });
}
