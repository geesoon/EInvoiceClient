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

- Multipart upload needs an HTTP integration test.
- Consolidation payload tax and UBL structure requires official validation.
- Consolidation source-period attribution is not based on receipt issue dates; period handling needs explicit policy.
- Scheduled consolidation should be covered by integration tests and timezone/launch-window tests.
- ExcelJS dependency tree reports npm audit findings.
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

- Docker daemon was unavailable for image verification.
- npm audit reports 5 dependency findings; investigate and remediate before release.
- Current npm audit count may change after workspace dependency updates; do not publish from a stale audit result.
- PostgreSQL support is not implemented.
- Angular UI, OpenAPI/Swagger, and production authentication hardening remain later work.
- Stage 8 and release docs should include secret rotation and backup/restore procedures.

## Stage 8

- Angular admin is a routed foundation; tenant, invoice, batch, retry, and error-inspector screens need API integration.
- Admin API authentication currently uses API keys; production browser session/CSRF/authentication needs design.
- OpenAPI currently documents gateway metadata but route schemas/descriptions are incomplete.
- Static Angular serving and Swagger routes need reverse-proxy/base-path integration tests.
- Angular output and gateway Docker image copy/build paths need Docker daemon verification.
- Add Angular unit/e2e tests and accessibility checks.
- Configure Angular production CSP-compatible assets and review CORS/proxy behavior.
