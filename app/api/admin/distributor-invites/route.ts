import { NextRequest, NextResponse } from 'next/server';
import { AuthBoundaryError, requireAdminActor } from '@/lib/auth/server';

const WORKER_URL = (process.env.AUTOPILOT_WORKER_URL || 'https://nanoware-autopilot.prabhurajvardhan.workers.dev').replace(/\/$/, '');

function authError(error: unknown) {
  if (error instanceof AuthBoundaryError) {
    return NextResponse.json(
      { error: error.code === 'MFA_REQUIRED' ? 'Additional verification required.' : 'Unauthorized.' },
      { status: error.code === 'MFA_REQUIRED' ? 403 : 401 },
    );
  }
  console.error('Distributor invite authorization failed:', error instanceof Error ? error.message : 'unknown');
  return NextResponse.json({ error: 'Unable to authorize this request.' }, { status: 500 });
}

export async function POST(request: NextRequest) {
  try {
    await requireAdminActor({ requireMfa: true });
  } catch (error) {
    return authError(error);
  }

  const adminSecret = request.headers.get('X-Admin-Secret')?.trim();
  if (!adminSecret || adminSecret.length < 20 || adminSecret.length > 512) {
    return NextResponse.json({ error: 'Enter the Worker admin secret for this session.' }, { status: 400 });
  }

  let body: { action?: string; affiliate_id?: string; shop_name?: string; contact_email?: string; gumroad_affiliate_email?: string; expires_in_days?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const action = body.action;
  if (action !== 'invite' && action !== 'revoke') {
    return NextResponse.json({ error: 'Unsupported admin action.' }, { status: 400 });
  }

  const affiliateId = String(body.affiliate_id || '').trim();
  if (!affiliateId || affiliateId.length > 100) {
    return NextResponse.json({ error: 'Provide a valid affiliate ID.' }, { status: 400 });
  }

  const payload = action === 'invite'
    ? {
        affiliate_id: affiliateId,
        shop_name: String(body.shop_name || '').trim().slice(0, 160),
        contact_email: String(body.contact_email || '').trim().slice(0, 320),
        gumroad_affiliate_email: body.gumroad_affiliate_email ? String(body.gumroad_affiliate_email).trim().slice(0, 320) : undefined,
        expires_in_days: Math.min(30, Math.max(1, Number(body.expires_in_days) || 2)),
      }
    : { affiliate_id: affiliateId };

  try {
    const workerResponse = await fetch(`${WORKER_URL}/admin/distributors/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Secret': adminSecret },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    const data = await workerResponse.json().catch(() => ({ error: 'The Worker returned an unreadable response.' }));
    return NextResponse.json(data, { status: workerResponse.status });
  } catch (error) {
    console.error('Distributor invite Worker request failed:', error instanceof Error ? error.message : 'unknown');
    return NextResponse.json({ error: 'Could not reach the Autopilot Worker.' }, { status: 502 });
  }
}
