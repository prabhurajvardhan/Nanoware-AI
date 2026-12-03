import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from 'firebase-admin/auth';
import { getFirebaseAdminApp } from '@/lib/firebase-admin';
import { identityIssuer } from '@/lib/identity/config';
import { consumeAuthorizationCode } from '@/lib/identity/store';
import { signIdentityToken, verifyPkce } from '@/lib/identity/crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.formData();
    if (body.get('grant_type') !== 'authorization_code') return NextResponse.json({ error: 'unsupported_grant_type' }, { status: 400 });
    const code = String(body.get('code') || '');
    const clientId = String(body.get('client_id') || '');
    const redirectUri = String(body.get('redirect_uri') || '');
    const verifier = String(body.get('code_verifier') || '');
    if (!code || !clientId || !redirectUri || !verifier) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
    const authorization = await consumeAuthorizationCode(code);
    if (!authorization || authorization.clientId !== clientId || authorization.redirectUri !== redirectUri || !verifyPkce(verifier, authorization.codeChallenge, authorization.codeChallengeMethod)) return NextResponse.json({ error: 'invalid_grant' }, { status: 400 });
    const user = await getAuth(getFirebaseAdminApp()).getUser(authorization.uid);
    const issuer = identityIssuer(request.nextUrl.origin);
    const idToken = await signIdentityToken({ issuer, subject: user.uid, clientId, email: user.email, name: user.displayName, scopes: authorization.scopes as never, nonce: authorization.nonce });
    const accessToken = await signIdentityToken({ issuer, subject: user.uid, clientId, scopes: authorization.scopes as never, accessToken: true });
    return NextResponse.json({ access_token: accessToken, token_type: 'Bearer', expires_in: 900, id_token: idToken, scope: authorization.scopes.join(' ') });
  } catch (error) {
    console.error('Identity token endpoint failure', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
