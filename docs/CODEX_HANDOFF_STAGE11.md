# Codex Handoff — Continue after Stage 10

## Objective

Continue the implementation of the open-source LHDN MyInvois gateway. Stop at the end of Stage 10 for this handoff. Do not claim that Stage 3/UBL signing or live MyInvois submission is production-certified unless official sandbox acceptance evidence exists.

## Repository and architecture

- Repository root: `/Users/geesoon/projects/EInvoiceClient`
- Existing SDK package remains at repository root.
- Gateway workspace: `apps/gateway`
- Angular workspace: `apps/admin`
- Backend: Fastify, TypeScript, SQLite WAL, npm workspaces.
- Gateway entry: `apps/gateway/src/index.ts`
- Gateway routes/application: `apps/gateway/src/app.ts`
- Queue worker: `apps/gateway/src/jobWorker.ts`
- Submission pipeline: `apps/gateway/src/submissionPipeline.ts`
- Official fixture mapper: `apps/gateway/src/officialInvoiceMapper.ts`

Run:

```bash
npm run build --workspace=@geesoon/einvoice-gateway
npm test --workspace=@geesoon/einvoice-gateway
npm run build --workspace=admin
npm test -- --runInBand
```

Do not start from `dist/` or commit generated files unless the repository convention requires them.

## Completed through Stage 10

### Stage 0

- npm monorepo/workspaces.
- Gateway and Angular app scaffolds.
- Docker/Compose skeleton.

### Stage 1

- Fastify gateway.
- SQLite WAL.
- Migration framework.
- `/health`.
- AES-256-GCM vault helpers.
- Tenant and API-key routes.

### Stage 2

- OAuth token caching and refresh margin.
- Request timeout/cancellation.
- 429 and retry/backoff handling.
- MyInvois API wrapper surface.

### Stage 3

- Draft simplified-invoice mapper.
- Draft PFX/P12 extraction.
- Draft RSA signing code.
- Official public Invoice 1.1 JSON/XML fixtures downloaded.
- Official-template-based JSON mapper foundation.

Stage 3 is draft/blocked, not certified.

### Stage 4

- Invoice ingestion and idempotency.
- SQLite durable queue and worker.
- Submission/polling/cancellation-window scaffolding.
- Live submission remains blocked by Stage 3.

### Stage 5

- B2C receipt creation.
- Hashed high-entropy receipt tokens.
- Receipt lookup/claim routes.
- QR data URL and server-rendered buyer HTML.
- LHDN buyer TIN pre-validation is not wired.

### Stage 6

- CSV/XLSX parsing and row validation.
- Batch import/error report foundations.
- Reentrant monthly consolidation.
- Configurable cron.

### Stage 7

- PDF generation/PDF route.
- HMAC-SHA256 webhook signing.
- SMTP/PDF email foundations.
- Notification records.

### Stage 8

- Angular routed foundation.
- `/admin/`.
- Swagger `/docs`.
- README/Docker quickstart foundation.

### Stage 9

- Mocked live sequence orchestrator:
  1. OAuth login
  2. TIN validation
  3. signed JSON submission
  4. submission polling
  5. cancellation
- Submit request wrapper fixed to send `{ documents: [...] }`.
- Official public fixtures stored locally.
- Live credentials and real PFX have not been provided or tested.

### Stage 10

- Stale `PROCESSING` leases older than five minutes are returned to `QUEUED`.
- Admin job listing and manual retry routes exist.
- Audit event table and migration are present.
- SQLite pipeline hardening tests pass.

The live sequence test is mocked. Do not interpret it as sandbox acceptance.

## Official grounding

Use these as current official source material:

- SDK home: https://sdk.myinvois.hasil.gov.my/
- E-Invoice APIs: https://sdk.myinvois.hasil.gov.my/einvoicingapi/
- Platform APIs: https://sdk.myinvois.hasil.gov.my/api/
- Document types: https://sdk.myinvois.hasil.gov.my/types/
- Invoice 1.1: https://sdk.myinvois.hasil.gov.my/documents/invoice-v1-1/
- Signature: https://sdk.myinvois.hasil.gov.my/signature/
- Signature creation: https://sdk.myinvois.hasil.gov.my/signature-creation/
- JSON signature creation: https://sdk.myinvois.hasil.gov.my/signature-creation-json/
- Official samples: https://sdk.myinvois.hasil.gov.my/sample
- Codes: https://sdk.myinvois.hasil.gov.my/codes/
- Validations: https://sdk.myinvois.hasil.gov.my/document-validation-rules/
- FAQ/environment URLs: https://sdk.myinvois.hasil.gov.my/faq/

Local official fixtures:

- `apps/gateway/test-fixtures/myinvois/invoice-1.1.json`
- `apps/gateway/test-fixtures/myinvois/invoice-1.1-signed.json`
- `apps/gateway/test-fixtures/myinvois/invoice-1.1.xml`
- `apps/gateway/src/fixtures/invoice-1.1.json`

Public official links for the primary fixtures:

- https://sdk.myinvois.hasil.gov.my/files/sdksamples/1.1-Invoice-Sample.json
- https://sdk.myinvois.hasil.gov.my/files/sample-ul-invoice-2.1-signed.min.json
- https://sdk.myinvois.hasil.gov.my/files/sdksamples/1.1-Invoice-Sample.xml

