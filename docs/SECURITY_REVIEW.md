# Gateway security review notes

Review date: 2026-12-28

This is a repository-level review of the implemented gateway controls. It is not an external penetration test, legal review, or MyInvois certification.

## Changes made in this review

- Escaped tenant-controlled invoice numbers before rendering them in the public buyer receipt HTML page. The API-level test checks that an image/event-handler payload is rendered as text.
- Replaced unsafe characters in the invoice number before using it in the PDF `Content-Disposition` filename.
- Added a tested, offline vault-key rotation command. It decrypts every stored secret before opening a write transaction and updates encrypted fields atomically.
- Documented stopped-service SQLite backup/restore and key rotation procedures in [OPERATIONS.md](OPERATIONS.md).
- Added a lockfile license inventory and local supply-chain review in [DEPENDENCY_REVIEW.md](DEPENDENCY_REVIEW.md). The current online audit could not be refreshed because the npm registry was unreachable.

## Controls currently present

- API keys are stored as SHA-256 hashes, generated keys use 32 bytes of randomness, and key comparisons use timing-safe equality.
- Tenant OAuth secrets, certificate content/passphrases, and webhook secrets are encrypted with AES-256-GCM using a 32-byte deployment key.
- Browser admin requests use an HttpOnly, SameSite session cookie. Unsafe browser requests require a CSRF header; production defaults to Secure cookies when `NODE_ENV=production` unless `ADMIN_COOKIE_SECURE` is explicitly set.
- Batch uploads have a 10 MiB limit. Invoice, tenant, and buyer inputs are validated before persistence or queueing.
- The Docker runtime runs as the non-root `node` user; Compose drops capabilities, disallows privilege escalation, and mounts only `/data` writable.

## Remaining security work

- Bootstrap API keys accept 16 characters. Use a randomly generated high-entropy key; consider making the configured bootstrap key format stricter in a migration-aware release.
- Admin sessions are process-local, do not persist across restarts, and are not shared across gateway replicas. Deploy one process or sticky routing.
- The application does not terminate TLS. Put it behind a TLS-terminating proxy and set `ADMIN_COOKIE_SECURE=true`; proxy trust and public URL configuration still need an explicit deployment policy.
- There is no request rate limit on session creation or API routes. Protect the gateway at the network edge and add application rate limiting before broad public exposure.
- Buyer TIN pre-validation is not connected to MyInvois. Stage 3 signing remains draft-only and normal live submissions remain blocked.
- Docker image build/runtime was not executed locally because no Docker daemon was available. CI now performs the image build and `/health` smoke test.
- External review, maintainer/legal review of dependency obligations, Angular accessibility testing, a verified production backup/restore drill, and a successful pre-release online audit remain release gates.
