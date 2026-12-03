# Nanoware Identity Provider

- **Status:** Implementation slice complete; production enablement pending Firebase/Vercel configuration and external-client verification.
- **Scope:** Universal login for Nanoware AI products. This is not OpenFrontier-specific.
- **Identity authority:** Firebase Auth project `nanoware-ai`.
- **Provider issuer:** `NANOWARE_ID_ISSUER` (for example `https://nanowareai.in`).

## Implemented surface

| Endpoint | Purpose |
|---|---|
| `/.well-known/openid-configuration` | OpenID Connect discovery metadata |
| `/api/identity/jwks` | Public RSA signing key set |
| `/api/identity/authorize` | Authorization Code + PKCE request validation and code issuance |
| `/api/identity/token` | One-time authorization-code exchange |
| `/api/identity/userinfo` | Signed access-token user claims |
| `/api/identity/clients` | MFA-protected admin registration for product clients |

The authorization endpoint reuses the existing Nanoware AI secure session. An unauthenticated user is sent to the existing `/login` page and returned to the authorization request after login. Client registrations are stored in Firestore, and authorization codes are hashed, short-lived, one-time records.

## Required production configuration

Add these to the Nanoware AI Vercel **Production** environment:

```text
NANOWARE_ID_ISSUER=https://<canonical-nanoware-identity-domain>
NANOWARE_ID_KEY_ID=nanoware-id-2026-01
NANOWARE_ID_PRIVATE_JWK=<RSA private JWK JSON, encrypted secret>
FIREBASE_SERVICE_ACCOUNT_JSON=<existing Firebase Admin service-account JSON>
```

Generate a dedicated RSA key pair outside the repository. Store only the private JWK in Vercel and publish the derived public JWK through `/api/identity/jwks`. Key rotation requires publishing the new `kid`, overlapping old/new verification keys, and retiring the old key only after all issued tokens expire.

Never put `NANOWARE_ID_PRIVATE_JWK` in a `NEXT_PUBLIC_*` variable, commit it, or log it. The current fallback issuer is the incoming request origin to keep local development possible; production must set the canonical issuer explicitly.

## Client onboarding

An administrator with Nanoware MFA can register a product by calling:

```http
POST /api/identity/clients
Content-Type: application/json

{
  "name": "Open Frontier",
  "redirectUris": ["https://open-frontier-temp.vercel.app/api/auth/nanoware/callback"]
}
```

The returned `clientId` is public. The current provider is a PKCE public-client flow (`token_endpoint_auth_methods_supported: ["none"]`); product clients must use `S256` and must not ship a client secret in browser code. Redirect URIs are exact-match allowlisted, HTTPS-only in production, and may not contain fragments.

A client starts login with:

```text
GET /api/identity/authorize
  ?client_id=<clientId>
  &redirect_uri=<exact registered URI>
  &response_type=code
  &scope=openid%20profile%20email
  &state=<cryptographically random client state>
  &code_challenge=<base64url SHA-256(verifier)>
  &code_challenge_method=S256
  &nonce=<cryptographically random nonce>
```

The client exchanges the returned code at `/api/identity/token` with the original `redirect_uri`, `client_id`, and `code_verifier`. It must validate the ID token signature using the JWKS endpoint, issuer, audience, expiry, nonce, and state before creating its own application session.

## Firestore collections

- `identity_clients/{clientId}` — product name, exact redirect URIs, enabled flag, timestamps.
- `identity_authorization_codes/{sha256(code)}` — client, redirect URI, Firebase UID, PKCE challenge, scopes, nonce, expiry, and one-time-use state.

Create Firestore indexes/rules review entries before enabling more than a small number of clients. Server routes use Firebase Admin and do not expose these collections to the browser.

## Security properties in this slice

- Authorization Code flow only; implicit and password grants are not supported.
- S256 PKCE is mandatory.
- Codes are high-entropy, hashed at rest, expire after two minutes, and are consumed in a Firestore transaction.
- Redirect URIs are exact-match validated before any code is issued.
- ID and access tokens are RS256-signed with a configured key id.
- Access tokens are short-lived JWTs and are accepted by UserInfo only when issuer, audience, signature, expiry, and `token_use` validate.
- Client registration requires the existing Nanoware admin and MFA boundary.

## Not yet production-enabled

This implementation is intentionally not described as fully production-ready yet. Before public rollout, complete:

1. Configure and secret-scan `NANOWARE_ID_PRIVATE_JWK` and canonical issuer in Vercel.
2. Add OpenFrontier's callback route and register its exact production/preview URLs.
3. Add a consent screen and a product-facing account-linking policy.
4. Add key-rotation storage/overlap and an operational revocation strategy.
5. Add integration tests using a Firebase emulator and a real deployed client callback.
6. Add rate limits and abuse monitoring specifically for authorization, token, and client-registration endpoints.
7. Review Firebase account deletion, email change, disabled-user, and logout behavior across all products.
