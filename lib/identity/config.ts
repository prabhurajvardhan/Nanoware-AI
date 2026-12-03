import { z } from 'zod';

const privateJwkSchema = z.object({
  kty: z.literal('RSA'),
  n: z.string().min(1),
  e: z.string().min(1),
  d: z.string().min(1),
  p: z.string().min(1),
  q: z.string().min(1),
  dp: z.string().min(1),
  dq: z.string().min(1),
  qi: z.string().min(1),
}).passthrough();

export function identityIssuer(requestOrigin: string) {
  const configured = process.env.NANOWARE_ID_ISSUER?.trim();
  const issuer = configured || requestOrigin;
  return new URL(issuer).toString().replace(/\/$/, '');
}

export function identityKeyId() {
  return process.env.NANOWARE_ID_KEY_ID?.trim() || 'nanoware-id-1';
}

export function identityPrivateJwk() {
  const raw = process.env.NANOWARE_ID_PRIVATE_JWK;
  if (!raw) throw new Error('IDENTITY_SIGNING_KEY_MISSING');
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('IDENTITY_SIGNING_KEY_INVALID'); }
  return privateJwkSchema.parse(parsed);
}

export const IDENTITY_SCOPES = ['openid', 'profile', 'email'] as const;
export type IdentityScope = typeof IDENTITY_SCOPES[number];

export function normalizeScopes(value: string) {
  const scopes = [...new Set(value.split(/\s+/).filter(Boolean))];
  if (!scopes.includes('openid')) throw new Error('OPENID_SCOPE_REQUIRED');
  if (scopes.some((scope) => !IDENTITY_SCOPES.includes(scope as IdentityScope))) throw new Error('UNSUPPORTED_SCOPE');
  return scopes as IdentityScope[];
}
