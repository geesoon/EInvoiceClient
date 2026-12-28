# Open-Source LHDN MyInvois Gateway — Technical Implementation Plan

> **Purpose:** This document is a complete, implementation-ready architectural blueprint for an open-source, self-hostable automated e-Invoice submission gateway for Malaysian SMEs integrating with **LHDN MyInvois (API v1.0 / v1.1)**. It is designed to be handed directly to an AI coding agent or engineering team for implementation.

---

## 1. Project Goals & Design Principles

1. **Zero-Friction Self-Hosting:** Deployable as a **single Docker container** with **SQLite** as the default embedded database (zero external dependencies like Redis or RabbitMQ required). Optionally supports **PostgreSQL** via environment variable (`DATABASE_URL`) for high-volume SMEs.
2. **Bring-Your-Own-Credentials (BYOC):** Each SME supplies their own LHDN `Client ID`, `Client Secret`, `TIN`, `BRN`, and X.509 digital certificate (`.pfx`/`.p12`). Credentials and certificates are encrypted at rest using AES-256-GCM.
3. **Abstraction Over Complexity:** SMEs send flat, human-readable JSON, upload CSV/Excel files, or use a Buyer Self-Service QR link. The gateway handles **MSIC/classification mapping, UBL 2.1 serialization, XAdES/JSON digital signing, OAuth token caching, rate-limit backoff, polling, and 72-hour lifecycle tracking**.
4. **Resilient & Asynchronous:** Decouples invoice ingestion from LHDN submission using an internal, database-backed durable job queue and background worker loop.

---

## 2. Recommended Tech Stack (AI Implementation Defaults)

*If the user does not override these, use the following defaults for fast single-container packaging and strong typing:*

