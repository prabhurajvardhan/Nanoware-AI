import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedSession } from '@/lib/auth/server';
import { identityIssuer, normalizeScopes } from '@/lib/identity/config';
import { issueAuthorizationCode, getIdentityClient, isAllowedRedirect } from '@/lib/identity/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function fail(message: string, status = 400) { return NextResponse.json({ error: message }, { status }); }

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const clientId = params.get('client_id') || '';
  const redirectUri = params.get('redirect_uri') || '';
  const state = params.get('state') || '';
  const responseType = params.get('response_type') || '';
  const challenge = params.get('code_challenge') || '';
  const method = params.get('code_challenge_method') || '';
  const nonce = params.get('nonce') || undefined;
  if (!clientId || !redirectUri || !state || responseType !== 'code' || !challenge || method !== 'S256') return fail('Invalid authorization request.');
  const client = await getIdentityClient(clientId);
  if (!client || !isAllowedRedirect(client, redirectUri)) return fail('Unknown client or redirect URI.');
  let scopes;
  try { scopes = normalizeScopes(params.get('scope') || 'openid'); } catch { return fail('Invalid scope.'); }

  let session;
  try { session = await getVerifiedSession(); }
  catch {
    const login = new URL('/login', request.url);
    login.searchParams.set('redirect', `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }

  const code = await issueAuthorizationCode({ clientId, redirectUri, uid: session.uid, codeChallenge: challenge, codeChallengeMethod: 'S256', scopes, nonce, expiresAt: Date.now() + 120_000 });
  const callback = new URL(redirectUri);
  callback.searchParams.set('code', code);
  callback.searchParams.set('state', state);
  return NextResponse.redirect(callback);
}
