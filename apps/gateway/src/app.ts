import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import Fastify, { FastifyInstance } from "fastify";
import { z } from "zod";
import { GatewayConfig } from "./config.js";
import { encryptSecret } from "./vault.js";
import { simplifiedInvoiceSchema } from "./ublMapper.js";
import QRCode from "qrcode";
import multipart from "@fastify/multipart";
import { parseBatchFile, validateBatchRows } from "./batchImport.js";
import { runConsolidation } from "./consolidation.js";
import { generateInvoicePdf } from "./pdfInvoice.js";
import fastifyStatic from "@fastify/static";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

export function apiKeyHash(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

function constantTimeHexEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

const tenantSchema = z.object({
  name: z.string().min(1),
  tin: z.string().min(1),
  brnOrId: z.string().min(1),
  idType: z.enum(["BRN", "NRIC", "PASSPORT", "ARMY"]),
  sstNumber: z.string().optional(),
  msicCode: z.string().min(1),
  environment: z.enum(["sandbox", "production"]),
  clientId: z.string().optional(),
  clientSecret: z.string().optional(),
  certificatePfxBase64: z.string().optional(),
  certificatePassphrase: z.string().optional(),
  webhookUrl: z.string().url().optional(),
  webhookSecret: z.string().optional()
});

export function buildApp(config: GatewayConfig, database: DatabaseSync): FastifyInstance {
  const app = Fastify({ logger: true });
  app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024 } });
  app.register(swagger, {
    openapi: {
      info: {
        title: "E-Invoice Gateway API",
        description: "Open-source LHDN MyInvois gateway",
        version: "0.1.0"
      }
    }
  });
  app.register(swaggerUi, { routePrefix: "/docs", uiConfig: { docExpansion: "list" } });
  const sourceDir = dirname(fileURLToPath(import.meta.url));
  app.register(fastifyStatic, {
    root: resolve(sourceDir, "../../admin/dist/admin/browser"),
    prefix: "/admin/",
    wildcard: false,
    decorateReply: false
  });
  app.get("/admin", async (_request, reply) => reply.redirect("/admin/"));
  app.get("/admin/*", async (_request, reply) => {
    return reply.sendFile("index.html");
  });
  const bootstrapHash = apiKeyHash(config.bootstrapApiKey);
  const existing = database.prepare("SELECT 1 FROM api_keys WHERE key_hash = ?").get(bootstrapHash) as { "1": number } | undefined;
  if (!existing) {
    database.prepare(
      "INSERT INTO api_keys (id, name, key_hash) VALUES (?, ?, ?)"
    ).run(randomUUID(), "bootstrap", bootstrapHash);
  }

  app.get("/health", async () => ({
    status: "ok",
    database: "connected",
    migrations: database.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get()
  }));

  app.addHook("onRequest", async (request, reply) => {
    if (
      !request.url.startsWith("/api/v1/admin")
      && !request.url.startsWith("/api/v1/invoices")
      && !request.url.startsWith("/api/v1/receipts")
      && !request.url.startsWith("/api/v1/batches")
      && !request.url.startsWith("/api/v1/consolidation")
      && request.url !== "/api/v1/tin/validate"
    ) return;
    const apiKey = request.headers["x-api-key"];
    if (typeof apiKey !== "string") {
      await reply.code(401).send({ error: "API key required" });
      return;
    }
    const suppliedHash = apiKeyHash(apiKey);
    const rows = database.prepare(
      "SELECT key_hash FROM api_keys WHERE active = 1"
    ).all() as Array<{ key_hash: string }>;
    const authorized = rows.some((row) => constantTimeHexEqual(suppliedHash, row.key_hash));
    if (!authorized) {
      await reply.code(401).send({ error: "Invalid API key" });
    }
  });

  app.post("/api/v1/admin/tenant", async (request, reply) => {
    const parsed = tenantSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid tenant configuration", issues: parsed.error.issues });
    }
    const value = parsed.data;
    const encryptedPfx = value.certificatePfxBase64
      ? Buffer.from(encryptSecret(value.certificatePfxBase64, config.encryptionKey))
      : null;
    database.prepare(`
      INSERT INTO tenant_config (
        id, name, tin, brn_or_id, id_type, sst_number, msic_code, environment,
        encrypted_client_id, encrypted_client_secret, encrypted_cert_pfx,
        encrypted_cert_pass, webhook_url, webhook_secret, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        tin = excluded.tin,
        brn_or_id = excluded.brn_or_id,
        id_type = excluded.id_type,
        sst_number = excluded.sst_number,
        msic_code = excluded.msic_code,
        environment = excluded.environment,
        encrypted_client_id = excluded.encrypted_client_id,
        encrypted_client_secret = excluded.encrypted_client_secret,
        encrypted_cert_pfx = excluded.encrypted_cert_pfx,
        encrypted_cert_pass = excluded.encrypted_cert_pass,
        webhook_url = excluded.webhook_url,
        webhook_secret = excluded.webhook_secret,
        updated_at = datetime('now')
    `).run(
      "default",
      value.name,
      value.tin,
      value.brnOrId,
      value.idType,
      value.sstNumber ?? null,
      value.msicCode,
      value.environment,
      value.clientId ? encryptSecret(value.clientId, config.encryptionKey) : null,
      value.clientSecret ? encryptSecret(value.clientSecret, config.encryptionKey) : null,
      encryptedPfx,
      value.certificatePassphrase ? encryptSecret(value.certificatePassphrase, config.encryptionKey) : null,
      value.webhookUrl ?? null,
      value.webhookSecret ? encryptSecret(value.webhookSecret, config.encryptionKey) : null
    );
    return reply.code(201).send({ id: "default", status: "configured" });
  });

  app.get("/api/v1/admin/tenant", async (_request, reply) => {
    const tenant = database.prepare(`
      SELECT id, name, tin, brn_or_id, id_type, sst_number, msic_code, environment,
             encrypted_client_id, encrypted_client_secret, encrypted_cert_pfx,
             encrypted_cert_pass, webhook_url, webhook_secret, created_at, updated_at
      FROM tenant_config WHERE id = 'default'
    `).get() as Record<string, unknown> | undefined;
    if (!tenant) return reply.code(404).send({ error: "Tenant not configured" });

    return {
      id: tenant.id,
      name: tenant.name,
      tin: tenant.tin,
      brnOrId: tenant.brn_or_id,
      idType: tenant.id_type,
      sstNumber: tenant.sst_number,
      msicCode: tenant.msic_code,
      environment: tenant.environment,
      hasClientId: Boolean(tenant.encrypted_client_id),
      hasClientSecret: Boolean(tenant.encrypted_client_secret),
      hasCertificate: Boolean(tenant.encrypted_cert_pfx),
      hasCertificatePassphrase: Boolean(tenant.encrypted_cert_pass),
      webhookUrl: tenant.webhook_url,
      hasWebhookSecret: Boolean(tenant.webhook_secret),
      createdAt: tenant.created_at,
      updatedAt: tenant.updated_at
    };
  });

  app.post("/api/v1/admin/api-keys", async (_request, reply) => {
    const key = randomBytes(32).toString("base64url");
    const id = randomUUID();
    database.prepare(
      "INSERT INTO api_keys (id, name, key_hash) VALUES (?, ?, ?)"
    ).run(id, "generated", apiKeyHash(key));
    return reply.code(201).send({ id, key });
  });

  app.delete<{ Params: { id: string } }>("/api/v1/admin/api-keys/:id", async (request, reply) => {
    const result = database.prepare(`
      UPDATE api_keys
      SET active = 0, revoked_at = datetime('now')
      WHERE id = ? AND active = 1
    `).run(request.params.id);
    if (Number((result as unknown as { changes: number }).changes) === 0) {
      return reply.code(404).send({ error: "API key not found" });
    }
    return reply.code(204).send();
  });

  app.post("/api/v1/invoices", async (request, reply) => {
    const parsed = simplifiedInvoiceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid invoice", issues: parsed.error.issues });
    }
    const invoice = parsed.data;
    const idempotencyKey = request.headers["idempotency-key"];
    if (idempotencyKey !== undefined && typeof idempotencyKey !== "string") {
      return reply.code(400).send({ error: "Invalid Idempotency-Key header" });
    }
    if (typeof idempotencyKey === "string") {
      const existing = database.prepare(
        "SELECT id FROM invoices WHERE tenant_id = 'default' AND idempotency_key = ?"
      ).get(idempotencyKey) as { id: string } | undefined;
      if (existing) {
        return reply.code(202).send({ id: existing.id, status: "accepted" });
      }
    }

    const id = randomUUID();
    try {
      database.prepare(`
        INSERT INTO invoices (
          id, tenant_id, invoice_number, idempotency_key, doc_type, status, payload_json
        ) VALUES (?, 'default', ?, ?, ?, 'PENDING', ?)
      `).run(
        id,
        invoice.invoiceNumber,
        typeof idempotencyKey === "string" ? idempotencyKey : null,
        invoice.documentType,
        JSON.stringify(invoice)
      );
      database.prepare(`
        INSERT INTO job_queue (id, job_type, reference_id)
        VALUES (?, 'SUBMIT_DOCUMENT', ?)
      `).run(randomUUID(), id);
    } catch (error) {
      const duplicate = database.prepare(
        "SELECT id FROM invoices WHERE tenant_id = 'default' AND invoice_number = ?"
      ).get(invoice.invoiceNumber) as { id: string } | undefined;
      if (duplicate) return reply.code(409).send({ error: "Invoice number already exists", id: duplicate.id });
      throw error;
    }
    return reply.code(202).send({ id, status: "PENDING" });
  });

  app.get<{ Params: { id: string } }>("/api/v1/invoices/:id", async (request, reply) => {
    const invoice = database.prepare(`
      SELECT id, status, submission_uid, lhdn_uuid, lhdn_long_id,
             validation_errors_json, validated_at, cancellable_until, created_at, updated_at
      FROM invoices WHERE id = ? AND tenant_id = 'default'
    `).get(request.params.id) as Record<string, unknown> | undefined;
    if (!invoice) return reply.code(404).send({ error: "Invoice not found" });
    return {
      id: invoice.id,
      status: invoice.status,
      submissionUid: invoice.submission_uid,
      lhdnUuid: invoice.lhdn_uuid,
      lhdnLongId: invoice.lhdn_long_id,
      validationErrors: invoice.validation_errors_json
        ? JSON.parse(String(invoice.validation_errors_json))
        : null,
      validatedAt: invoice.validated_at,
      cancellableUntil: invoice.cancellable_until,
      createdAt: invoice.created_at,
      updatedAt: invoice.updated_at
    };
  });

  app.get<{ Params: { id: string } }>("/api/v1/invoices/:id/pdf", async (request, reply) => {
    const invoice = database.prepare(`
      SELECT id, invoice_number, status, payload_json, lhdn_uuid, validated_at
      FROM invoices WHERE id = ? AND tenant_id = 'default'
    `).get(request.params.id) as Record<string, unknown> | undefined;
    if (!invoice) return reply.code(404).send({ error: "Invoice not found" });
    const payload = simplifiedInvoiceSchema.parse(JSON.parse(String(invoice.payload_json)));
    const pdf = await generateInvoicePdf({
      invoiceNumber: payload.invoiceNumber,
      supplierName: payload.supplier.name,
      buyerName: payload.buyer.name,
      status: String(invoice.status),
      lhdnUuid: invoice.lhdn_uuid == null ? null : String(invoice.lhdn_uuid),
      validatedAt: invoice.validated_at == null ? null : String(invoice.validated_at),
      shareUrl: invoice.lhdn_uuid
        ? `${request.protocol}://${request.hostname}/${String(invoice.lhdn_uuid)}`
        : null,
      lines: payload.lines,
      payableAmount: payload.payableAmount,
      currencyCode: payload.currencyCode
    });
    reply.header("content-type", "application/pdf");
    reply.header("content-disposition", `inline; filename="${payload.invoiceNumber}.pdf"`);
    return pdf;
  });

  app.get("/api/v1/admin/jobs", async (_request, reply) => {
    return {
      jobs: database.prepare(`
        SELECT id, job_type, reference_id, status, attempts, max_attempts,
               run_after, locked_at, last_error, created_at, updated_at
        FROM job_queue
        ORDER BY created_at DESC
        LIMIT 200
      `).all()
    };
  });

  app.post<{ Params: { id: string } }>("/api/v1/admin/jobs/:id/retry", async (request, reply) => {
    const result = database.prepare(`
      UPDATE job_queue
      SET status = 'QUEUED', attempts = 0, run_after = datetime('now'),
          locked_at = NULL, locked_by = NULL, last_error = NULL,
          updated_at = datetime('now')
      WHERE id = ? AND status IN ('FAILED', 'QUEUED')
    `).run(request.params.id) as unknown as { changes: number };
    if (result.changes !== 1) {
      return reply.code(404).send({ error: "Failed or queued job not found" });
    }
    database.prepare(`
      INSERT INTO audit_events (id, entity_type, entity_id, event_type, details_json)
      VALUES (?, 'job', ?, 'MANUAL_RETRY', '{}')
    `).run(randomUUID(), request.params.id);
    return reply.code(202).send({ id: request.params.id, status: "QUEUED" });
  });

  app.post<{ Params: { id: string }; Body: { reason?: string } }>("/api/v1/invoices/:id/cancel", async (request, reply) => {
    const invoice = database.prepare(`
      SELECT id, status, validated_at, cancellable_until
      FROM invoices WHERE id = ? AND tenant_id = 'default'
    `).get(request.params.id) as Record<string, unknown> | undefined;
    if (!invoice) return reply.code(404).send({ error: "Invoice not found" });
    const reason = request.body?.reason;
    if (typeof reason !== "string" || reason.trim().length === 0) {
      return reply.code(400).send({ error: "Cancellation reason is required" });
    }
    if (!invoice.validated_at || !invoice.cancellable_until
      || Date.parse(String(invoice.cancellable_until)) <= Date.now()) {
      return reply.code(409).send({ error: "Invoice is outside the 72-hour cancellation window" });
    }
    if (invoice.status !== "VALID") {
      return reply.code(409).send({ error: "Only VALID invoices can be cancelled" });
    }
    database.prepare(`
      INSERT INTO job_queue (id, job_type, reference_id, last_error)
      VALUES (?, 'CANCEL_DOCUMENT', ?, ?)
    `).run(randomUUID(), String(invoice.id), JSON.stringify({ reason }));
    database.prepare("UPDATE invoices SET status = 'CANCEL_REQUESTED', updated_at = datetime('now') WHERE id = ?")
      .run(String(invoice.id));
    return reply.code(202).send({ id: invoice.id, status: "CANCEL_REQUESTED" });
  });

  app.post("/api/v1/receipts/b2c", async (request, reply) => {
    const parsed = simplifiedInvoiceSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid receipt", issues: parsed.error.issues });
    }
    const invoice = parsed.data;
    const id = randomUUID();
    const token = randomBytes(32).toString("base64url");
    const tokenHash = apiKeyHash(token);
    database.exec("BEGIN");
    try {
      database.prepare(`
        INSERT INTO invoices (
          id, tenant_id, invoice_number, doc_type, status, is_b2c_walkin, payload_json
        ) VALUES (?, 'default', ?, ?, 'WAITING_CONSOLIDATION', 1, ?)
      `).run(id, invoice.invoiceNumber, invoice.documentType, JSON.stringify(invoice));
      database.prepare(`
        INSERT INTO receipt_links (id, invoice_id, token_hash)
        VALUES (?, ?, ?)
      `).run(randomUUID(), id, tokenHash);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
    const receiptUrl = `${request.protocol}://${request.hostname}/r/${token}`;
    const qrCodeDataUrl = await QRCode.toDataURL(receiptUrl);
    return reply.code(201).send({
      id,
      receiptToken: token,
      receiptUrl,
      qrCodeDataUrl
    });
  });

  const buyerSchema = z.object({
    name: z.string().min(1),
    identityType: z.enum(["TIN", "BRN", "NRIC", "PASSPORT", "ARMY"]),
    identityValue: z.string().min(1),
    tin: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    address: z.string().min(1)
  });

  app.get<{ Params: { token: string } }>("/r/:token", async (request, reply) => {
    const tokenHash = apiKeyHash(request.params.token);
    const link = database.prepare(`
      SELECT rl.id, rl.status, rl.expires_at, i.id AS invoice_id, i.invoice_number,
             i.status AS invoice_status
      FROM receipt_links rl
      JOIN invoices i ON i.id = rl.invoice_id
      WHERE rl.token_hash = ?
    `).get(tokenHash) as Record<string, unknown> | undefined;
    if (!link) return reply.code(404).send({ error: "Receipt link not found" });
    if (link.status === "CLAIMED") {
      return reply.code(409).send({ error: "Receipt has already been claimed" });
    }
    if (link.status !== "ACTIVE") return reply.code(404).send({ error: "Receipt link not found" });
    if (link.expires_at && Date.parse(String(link.expires_at)) <= Date.now()) {
      return reply.code(410).send({ error: "Receipt link expired" });
    }
    const result = {
      invoiceId: link.invoice_id,
      invoiceNumber: link.invoice_number,
      status: link.invoice_status
    };
    if (request.headers.accept?.includes("text/html")) {
      return reply.type("text/html").send(`<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Receipt ${String(result.invoiceNumber)}</title></head>
<body style="font-family:sans-serif;max-width:32rem;margin:2rem auto;padding:1rem">
<h1>Receipt ${String(result.invoiceNumber)}</h1>
<p>Status: ${String(result.status)}</p>
<form id="buyer-form">
<label>Name<br><input name="name" required></label><br><br>
<label>Identity type<br><select name="identityType"><option>TIN</option><option>BRN</option><option>NRIC</option><option>PASSPORT</option><option>ARMY</option></select></label><br><br>
<label>Identity value<br><input name="identityValue" required></label><br><br>
<label>TIN (optional)<br><input name="tin"></label><br><br>
<label>Address<br><textarea name="address" required></textarea></label><br><br>
<label>Email (optional)<br><input name="email" type="email"></label><br><br>
<label>Phone (optional)<br><input name="phone"></label><br><br>
<button type="submit">Submit buyer details</button>
</form>
<script>
document.getElementById('buyer-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const body = Object.fromEntries(form.entries());
  const response = await fetch(location.href, {
    method: 'POST',
    headers: {'content-type':'application/json'},
    body: JSON.stringify(body)
  });
  document.body.insertAdjacentHTML('beforeend', '<p>Status: ' + response.status + '</p>');
});
</script>
</body></html>`);
    }
    return result;
  });

  app.post<{ Params: { token: string } }>("/r/:token", async (request, reply) => {
    const parsed = buyerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid buyer details", issues: parsed.error.issues });
    }
    const tokenHash = apiKeyHash(request.params.token);
    const link = database.prepare(`
      SELECT rl.id, rl.status, rl.expires_at, i.id AS invoice_id, i.status AS invoice_status,
             i.payload_json
      FROM receipt_links rl
      JOIN invoices i ON i.id = rl.invoice_id
      WHERE rl.token_hash = ?
    `).get(tokenHash) as Record<string, unknown> | undefined;
    if (!link) return reply.code(404).send({ error: "Receipt link not found" });
    if (link.status === "CLAIMED") {
      return reply.code(409).send({ error: "Receipt has already been claimed" });
    }
    if (link.status !== "ACTIVE") return reply.code(404).send({ error: "Receipt link not found" });
    if (link.expires_at && Date.parse(String(link.expires_at)) <= Date.now()) {
      return reply.code(410).send({ error: "Receipt link expired" });
    }
    if (link.invoice_status !== "WAITING_CONSOLIDATION") {
      return reply.code(409).send({ error: "Receipt has already been claimed or consolidated" });
    }

    const buyer = parsed.data;
    const payload = JSON.parse(String(link.payload_json)) as Record<string, unknown>;
    payload.buyer = {
      name: buyer.name,
      address: buyer.address,
      tin: buyer.tin,
      registrationNumber: buyer.identityType === "TIN" ? undefined : buyer.identityValue
    };
    database.exec("BEGIN");
    try {
      database.prepare(`
        UPDATE invoices
        SET status = 'PENDING', buyer_json = ?, payload_json = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(JSON.stringify(buyer), JSON.stringify(payload), String(link.invoice_id));
      database.prepare(`
        UPDATE receipt_links SET status = 'CLAIMED', updated_at = datetime('now') WHERE id = ?
      `).run(String(link.id));
      database.prepare(`
        INSERT INTO job_queue (id, job_type, reference_id)
        VALUES (?, 'SUBMIT_DOCUMENT', ?)
      `).run(randomUUID(), String(link.invoice_id));
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
    return reply.code(202).send({ id: link.invoice_id, status: "PENDING" });
  });

  app.post("/api/v1/invoices/batch-upload", async (request, reply) => {
    const upload = await request.file();
    if (!upload) return reply.code(400).send({ error: "A CSV or XLSX file is required" });
    const bytes = await upload.toBuffer();
    let rows;
    try {
      rows = await parseBatchFile(upload.filename, bytes);
    } catch (error) {
      return reply.code(400).send({
        error: error instanceof Error ? error.message : "Unable to parse batch file"
      });
    }

    const results = validateBatchRows(rows);
    const errors = results.filter((result) => result.errors.length > 0);
    const valid = results.filter((result) => result.invoice);
    const batchId = randomUUID();
    database.exec("BEGIN");
    try {
      database.prepare(`
        INSERT INTO batch_imports (
          id, tenant_id, filename, status, total_rows, accepted_rows, rejected_rows, error_report_json
        ) VALUES (?, 'default', ?, 'VALIDATED', ?, ?, ?, ?)
      `).run(
        batchId,
        upload.filename,
        rows.length,
        valid.length,
        errors.length,
        JSON.stringify(errors)
      );

      for (const result of valid) {
        const invoice = result.invoice!;
        const id = randomUUID();
        try {
          database.prepare(`
            INSERT INTO invoices (
              id, tenant_id, invoice_number, doc_type, status, payload_json
            ) VALUES (?, 'default', ?, ?, 'PENDING', ?)
          `).run(id, invoice.invoiceNumber, invoice.documentType, JSON.stringify(invoice));
          database.prepare(`
            INSERT INTO job_queue (id, job_type, reference_id)
            VALUES (?, 'SUBMIT_DOCUMENT', ?)
          `).run(randomUUID(), id);
        } catch {
          database.prepare(`
            UPDATE batch_imports
            SET accepted_rows = accepted_rows - 1,
                rejected_rows = rejected_rows + 1,
                error_report_json = ?
            WHERE id = ?
          `).run(
            JSON.stringify([
              ...errors,
              { rowNumber: result.rowNumber, errors: ["Invoice number already exists or is invalid"] }
            ]),
            batchId
          );
        }
      }
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    const batch = database.prepare("SELECT * FROM batch_imports WHERE id = ?")
      .get(batchId) as Record<string, unknown>;
    return reply.code(202).send({
      id: batch.id,
      filename: batch.filename,
      status: batch.status,
      totalRows: batch.total_rows,
      acceptedRows: batch.accepted_rows,
      rejectedRows: batch.rejected_rows,
      errorsUrl: `/api/v1/batches/${batchId}/errors`
    });
  });

  app.get<{ Params: { id: string } }>("/api/v1/batches/:id/errors", async (request, reply) => {
    const batch = database.prepare("SELECT error_report_json FROM batch_imports WHERE id = ?")
      .get(request.params.id) as { error_report_json: string | null } | undefined;
    if (!batch) return reply.code(404).send({ error: "Batch not found" });
    const report = batch.error_report_json ? JSON.parse(batch.error_report_json) : [];
    reply.header("content-type", "text/csv");
    const lines = ["rowNumber,errors"];
    for (const entry of report as Array<{ rowNumber: number; errors: string[] }>) {
      lines.push(`${entry.rowNumber},"${entry.errors.join("; ").replaceAll('"', '""')}"`);
    }
    return lines.join("\n");
  });

  app.post<{ Body: { period?: string } }>("/api/v1/consolidation/run", async (request, reply) => {
    const period = request.body?.period;
    if (!period || !/^\d{4}-\d{2}$/.test(period)) {
      return reply.code(400).send({ error: "period must use YYYY-MM format" });
    }
    const result = runConsolidation(database, period);
    return reply.code(result.alreadyRun ? 200 : 201).send(result);
  });

  return app;
}
