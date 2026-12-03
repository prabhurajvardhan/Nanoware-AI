import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { hash, randomSecret } from './crypto';

export type IdentityClient = {
  clientId: string;
  name: string;
  redirectUris: string[];
  enabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
};

type AuthorizationCode = {
  clientId: string;
  redirectUri: string;
  uid: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  scopes: string[];
  nonce?: string;
  expiresAt: number;
  used: boolean;
  createdAt?: unknown;
};

export async function getIdentityClient(clientId: string) {
  const snapshot = await getAdminDb().collection('identity_clients').doc(clientId).get();
  if (!snapshot.exists) return null;
  const data = snapshot.data() as Partial<IdentityClient>;
  if (data.enabled !== true || data.clientId !== clientId || !Array.isArray(data.redirectUris)) return null;
  return { ...data, clientId, name: String(data.name || clientId), redirectUris: data.redirectUris.map(String), enabled: true } satisfies IdentityClient;
}

export function isAllowedRedirect(client: IdentityClient, redirectUri: string) {
  return client.redirectUris.includes(redirectUri);
}

export async function registerIdentityClient(input: { name: string; redirectUris: string[] }) {
  const clientId = `nw_${randomSecret(24)}`;
  await getAdminDb().collection('identity_clients').doc(clientId).set({
    clientId,
    name: input.name,
    redirectUris: input.redirectUris,
    enabled: true,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return clientId;
}

export async function issueAuthorizationCode(input: Omit<AuthorizationCode, 'used' | 'createdAt'>) {
  const code = randomSecret(32);
  await getAdminDb().collection('identity_authorization_codes').doc(hash(code)).set({ ...input, used: false, createdAt: FieldValue.serverTimestamp() });
  return code;
}

export async function consumeAuthorizationCode(code: string) {
  const ref = getAdminDb().collection('identity_authorization_codes').doc(hash(code));
  return getAdminDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) return null;
    const data = snapshot.data() as AuthorizationCode;
    if (data.used || data.expiresAt <= Date.now()) return null;
    transaction.update(ref, { used: true, usedAt: FieldValue.serverTimestamp() });
    return data;
  });
}
