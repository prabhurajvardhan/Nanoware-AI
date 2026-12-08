import { NextResponse } from 'next/server';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { isAuditResult, normalizeWorkerBaseUrl, validateAuditSubjects } from '@/lib/autopilot/contracts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_REQUEST_BYTES = 12_000;
const WORKER_BASE_URL = process.env.AUTOPILOT_WORKER_BASE_URL;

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

  const workerBaseUrl = normalizeWorkerBaseUrl(WORKER_BASE_URL);
  if (!workerBaseUrl) {
    return NextResponse.json({ error: 'The audit service is not configured. Set AUTOPILOT_WORKER_BASE_URL to the actual HTTPS Worker origin; the generic https://workers.dev URL redirects to a landing page.' }, { status: 503 });
  }

  const proxySecret = process.env.AUTOPILOT_AUDIT_PROXY_SECRET;
  const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  if (!proxySecret || !isIP(forwardedFor)) {
    return NextResponse.json({ error: 'The audit service is not configured for secure per-IP rate limiting.' }, { status: 503 });
  }
  const proxyBody = JSON.stringify({ subjects });
  const timestamp = String(Date.now());
  const signature = createHmac('sha256', proxySecret).update(`${timestamp}\n${forwardedFor}\n${proxyBody}`).digest('hex');

  try {
    const upstream = await fetch(`${workerBaseUrl}/audit`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-nanoware-audit-ip': forwardedFor,
        'x-nanoware-audit-timestamp': timestamp,
        'x-nanoware-audit-signature': signature,
      },
      body: proxyBody,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(12_000),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json({ error: 'The audit service URL redirected instead of returning results. Configure AUTOPILOT_WORKER_BASE_URL with the actual Worker origin.' }, { status: 502 });
    }

    if (!upstream.ok) {
      return NextResponse.json({ error: 'The audit service is temporarily unavailable. Please try again.' }, { status: 502 });
    }

    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return NextResponse.json({ error: 'The audit service did not return JSON. Check AUTOPILOT_WORKER_BASE_URL.' }, { status: 502 });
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
