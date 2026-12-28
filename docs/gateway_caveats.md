# Gateway implementation caveats and revisit list

## Stage 3 — UBL and signing

- The current Stage 3 implementation is draft-only and must not be used for live submission.
- Official LHDN UBL 2.1 documentation and representative payload fixtures are required.
- Replace draft JSON canonicalization/signature handling with the official MyInvois v1.1 XAdES/JSON/XML signing requirements.
- Validate PFX/P12 handling and the official certificate chain/signature format against sandbox.
- Confirm document types 01–04 and 11–14, and mapping completeness.
- Review tax, currency, address, party, and LHDN code-table requirements against official fixtures.
- Official public Invoice 1.1 JSON/XML fixtures are now stored for development, but the template mapper is not production-complete.
- The template mapper currently patches selected core fields and leaves many official sample-specific values/sections that require tenant-specific mapping and validation.
- Official sample payloads should be treated as structural fixtures, not as credentials or proof of sandbox acceptance.
- JSON signing/canonicalization has not been certified against a real sandbox PFX or accepted submission.
- Deferred live certification sequence recorded: OAuth login → TIN validation → signed Invoice JSON submission → submission polling → cancellation.
- Live sequence should run only after local sandbox credentials and PFX/P12 are configured; secrets must not be committed or pasted into chat.

## Stage 4

- Live submission/polling is blocked behind Stage 3 certification.
- Cancellation worker OAuth and official cancellation request wiring remain pending.
- Add tests for submission worker crash/recovery and polling rescheduling.
- Review SQLite claim behavior and add PostgreSQL `SKIP LOCKED` support if PostgreSQL mode is implemented.
- Define terminal versus retryable LHDN errors more completely.
- Stage 10 stale processing lease recovery and manual retry routes are implemented for SQLite; PostgreSQL SKIP LOCKED and operational recovery limits remain.

## Stage 5

- Public receipt URLs behind reverse proxies require a trusted external base URL/proxy configuration.
- TIN pre-validation against LHDN is not yet wired.
- The buyer form is server-rendered HTML, not Angular.
- Add explicit expiry/revoke controls and test expiry behavior.
- Consider storing only a receipt-token hash and never exposing the plaintext except at creation.

## Stage 6

- Multipart upload has an API-level integration test for CSV ingestion and error-report download; XLSX still has parser-level coverage but no HTTP-level fixture.
- Consolidation payload tax and UBL structure requires official validation.
- Consolidation source-period attribution is not based on receipt issue dates; period handling needs explicit policy.
- Scheduled consolidation should be covered by integration tests and timezone/launch-window tests.
- ExcelJS transitive dependency overrides pass a live npm audit; retain the compatibility test and re-run audits before release.
- Batch duplicate handling updates error reporting in a potentially non-transactional/unverified way and needs review.

## Stage 7

- PDF layout/compliance needs review against LHDN and local legal requirements.
- The official QR/share URL format and required long-ID/UUID fields require confirmation.
- The QR/share URL currently shown in the PDF is gateway-host constructed and may not match LHDN's official share URL contract.
- Notification deliveries need retry/dead-letter integration and persisted delivery records used consistently.
- Webhook delivery, retries, and HMAC replay protection need integration tests.
- Notification records are created, but the Stage 7 worker paths should consistently update them and be independently retryable.
- SMTP configuration should be tenant-specific or explicitly constrained and needs secret-handling review.
- Email recipient consent/privacy and attachment handling need review.
- Notification worker execution should not depend on the stage-specific submission pipeline name.
- The PDF endpoint should require appropriate authorization for production use.
- PDFKit output and QR embedding need visual/format compliance review.

## Cross-stage

- Docker daemon was unavailable for local image verification. CI builds the image and checks `/health` in a running container.
- The lockfile had production and development advisories. Compatible npm updates, ExcelJS transitive overrides (`unzipper` 0.12.5 and `uuid` 11.1.1), and removal of the vulnerable Faker test dependency resolved them; the last successful online audit reported zero findings.
- A new audit attempt on 2026-12-28 could not reach `registry.npmjs.org`; refresh advisory status in connected CI before release. The local dependency/license inventory is in [DEPENDENCY_REVIEW.md](DEPENDENCY_REVIEW.md).
- PostgreSQL support is not implemented.
- Angular dashboard, tenant overview, invoice/error inspector, multipart batch upload, and job retry UI now call gateway APIs. Tenant settings remain read-only; Angular E2E/accessibility checks and HTTP-level XLSX upload coverage remain.
- Browser administration now exchanges an active API key for an eight-hour HttpOnly/SameSite session and enforces a CSRF header on writes. Sessions are process-local; use a single process or sticky routing. Set `ADMIN_COOKIE_SECURE=true` when serving over HTTPS. Bootstrap/API-key provisioning and broader production identity management remain.
- OpenAPI now has operation documentation for all gateway API routes and `/health`. Gateway API tests cover invoice ingest/detail, batch multipart/error download, retry, authentication, and audit creation; more negative-path and reverse-proxy cases remain.
- CI uses Node 22, `npm ci`, SDK/gateway tests, Angular build/unit tests, `npm audit`, and Docker build plus health smoke test.
- [OPERATIONS.md](OPERATIONS.md) documents stopped-service SQLite backup/restore, API-key rotation, alert targets, and a tested offline vault-key rotation command. [SECURITY_REVIEW.md](SECURITY_REVIEW.md) records controls and remaining release gates. [DEPENDENCY_REVIEW.md](DEPENDENCY_REVIEW.md) records the local license inventory. Automated backups, restore automation, monitoring integration, external security assessment, and maintainer/legal license review remain.

## Stage 8

- Angular admin has an API-backed dashboard, read-only tenant view, invoice/error inspector, batch upload, and job retry controls. Tenant editing remains API-only.
- Browser admin uses an API-key exchange for an HttpOnly session and CSRF-protected writes; session state is process-local.
- OpenAPI route schemas and summaries cover the current API surface; keep them synchronized as routes change and add more negative-path contract tests.
- Static Angular serving and Swagger routes still need reverse-proxy/base-path integration tests.
- The Dockerfile now builds and installs runtime workspace dependencies in separate stages; local daemon verification remains outstanding.
- Angular API unit tests are enabled; browser E2E tests and accessibility checks remain.
- Configure Angular production CSP-compatible assets and review CORS/proxy behavior.
