import { createHash, randomBytes } from 'node:crypto';
import { exportJWK, importJWK, SignJWT, type JWK } from 'jose';
import { identityIssuer, identityKeyId, identityPrivateJwk, type IdentityScope } from './config';

export function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

export function randomSecret(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

export function verifyPkce(verifier: string, challenge: string, method: string) {
  if (method !== 'S256' || verifier.length < 43 || verifier.length > 128) return false;
  const digest = createHash('sha256').update(verifier).digest('base64url');
  return digest === challenge;
}

async function signingKey() {
  return importJWK(identityPrivateJwk() as JWK, 'RS256');
}

export async function publicJwk() {
  const privateKey = identityPrivateJwk() as JWK;
  const publicKey = { ...privateKey } as Record<string, unknown>;
  for (const name of ['d', 'p', 'q', 'dp', 'dq', 'qi']) delete publicKey[name];
  return { ...(await exportJWK(await importJWK(publicKey as JWK, 'RS256'))), alg: 'RS256', use: 'sig', kid: identityKeyId() };
}

export async function signIdentityToken(input: {
  issuer: string;
  subject: string;
  clientId: string;
  email?: string | null;
  name?: string | null;
  scopes: IdentityScope[];
  nonce?: string;
  accessToken?: boolean;
}) {
  const claims: Record<string, unknown> = input.accessToken
    ? { scope: input.scopes.join(' '), client_id: input.clientId, token_use: 'access' }
    : { auth_time: Math.floor(Date.now() / 1000), nonce: input.nonce, email: input.scopes.includes('email') ? input.email ?? undefined : undefined, name: input.scopes.includes('profile') ? input.name ?? undefined : undefined };
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', typ: input.accessToken ? 'at+jwt' : 'JWT', kid: identityKeyId() })
    .setIssuer(input.issuer)
    .setSubject(input.subject)
    .setAudience(input.accessToken ? input.issuer : input.clientId)
    .setIssuedAt()
    .setExpirationTime(input.accessToken ? '15m' : '5m')
    .sign(await signingKey());
}

export { identityIssuer };