Official endpoints confirmed in SDK pages:

- `POST /connect/token`
- `GET /api/v1.0/taxpayer/validate/{tin}?idType=&idValue=`
- `POST /api/v1.0/documentsubmissions/`
- `GET /api/v1.0/documentsubmissions/{submissionUid}?pageNo=&pageSize=`
- `PUT /api/v1.0/documents/state/{UUID}/state`
- `GET /api/v1.0/documents/{uuid}/details`

Treat SDK pages and downloaded payloads as source-of-truth candidates, but verify live behavior against sandbox. Public page text can change or lag; do not hard-code assumptions without tests.

## Deferred live sandbox sequence

This sequence is intentional and must be tested later:

1. OAuth login.
2. TIN validation.
3. Submit signed Invoice JSON.
4. Poll submission.
5. Cancel valid sandbox document.

No live credentials or PFX are in this handoff. Never commit or paste production credentials, client secrets, PFX/P12 files or passphrases.

Minimum local sandbox setup when credentials are available:

- Sandbox client ID.
- Sandbox client secret.
- Sandbox PFX/P12.
- PFX passphrase.
- Taxpayer TIN/BRN.
- Intermediary/on-behalf-of values only if using that flow.

Recommended environment-variable approach:

```text
MYINVOIS_SANDBOX_CLIENT_ID
MYINVOIS_SANDBOX_CLIENT_SECRET
MYINVOIS_SANDBOX_PFX_PATH
MYINVOIS_SANDBOX_PFX_PASSPHRASE
MYINVOIS_SANDBOX_TIN
MYINVOIS_SANDBOX_BRN
MYINVOIS_SANDBOX_ID_TYPE
MYINVOIS_SANDBOX_ID_VALUE
```

Use a local ignored `.env.sandbox` or OS environment variables. Add the file to `.gitignore`.

## Codex next tasks

Codex should begin at Stage 11 unless the user specifically asks for Stage 9 live certification first.

### Stage 9 live certification — only when credentials arrive

1. Replace draft signing/submission gate with a sandbox-certified implementation.
2. Use real PFX/P12 certificate profile and official XAdES requirements.
3. Run OAuth login.
4. Run TIN validation.
5. Submit signed Invoice JSON.
6. Poll submission.
7. Cancel valid document.
8. Record accepted fixture/hash/signature and document response without storing secrets.
9. Do not enable normal live submission until these checks pass.

### Stage 11 — user-facing completion

1. Integrate Angular tenant and invoice views with real gateway APIs.
2. Add invoice status table, validation error inspector, batch upload, job/dead-letter list and retry controls.
3. Replace API-key-only browser admin with a production browser authentication design (session/CSRF or equivalent).
4. Wire buyer TIN pre-validation with caching policy.
5. Configure external public base URL/trusted proxy handling.
6. Complete batch multipart HTTP integration.
7. Complete consolidation period policy and official payload/tax validation.
8. Complete PDF/webhook/SMTP retry/delivery lifecycle.

### Stage 12 — release/operations

1. Docker/Compose build and runtime verification.
2. Dependency audit remediation.
3. CI for SDK, gateway, Angular and container builds.
4. Complete OpenAPI route schemas and e2e tests.
5. Secret rotation, backup/restore, monitoring and security review.
6. Angular unit/e2e/accessibility tests.

## Known caveats Codex must preserve

Read [gateway_caveats.md](gateway_caveats.md) before changes. The most important blockers:

- Stage 3 signing is draft-only.
- Official public payload fixtures are structural evidence, not sandbox acceptance.
- The official-template mapper patches selected fields and leaves sample-specific values.
- Live submission/polling is blocked.
- Cancellation worker OAuth and official request wiring remain pending.
- PostgreSQL support is absent.
- Angular is a foundation, not integrated.
- OpenAPI metadata is incomplete.
- Docker daemon was unavailable in prior sessions.
- npm audit findings must be reassessed.
- Public receipt URL/reverse proxy handling needs external base URL configuration.
- Multipart upload needs HTTP integration tests.
- Consolidation payload and period policy need official validation.
- Notification delivery lifecycle/retry needs stronger implementation.
- Admin API authentication and CSRF require production design.

## Editing instructions for Codex

- Make surgical changes and preserve existing SDK behavior.
- Reuse existing patterns and run the smallest relevant tests.
- Do not change, reveal or commit credentials/secrets.
- Do not delete user changes or unrelated `.DS_Store` changes.
- Do not claim live correctness from unit tests or public fixtures.
- Update `gateway_caveats.md`, the implementation plan and tests when assumptions are resolved.
- Add tests for behavior changes; do not add tests that only restate constants.
- For official UBL/signing work, prefer XML or JSON MVP only after selecting and documenting it; do not silently implement both.
- Ground external assumptions in the official URLs above and record SDK page/retrieval date in relevant fixture or caveat notes.

## Suggested first Codex prompt

```text
Continue this repository from docs/CODEX_HANDOFF_STAGE11.md.

Before coding, read:
- docs/CODEX_HANDOFF_STAGE11.md
- docs/gateway_caveats.md
- docs/open_source_lhdn_myinvois_gateway_implementation_plan.md

Begin with Stage 11, unless Stage 9 live credentials are already available locally.
Do not run or enable live MyInvois submission until Stage 3 sandbox certification is complete.
Add focused tests and report validation commands/results.
```