* **Backend Runtime:** Node.js (TypeScript) with Fastify/Hono **OR** Python (FastAPI) **OR** Go (single binary). *(Recommended: **TypeScript / Node.js 22** or **Python 3.12 + FastAPI** for easy XML/JSON crypto & UBL 2.1 library support).*
* **Database / ORM:** SQLite (default, WAL mode enabled) with optional PostgreSQL via Drizzle ORM / Prisma (TS) or SQLAlchemy/SQLModel (Python).
* **Frontend Dashboard:** Angular SPA compiled to static assets and served directly by the Fastify backend container.
* **Buyer Portal:** The initial implementation is Fastify-served HTML; it may migrate to Angular or remain a lightweight separate route depending on deployment and UX requirements.
* **PDF Generation:** Lightweight HTML-to-PDF renderer or native PDF library with embedded QR code generation (encoding LHDN's validation URL).
* **Containerization:** Single multi-stage `Dockerfile` + `docker-compose.yml`.

---

## 3. Overall System Architecture

```text
+-----------------------------------------------------------------------------+
|                         UPSTREAM INGESTION (SMEs)                           |
|  [POS / ERP / E-Com]     [Non-Tech SME]           [Walk-in B2C Buyer]       |
|   Simplified REST         CSV/XLSX Upload         QR / Self-Service Web     |
+-----------+---------------------+-------------------------+-----------------+
            |                     |                         |
            v                     v                         v
+-----------------------------------------------------------------------------+
|                SINGLE-CONTAINER OPEN-SOURCE MYINVOIS GATEWAY                |
|                                                                             |
|  +-----------------------+  +-----------------------+  +-----------------+  |
|  | 1. API & Web Gateway  |  | 2. Batch & QR Module  |  | 3. Admin Web UI |  |
|  | - Auth (API Keys)     |  | - CSV/XLSX Parser     |  | - Config / Cert |  |
|  | - Idempotency Guard   |  | - Receipt QR Session  |  | - Logs & Retry  |  |
|  | - Schema Validation   |  | - Consolidation Cron  |  | - PDF Viewer    |  |
|  +-----------+-----------+  +-----------+-----------+  +--------+--------+  |
|              |                          |                       |           |
|              +------------+-------------+-----------------------+           |
|                           v                                                 |
|  +-----------------------------------------------------------------------+  |
|  |                   4. Persistent Data Layer (SQLite/PG)                |  |
|  |   invoices | submission_batches | job_queue | tenant_config | audits  |  |
|  +-------------------------------+---------------------------------------+  |
|                                  |                                          |
|                                  v                                          |
|  +-----------------------------------------------------------------------+  |
|  |              5. Internal Durable Background Worker                    |  |
|  |  [TIN Validator] -> [UBL 2.1 Mapper] -> [X.509 Signer] -> [Submitter] |  |
|  |  [Submission Poller] -> [429 Backoff] -> [Webhook / Email PDF Sender] |  |
|  +-------------------------------+---------------------------------------+  |
+----------------------------------|------------------------------------------+
                                   | HTTPS (OAuth 2.0 + JSON/XML)
                                   v
+-----------------------------------------------------------------------------+
|                    DOWNSTREAM: LHDN MyInvois Platform                       |
|   /connect/token | /validate | /documentsubmissions | /documents/{uuid}     |
+-----------------------------------------------------------------------------+
```

---

## 4. Component Breakdown & Responsibilities

### Component 1: Configuration & Security Vault (`config_vault`)
* **Responsibilities:**
  * Store and manage SME taxpayer profile (Name, TIN, BRN/NRIC, SST No., MSIC Code, Business Activity Description, Address).
  * Manage LHDN environment toggle (`sandbox` vs `production`).
  * Securely encrypt/decrypt `client_id`, `client_secret`, and `.pfx`/`.p12` certificate binary + passphrase at rest using a master `ENCRYPTION_KEY` from env vars.
  * Manage API keys for upstream POS/ERP integrations.

### Component 2: Ingestion API & Idempotency Guard (`ingestion_api`)
* **Responsibilities:**
  * Expose simplified REST endpoints (see Section 6).
  * Validate incoming payloads (currency, line item totals, tax types).
  * Enforce **Idempotency** using an `Idempotency-Key` header or `(tenant_id, invoice_number)` uniqueness check to prevent duplicate LHDN submissions on network retries.
  * Immediately persist records with `einvoice_status = 'PENDING'` and enqueue a background job. Return HTTP `202 Accepted` synchronously.

### Component 3: Batch CSV/Excel Importer & Consolidation Engine (`batch_engine`)
* **Responsibilities:**
  * Parse uploaded `.csv` / `.xlsx` templates into normalized invoice records.
  * Validate row-level errors and generate a downloadable error report before queueing valid rows.
  * **B2C Monthly Consolidation Scheduler:** Collect all unlinked retail/walk-in receipts (`is_b2c_walkin = true`, `einvoice_status = 'WAITING_CONSOLIDATION'`) and merge them into a single consolidated e-Invoice payload (General Public TIN: `EI00000000010`) on a configurable cron schedule (e.g., 1st–7th of the following month).

### Component 4: Buyer Self-Service QR Portal (`buyer_portal`)
* **Responsibilities:**
  * Generate a unique, tamper-evident short link & QR code per receipt (`GET /r/{receipt_token}`).
  * Serve a mobile-friendly web form where walk-in buyers enter their Name, TIN (or NRIC/BRN/Passport), Email, and Phone.
  * Perform instant pre-validation against LHDN's **Validate Taxpayer's TIN** API.
  * Upon submission, lock the receipt out of monthly consolidation and immediately queue it for individual e-Invoice submission.

### Component 5: UBL 2.1 Transformer & Digital Signer (`ubl_signer`)
* **Responsibilities:**
  * Maintain bundled LHDN code tables (MSIC, Classification codes, Tax types, Currency codes, State codes, Unit codes).
  * Map the simplified internal invoice model into strict **OASIS UBL 2.1 JSON** (or XML).
  * Support document types: `01` (Invoice), `02` (Credit Note), `03` (Debit Note), `04` (Refund Note), and self-billed variants (`11`-`14`).
  * Compute SHA-256 document digest, sign with the tenant's X.509 certificate, and attach the `Signature` block per LHDN v1.1 requirements (with toggle for v1.0 unsigned mode in sandbox testing).

### Component 6: LHDN MyInvois HTTP Client (`myinvois_client`)
* **Responsibilities:**
  * **OAuth 2.0 Token Cache:** Call `/connect/token` (`Login as Taxpayer` or `Login as Intermediary`). Cache token in memory/DB and proactively refresh 5 minutes before the 60-minute expiry.
  * **Rate-Limit Handler:** Intercept HTTP `429 Too Many Requests`, parse `Retry-After` header, and apply exponential backoff with jitter.
  * **API Wrappers:**
    * `validateTin(tin, idType, idValue)`
    * `submitDocuments(signedDocs[])`
    * `getSubmission(submissionUid)`
    * `getDocumentDetails(uuid)`
    * `cancelDocument(uuid, reason)` (for 72-hour window)
    * `rejectDocument(uuid, reason)`

### Component 7: Internal Durable Worker & Poller (`job_worker`)
* **Responsibilities:**
  * Poll the internal `job_queue` table using transactional row locking (`SELECT ... FOR UPDATE SKIP LOCKED` on PG, atomic status update on SQLite).
  * Execute jobs by type: `VALIDATE_TIN`, `SUBMIT_DOCUMENT`, `POLL_SUBMISSION`, `CONSOLIDATE_B2C`, `SEND_WEBHOOK`, `SEND_EMAIL_PDF`.
  * Track dead-letter jobs after max retries (e.g., 5 attempts) and surface them clearly in the Web UI for manual retry.

### Component 8: Notification, PDF & Webhook Dispatcher (`notifier`)
* **Responsibilities:**
  * Generate a compliant PDF invoice displaying the **LHDN UUID**, **Validation Date/Time**, and embedded **QR Code** (`{baseUrl}/{uuid}/share/{longId}`).
  * Send outbound HTTP webhooks (`invoice.validated`, `invoice.invalid`, `invoice.cancelled`) signed with HMAC-SHA256.
  * Optional SMTP integration to email validated PDFs directly to buyers.

---

## 5. Core Database Schema (Minimum Viable Entities)

```sql
-- 1. Tenant / SME Configuration (Supports 1 default SME or multiple)
CREATE TABLE tenant_config (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tin TEXT NOT NULL,
  brn_or_id TEXT NOT NULL,
  id_type TEXT NOT NULL,               -- BRN | NRIC | PASSPORT | ARMY
  sst_number TEXT,
  msic_code TEXT NOT NULL,
  environment TEXT NOT NULL,           -- 'sandbox' | 'production'
  encrypted_client_id TEXT NOT NULL,
  encrypted_client_secret TEXT NOT NULL,
  encrypted_cert_pfx BLOB,
  encrypted_cert_pass TEXT,
  webhook_url TEXT,
  webhook_secret TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. Invoices & Lifecycle Tracking
CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  doc_type TEXT NOT NULL DEFAULT '01', -- 01 Invoice, 02 CN, 03 DN, 04 RN
  status TEXT NOT NULL,                -- PENDING | WAITING_CONSOLIDATION | SUBMITTED | VALID | INVALID | CANCELLED
  is_b2c_walkin BOOLEAN DEFAULT 0,
  receipt_token TEXT UNIQUE,           -- For Buyer Self-Service QR link
  buyer_json TEXT,                     -- Buyer TIN/Name/Address JSON
  payload_json TEXT NOT NULL,          -- Simplified invoice payload
  signed_ubl_json TEXT,                -- Exact payload sent to LHDN
  submission_uid TEXT,                 -- From POST /documentsubmissions
  lhdn_uuid TEXT,                      -- Validated UUID
  lhdn_long_id TEXT,                   -- For QR share URL
  validation_errors_json TEXT,
  validated_at DATETIME,
  cancellable_until DATETIME,          -- validated_at + 72 hours
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3. Internal Durable Job Queue (No Redis/RabbitMQ needed)
CREATE TABLE job_queue (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,              -- SUBMIT_DOCUMENT | POLL_SUBMISSION | SEND_WEBHOOK | SEND_EMAIL
  reference_id TEXT NOT NULL,          -- invoice.id or submission_uid
  status TEXT NOT NULL DEFAULT 'QUEUED', -- QUEUED | PROCESSING | COMPLETED | FAILED
  attempts INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 5,
  run_after DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_error TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## 6. Simplified Upstream REST API Contract

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/v1/invoices` | Submit a single simplified JSON invoice (returns `202 Accepted` + `id` + `receipt_token`). |
| `GET` | `/api/v1/invoices/:id` | Retrieve status, `lhdn_uuid`, QR share URL, and validation errors. |
| `POST` | `/api/v1/invoices/:id/cancel` | Cancel a validated invoice (enforces 72-hour window check). |
| `POST` | `/api/v1/invoices/batch-upload` | Upload CSV/XLSX batch file for validation and queueing. |
| `POST` | `/api/v1/tin/validate` | Proxy helper to validate a buyer's TIN via LHDN. |
| `GET` | `/r/:receipt_token` | Public Buyer Self-Service QR web page for walk-in customers. |
| `POST` | `/r/:receipt_token` | Buyer submits TIN details; triggers individual e-Invoice submission. |
| `GET` | `/health` | Container healthcheck endpoint. |

---

## 7. End-to-End Workflows

### Workflow A: Standard B2B / Individual API Submission
1. SME POS/ERP calls `POST /api/v1/invoices` with simplified JSON + `Idempotency-Key`.
2. Gateway validates schema, saves row (`status = 'PENDING'`), enqueues `SUBMIT_DOCUMENT`, returns `202 Accepted`.
3. `job_worker` picks up job:
   * Maps simplified JSON → **UBL 2.1 JSON**.
   * Signs payload with tenant's X.509 certificate.
   * Calls LHDN `POST /documentsubmissions`.
   * Updates `status = 'SUBMITTED'`, saves `submission_uid`, enqueues `POLL_SUBMISSION` (`run_after = +10s`).
4. `job_worker` polls `GET /documentsubmissions/{submission_uid}`:
   * If `InProgress`, reschedule `POLL_SUBMISSION` with backoff (`+15s`, `+30s`, `+60s`).
   * If `Valid`, save `lhdn_uuid`, `lhdn_long_id`, `validated_at`, `cancellable_until (+72h)`, set `status = 'VALID'`, enqueue `SEND_WEBHOOK` & `SEND_EMAIL_PDF`.
   * If `Invalid`, save `validation_errors_json`, set `status = 'INVALID'`, enqueue `SEND_WEBHOOK`.

### Workflow B: Walk-In B2C (QR Self-Service + Monthly Consolidation)
1. Retail POS sends receipt with `is_b2c_walkin: true`.
2. Gateway saves `status = 'WAITING_CONSOLIDATION'`, generates `receipt_token`, returns QR URL (`https://{host}/r/{receipt_token}`).
3. **Path 1 (Buyer Requests e-Invoice):** Buyer scans QR, submits TIN/BRN/NRIC. Gateway validates TIN, updates `buyer_json`, switches `status = 'PENDING'`, and runs **Workflow A**.
4. **Path 2 (Buyer Does Not Request):** At month-end, the **Consolidation Cron** groups all remaining `WAITING_CONSOLIDATION` receipts into one consolidated UBL 2.1 payload (using General Public TIN `EI00000000010`) and runs **Workflow A**.

---

## 8. Phased Implementation Roadmap (For AI Execution)

1. **Phase 1 — Foundation:** Project scaffold, Docker setup, SQLite/PG schema & migrations, `config_vault` encryption helper, and `/health` endpoint.
2. **Phase 2 — MyInvois Core:** `myinvois_client` (OAuth token caching + 429 retry), `ubl_signer` (Invoice `01` UBL 2.1 JSON mapper + X.509 signing), and bundled LHDN code tables.
3. **Phase 3 — Async Pipeline:** `ingestion_api`, `job_queue` durable worker, `SUBMIT_DOCUMENT` + `POLL_SUBMISSION` loop, and 72-hour cancellation endpoint.
4. **Phase 4 — SME & Public Features:** Buyer Self-Service QR portal (`/r/:token`), CSV/XLSX batch importer, B2C consolidation scheduler, and webhook/PDF email notifier.
5. **Phase 5 — Admin Web UI & Docs:** Clean web dashboard (settings, certificate upload, invoice status table, manual retry, error inspector), OpenAPI/Swagger spec, and `README.md` with Docker quickstart.

### 8.1 Implementation Progress (Repository Snapshot)

The repository is an evolving implementation rather than a completed gateway. The status below describes code in this workspace and is intentionally stricter than “phase complete”:

| Stage | Status | Implemented | Remaining / revisit |
|---|---|---|---|
| 0 — Baseline | Foundation present | npm workspaces, gateway package, SDK retained at root, Docker/Compose skeleton | Monorepo conventions and CI need hardening |
| 1 — Foundation | Implemented foundation | Fastify, SQLite WAL, migrations, `/health`, AES-256-GCM vault, tenant/API-key routes | PostgreSQL, full vault lifecycle, production auth hardening |
| 2 — MyInvois Core client | Implemented foundation | OAuth cache, refresh margin, timeout/cancellation, 429/backoff/retry and API wrapper methods | Tenant credential wiring, official contract/response fixtures, token multi-process behavior |
| 3 — UBL/signing | **Draft / blocked** | Basic simplified-invoice schema, Invoice `01`-shaped JSON mapper, PFX extraction, draft RSA signing | Official LHDN UBL 2.1/XAdES/JSON/XML requirements, sandbox fixtures, code tables and full document types |
| 4 — Async ingestion/pipeline | Partial | Invoice ingest, idempotency, SQLite queue, worker, polling and cancellation-window scaffolding | Live submission blocked; cancellation OAuth, crash recovery, dead-letter UI/API and stronger status/error handling |
| 5 — QR buyer portal | Partial | Receipt creation, hashed receipt tokens, QR data URL, HTML receipt form, claim lock and queueing | Angular buyer UI, external base URL/trusted proxy, LHDN TIN pre-validation, expiry/revoke |
| 6 — Batch/consolidation | Partial | CSV/XLSX parsing, row validation, error report, batch import records, reentrant consolidation and cron | Multipart HTTP integration test, period policy, official consolidated UBL/tax validation, npm audit review |
| 7 — Notification/PDF | Partial | PDF generation, PDF endpoint, QR embedding, HMAC-SHA256 webhook signing, SMTP/PDF email and notification records | Notification delivery lifecycle/retries, replay protection, official share URL, PDF compliance, authorization |
| 8 — Angular UI/docs | Foundation | Angular routed shell, `/admin/`, `/docs` Swagger UI, README/Docker quickstart | Admin API integration, real authentication/CSRF, complete route schemas, Docker verification, UI tests |
| 9 — Live certification | **Sequenced / blocked** | Mocked OAuth/TIN/submit/poll/cancel orchestration and official public fixtures | Real sandbox credentials/PFX and accepted live signing/submission evidence |
| 10 — Pipeline hardening | Partial | Stale SQLite processing lease recovery, admin job listing/manual retry and audit migration | PostgreSQL/`SKIP LOCKED`, broader retry/dead-letter operations and operational tests |
| 11 — User-facing completion | Partial | Angular dashboard, tenant overview, invoice/error inspector, batch upload, job/dead-letter listing and retry now use gateway APIs; browser API keys exchange for HttpOnly SameSite sessions with CSRF protection | Buyer TIN pre-validation/base URL, editable tenant settings, batch multipart integration tests, consolidation period policy, notification delivery lifecycle; browser sessions are process-local |

### 8.2 Remaining work beyond the original 5 phases

The original roadmap is exhausted, but the implementation is not release-ready. The next work should be organised as revisit/release stages rather than additional feature labels:

#### Stage 9 — Stage 3 certification and live E-Invoice enablement

1. Provide official LHDN UBL 2.1, signing, and representative sandbox payload documentation.
2. Replace or isolate the draft mapper/signing implementation.
3. Validate PFX/P12, certificate chain, canonicalization, signature block and submission envelope in sandbox.
4. Enable live Stage 4 submission only after official fixtures pass.
5. Add invoice `02`–`04` and self-billed variants only after document `01` is certified.

Deferred live certification sequence:

1. Acquire OAuth access token.
2. Validate a buyer/sandbox TIN.
3. Submit a signed Invoice JSON document.
4. Poll the submission until terminal or maximum retry.
5. Cancel the valid sandbox document within the permitted window.

This sequence is not complete until performed against sandbox credentials and a sandbox PFX/P12, and must remain disabled in normal gateway startup until Stage 3 certification passes.

#### Stage 10 — Pipeline hardening

1. Complete cancellation/rejection worker OAuth and official request envelopes.
2. Add worker crash/recovery, duplicate-claim, retry/dead-letter and poll-reschedule tests.
3. Define retryable versus terminal LHDN errors.
4. Add PostgreSQL support and `SKIP LOCKED` if selected.
5. Add audit events, backup/restore and operational runbooks.

#### Stage 11 — User-facing completion

1. Integrate Angular tenant, invoice, batch, retry and error-inspector screens. **Implemented as an initial API-backed admin slice.** Tenant settings are read-only; changes still use the API.
2. Replace API-key-only browser administration with a session/CSRF or equivalent production authentication design. **Implemented:** API key is exchanged at sign-in for an eight-hour HttpOnly/SameSite session cookie; unsafe requests require a CSRF header. Set `ADMIN_COOKIE_SECURE=true` when serving over HTTPS. Sessions are in-memory and do not support multiple gateway processes without sticky routing.
3. Wire buyer TIN pre-validation and external base URL handling.
4. Complete batch multipart integration and consolidation period policy. The UI now submits multipart CSV/XLSX uploads; integration coverage and explicit period policy remain.
5. Complete PDF/webhook/SMTP retry and delivery lifecycle.

#### Stage 12 — Production release and operations

Progress: npm lockfile install and dependency remediation completed; the last successful online audit reported zero findings, but the 2026-12-28 refresh could not reach the npm registry. CI covers SDK/gateway tests, Angular build/tests, low-severity-or-higher audit findings, and Docker build plus health smoke test. All current gateway API routes and `/health` have OpenAPI operations, and an API-level flow covers invoice, batch, retry, and audit behavior. `docs/OPERATIONS.md` records backup/restore and API-key rotation, and a tested command re-encrypts tenant vault fields. `docs/DEPENDENCY_REVIEW.md` records the lockfile license inventory and limitations. Compose config parses locally. The Docker daemon was unavailable in this workspace, so image build/runtime were not verified here.

1. Complete Docker daemon/Compose validation and the single-container packaging path. **Image build and runtime smoke test are delegated to CI; local daemon verification remains.**
2. Complete dependency audit remediation and supply-chain/license review. **The last successful online audit reported zero findings; the current advisory refresh is blocked by registry DNS failure. A local lockfile license inventory is recorded; maintainer/legal license review remains.**
3. Add CI: SDK tests, gateway tests, Angular build/tests, migrations and container build. **Implemented; migration execution is covered through gateway tests.**
4. Add OpenAPI route schemas and end-to-end API tests. **All `/api/v1` routes and `/health` now have tagged operation summaries, auth schemes, request/response contracts, and a catalog assertion. API-level tests cover ingestion, listing/detail, multipart batch/error download, retry, auth, and audit effects. Further contract edge cases remain.**
5. Add [security review notes](SECURITY_REVIEW.md), operations documentation for backup/restore, and a tested SQLite vault-key rotation command. External security assessment, automated backup scheduling, monitoring/alert integration, and accessibility review remain.
6. Perform sandbox/production launch validation only after Stage 9 certification.

The detailed unresolved-item checklist is maintained in [gateway_caveats.md](gateway_caveats.md).
