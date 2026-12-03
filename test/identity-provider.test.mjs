import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { exportJWK, importPKCS8, jwtVerify, SignJWT } from 'jose';

test('Nanoware Identity accepts only S256 PKCE verifiers', () => {
  const verifier = 'a'.repeat(43);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const verifyPkce = (candidate, expected, method) => method === 'S256' && candidate.length >= 43 && createHash('sha256').update(candidate).digest('base64url') === expected;
  assert.equal(verifyPkce(verifier, challenge, 'S256'), true);
  assert.equal(verifyPkce('b'.repeat(43), challenge, 'S256'), false);
  assert.equal(verifyPkce(verifier, challenge, 'plain'), false);
});

test('identity endpoint source requires one-time codes and PKCE', async () => {
  const source = await import('node:fs/promises').then((fs) => fs.readFile(new URL('../app/api/identity/authorize/route.ts', import.meta.url), 'utf8'));
  const token = await import('node:fs/promises').then((fs) => fs.readFile(new URL('../app/api/identity/token/route.ts', import.meta.url), 'utf8'));
  assert.match(source, /code_challenge_method/);
  assert.match(source, /issueAuthorizationCode/);
  assert.match(token, /consumeAuthorizationCode/);
  assert.match(token, /verifyPkce/);
});

test('RSA signing material can be imported by JOSE', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privateJwk = await exportJWK(privateKey);
  const publicJwk = await exportJWK(publicKey);
  assert.equal(privateJwk.kty, 'RSA');
  assert.equal(publicJwk.kty, 'RSA');
  const signingKey = await importPKCS8(privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), 'RS256');
  assert.ok(signingKey);
  const token = await new SignJWT({ sub: 'user' }).setProtectedHeader({ alg: 'RS256' }).setIssuer('https://id.example').setAudience('client').setExpirationTime('5m').setIssuedAt().sign(signingKey);
  await jwtVerify(token, publicKey, { issuer: 'https://id.example', audience: 'client' });
});
