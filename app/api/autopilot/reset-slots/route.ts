import { NextResponse } from 'next/server';
import { validateResetSlotsRequest } from '@/lib/autopilot/contracts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REQUEST_BYTES = 4_000;
const WORKER_BASE_URL = (process.env.AUTOPILOT_WORKER_BASE_URL || 'https://workers.dev').replace(/\/+$/, '');
export async function POST(request: Request) {
  const bodyText = await request.text();
  if (bodyText.length > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: 'The request is too large.' }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return NextResponse.json({ error: 'Send a valid JSON request.' }, { status: 400 });
  }

  const resetRequest = validateResetSlotsRequest(body);
  if (!resetRequest) {
    return NextResponse.json({ error: 'Enter a valid license key and buyer email address.' }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${WORKER_BASE_URL}/reset-slots`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(resetRequest),
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });

    const result: unknown = await upstream.json().catch(() => null);
    if (!upstream.ok || !result || typeof result !== 'object' || (result as Record<string, unknown>).ok !== true) {
      const message = result && typeof result === 'object' && typeof (result as Record<string, unknown>).message === 'string'
        ? (result as Record<string, string>).message.slice(0, 240)
        : 'We could not reset those account slots. Check your details and try again.';
      return NextResponse.json({ error: message }, { status: upstream.ok ? 400 : 502 });
    }

    const message = typeof (result as Record<string, unknown>).message === 'string'
      ? (result as Record<string, string>).message.slice(0, 240)
      : 'Your account slots have been reset.';
    return NextResponse.json({ ok: true, message }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'The license service could not be reached. Please try again.' }, { status: 502 });
  }
}
