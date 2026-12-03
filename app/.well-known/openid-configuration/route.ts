import { NextRequest, NextResponse } from 'next/server';
import { identityIssuer } from '@/lib/identity/config';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const issuer = identityIssuer(request.nextUrl.origin);
  return NextResponse.json({
    issuer,
    authorization_endpoint: `${issuer}/api/identity/authorize`,
    token_endpoint: `${issuer}/api/identity/token`,
    userinfo_endpoint: `${issuer}/api/identity/userinfo`,
    jwks_uri: `${issuer}/api/identity/jwks`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['openid', 'profile', 'email'],
    claims_supported: ['sub', 'iss', 'aud', 'exp', 'iat', 'auth_time', 'nonce', 'email', 'name'],
  });
}
