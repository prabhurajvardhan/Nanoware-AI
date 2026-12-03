# Handoff: Nanoware Identity Provider Core

- **Date:** 2026-12-03
- **Repository:** `prabhurajvardhan/Nanoware-AI`
- **Working copy:** `/home/ubuntu/Nanoware-AI-inspect`
- **Branch:** `main`; the implementation is ready for the focused commit described below.
- **Goal:** Universal Nanoware AI login provider for OpenFrontier and future products.

## Completed in this tranche

Added a standards-oriented Authorization Code + PKCE provider slice backed by the existing Firebase Auth project and Firestore:

- `lib/identity/config.ts` — issuer, RSA key, and scope validation.
- `lib/identity/crypto.ts` — PKCE, hash/random helpers, RS256/JWKS, and ID/access-token signing.
- `lib/identity/store.ts` — Firestore client registry and one-time authorization-code storage.
- `app/.well-known/openid-configuration/route.ts` — OIDC discovery.
- `app/api/identity/jwks/route.ts` — public key set.
- `app/api/identity/authorize/route.ts` — exact redirect and S256 PKCE validation; reuses the existing Nanoware login session.
- `app/api/identity/token/route.ts` — one-time code exchange.
- `app/api/identity/userinfo/route.ts` — verified access-token claims.
- `app/api/identity/clients/route.ts` — MFA-protected product registration.
- `test/identity-provider.test.mjs` — PKCE, endpoint-source, and JOSE signing regression coverage.
- `docs/identity/NANOWARE-IDENTITY-PROVIDER.md` — architecture and operations guide.
- `.env.example` — identity-provider configuration placeholders, preserving the existing template.
- `jose` dependency added to `package.json` and `package-lock.json`.

## Verification completed

All of the following passed on 2026-12-03:

```sh
npx tsc --noEmit
npx eslint lib/identity app/api/identity app/.well-known/openid-configuration test/identity-provider.test.mjs
node --experimental-strip-types --test test/identity-provider.test.mjs
npm run build
npm run lint
npm run test:security       # 31 passing
npm run test:roadmap        # 14 passing
```

The Next.js production build includes the OIDC discovery and identity API routes. Existing Node module-type warnings remain non-fatal and predate this provider work.

## Important limitations

This is a bounded implementation slice, not a claim of full production readiness. Before enabling public clients:

1. Set `NANOWARE_ID_ISSUER` to the canonical Nanoware Identity hostname.
2. Generate and securely store a dedicated RSA private JWK in `NANOWARE_ID_PRIVATE_JWK`.
3. Add key rotation/overlap and operational revocation procedures.
4. Register OpenFrontier with exact production and preview callback URLs.
5. Implement OpenFrontier's callback, PKCE verifier, state/nonce checks, and local session exchange.
6. Add a consent screen if third-party Nanoware products will request more than the default identity claims.
7. Run Firebase emulator and deployed end-to-end tests, including disabled/deleted users and account email changes.
8. Add rate limiting, monitoring, and alerting for identity endpoints.
9. Review and deploy matching Firestore rules/indexes for `identity_clients` and `identity_authorization_codes`.

## Recommended next agent sequence

1. Review all new files for framework route conventions and Firestore rules/indexes.
2. Generate identity signing keys outside git and configure Vercel Production/Preview separately.
3. Add Firebase emulator integration tests for code replay, wrong redirect URI, wrong verifier, expiry, disabled user, deleted user, and email changes.
4. Build the OpenFrontier callback integration in its own repo; do not copy Firebase credentials or private signing keys into OpenFrontier.
5. Register OpenFrontier through the MFA-protected `/api/identity/clients` route.
6. Deploy to a non-production hostname, execute the full browser flow, then promote only after security review.

## OpenFrontier integration checkpoint

The OpenFrontier repository now contains a server-side integration slice in `/home/ubuntu/OpenFrontier-preview/OpenFrontier-main`:

- `/api/auth/nanoware/start` creates state, nonce, and S256 PKCE verifier cookies.
- `/api/auth/nanoware/callback` exchanges the code, verifies the Nanoware RS256 ID token and nonce, and creates a hashed, expiring OpenFrontier session.
- `/api/auth/nanoware/logout` revokes the session.
- OpenFrontier accepts either its existing Firebase bearer token or the new application cookie.
- Migration `0003_nanoware_identity.sql` creates the OpenFrontier application-session table.
- The sign-in page now offers **Continue with Nanoware AI**.

OpenFrontier verification passed `npm run typecheck`, `npm run lint`, `npm test` (8 unit tests passed; 10 PostgreSQL tests skipped without a database), and `npm run build`. No live browser flow, Vercel secret configuration, client registration, or database migration has been completed yet.

The OpenFrontier-specific continuation handoff is `handovers/2026-12-03-NANOWARE-OPENFRONTIER-INTEGRATION.md` in that repository. It lists each known limitation and the concrete action needed before production, including exact callback registration, migration and DB testing, rate limiting, cookie-topology verification, account lifecycle policy, identity linking decisions, secret scanning, and deployed end-to-end tests.

## OpenFrontier interoperability checkpoint — 2026-12-03

- **VERIFIED:** Nanoware's `signIdentityToken` includes `token_use: 'access'` on access tokens and omits that provider-specific claim from ID tokens.
- **VERIFIED:** OpenFrontier initially rejected the provider's valid ID-token shape by requiring `token_use === 'id'`. The consumer-side check has been removed; signature, issuer, audience, and callback nonce validation remain.
- **VERIFIED:** The OpenFrontier regression test accepts an RS256-signed ID token with issuer, audience, and nonce claims but no `token_use`. `npm run typecheck`, `npm run lint`, `npm test` (9 passed; 10 database tests skipped without a test database), and `npm run build` passed.
- **VERIFIED:** The OpenFrontier fix is committed as `eed67d7f2d52bfc9b532e69b470a564bec7a15e4` on `fix/nanoware-id-token-claim`; [PR #1](https://github.com/prabhurajvardhan/open-frontier/pull/1) is open and unmerged. OpenFrontier's follow-up handoff contains the fuller test and blocker record.
- **UNVERIFIED:** No live Preview/browser flow, provider client registration, OpenFrontier database migration, or production configuration has been completed. Canonical issuer and exact callback domains remain unresolved.
- **Next action:** Complete the OpenFrontier Preview configuration and end-to-end tests after owner decisions on canonical domains; no provider code change is needed for the `token_use` mismatch.

## Commit guidance

Do not commit real secrets. The focused commit should use:

`Add Nanoware Identity provider core`

The commit must include the Manus attribution trailer required by the repository workflow:

`Co-authored-by: Manus <dev-agent@manus.ai>`
