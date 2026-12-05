import { NextResponse } from 'next/server';
import { isAuditResult, validateAuditSubjects } from '@/lib/autopilot/contracts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REQUEST_BYTES = 12_000;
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

  const subjects = validateAuditSubjects((body as { subjects?: unknown } | null)?.subjects);
  if (!subjects) {
    return NextResponse.json({ error: 'Provide between 5 and 20 email subjects, each up to 240 characters.' }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${WORKER_BASE_URL}/audit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ subjects }),
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });

    if (!upstream.ok) {
      return NextResponse.json({ error: 'The audit service is temporarily unavailable. Please try again.' }, { status: 502 });
    }

    const result: unknown = await upstream.json().catch(() => null);
    if (!isAuditResult(result)) {
      return NextResponse.json({ error: 'The audit service returned an invalid response.' }, { status: 502 });
    }

    return NextResponse.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'The audit service could not be reached. Please try again.' }, { status: 502 });
  }
}
