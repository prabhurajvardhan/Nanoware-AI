import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify, importJWK } from 'jose';
import { getAuth } from 'firebase-admin/auth';
import { getFirebaseAdminApp } from '@/lib/firebase-admin';
import { identityIssuer, identityPrivateJwk } from '@/lib/identity/config';
import { publicJwk } from '@/lib/identity/crypto';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const header = request.headers.get('authorization') || '';
    if (!header.startsWith('Bearer ')) return NextResponse.json({ error: 'invalid_token' }, { status: 401 });
    const jwk = await publicJwk();
    const verified = await jwtVerify(header.slice(7), await importJWK(jwk, 'RS256'), { issuer: identityIssuer(request.nextUrl.origin), audience: identityIssuer(request.nextUrl.origin) });
    if (verified.payload.token_use !== 'access') throw new Error('wrong_token_type');
    const user = await getAuth(getFirebaseAdminApp()).getUser(String(verified.payload.sub));
    return NextResponse.json({ sub: user.uid, email: user.email, email_verified: user.emailVerified, name: user.displayName });
  } catch {
    return NextResponse.json({ error: 'invalid_token' }, { status: 401 });
  }
}
