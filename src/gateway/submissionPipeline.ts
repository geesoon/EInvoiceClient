import { DatabaseSync } from "node:sqlite";
import { GatewayConfig } from "./config.js";
import { decryptSecret } from "./vault.js";
import { MyInvoisClient } from "./myinvoisClient.js";
import { mapSimplifiedInvoice, simplifiedInvoiceSchema } from "./ublMapper.js";
import { extractPfxMaterial, signDocumentDraft } from "./documentSigner.js";
import { JobHandler } from "./jobWorker.js";
import { randomUUID } from "node:crypto";
import { generateInvoicePdf } from "./pdfInvoice.js";
import { decryptTenantWebhookSecret, sendPdfEmail, sendWebhook, smtpConfigFromEnv } from "./notifier.js";

function blobText(value: unknown): string {
  return Buffer.from(value as Uint8Array).toString("utf8");
}

function findByKeys(value: unknown, keys: string[]): unknown {
  if (!value || typeof value !== "object") return undefined;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (keys.includes(key) && typeof child === "string") return child;
  }
  for (const child of Object.values(value as Record<string, unknown>)) {
    const found = findByKeys(child, keys);
    if (found) return found;
  }
  return undefined;
}

export function createSubmissionPipeline(config: GatewayConfig, database: DatabaseSync): JobHandler {
  return async (job) => {
    if (job.jobType === "SUBMIT_DOCUMENT") {
      const invoice = database.prepare(
        "SELECT * FROM invoices WHERE id = ?"
      ).get(job.referenceId) as Record<string, unknown> | undefined;
      if (!invoice) throw new Error("Invoice not found");
      const tenant = database.prepare("SELECT * FROM tenant_config WHERE id = 'default'")
        .get() as Record<string, unknown> | undefined;
      if (!tenant?.encrypted_client_secret) throw new Error("Tenant OAuth credentials are not configured");

      const clientSecret = decryptSecret(String(tenant.encrypted_client_secret), config.encryptionKey);
      const clientId = tenant.encrypted_client_id
        ? decryptSecret(String(tenant.encrypted_client_id), config.encryptionKey)
        : undefined;
      const baseUrl = tenant.environment === "production"
        ? config.myInvoisProductionUrl
        : config.myInvoisSandboxUrl;
      const client = new MyInvoisClient({ baseUrl, clientId, clientSecret });

      const payload = simplifiedInvoiceSchema.parse(JSON.parse(String(invoice.payload_json)));
      const mapped = mapSimplifiedInvoice(payload);
      // Stage 3 is intentionally blocked until official UBL/signing fixtures are supplied
      // and the draft envelope is replaced by an LHDN-certified implementation.
      throw new Error("Stage 3 draft signing is not LHDN-certified; submission blocked");
      /*
      if (!tenant.encrypted_cert_pfx || !tenant.encrypted_cert_pass) {
        throw new Error("Tenant PFX certificate and passphrase are required");
      }
      const pfxBase64 = decryptSecret(blobText(tenant.encrypted_cert_pfx), config.encryptionKey);
      const passphrase = decryptSecret(String(tenant.encrypted_cert_pass), config.encryptionKey);
      const envelope = signDocumentDraft(mapped, extractPfxMaterial(pfxBase64, passphrase));
      database.prepare(
        "UPDATE invoices SET signed_ubl_json = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(JSON.stringify(envelope.document), job.referenceId);

      const result = await client.submitDocuments([{
        format: "JSON",
        document: Buffer.from(JSON.stringify(envelope.document)).toString("base64"),
        documentHash: envelope.documentHash,
        codeNumber: payload.invoiceNumber
      }]) as unknown;
      const submissionUid = findByKeys(result, ["submissionUid", "submissionUID", "submissionUid"]);
      if (typeof submissionUid !== "string") throw new Error("LHDN submission response did not include submissionUid");
      database.prepare(`
        UPDATE invoices
        SET status = 'SUBMITTED', submission_uid = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(submissionUid, job.referenceId);
      database.prepare(`
        INSERT INTO job_queue (id, job_type, reference_id, run_after)
        VALUES (?, 'POLL_SUBMISSION', ?, datetime('now', '+10 seconds'))
      `).run(job.id + "-poll", job.referenceId);
      return;
      */
    }

    if (job.jobType === "POLL_SUBMISSION") {
      const invoice = database.prepare("SELECT * FROM invoices WHERE id = ?")
        .get(job.referenceId) as Record<string, unknown> | undefined;
      if (!invoice?.submission_uid) throw new Error("Submission UID not found");
      const tenant = database.prepare("SELECT * FROM tenant_config WHERE id = 'default'")
        .get() as Record<string, unknown> | undefined;
      if (!tenant?.encrypted_client_secret) throw new Error("Tenant OAuth credentials are not configured");
      const client = new MyInvoisClient({
        baseUrl: tenant.environment === "production"
          ? config.myInvoisProductionUrl
          : config.myInvoisSandboxUrl,
        clientId: tenant.encrypted_client_id
          ? decryptSecret(String(tenant.encrypted_client_id), config.encryptionKey)
          : undefined,
        clientSecret: decryptSecret(String(tenant.encrypted_client_secret), config.encryptionKey)
      });
      const result = await client.getSubmission(String(invoice.submission_uid));
      const text = JSON.stringify(result).toLowerCase();
      if (text.includes("inprogress") || text.includes("processing")) {
        database.prepare(`
          INSERT INTO job_queue (id, job_type, reference_id, run_after)
          VALUES (?, 'POLL_SUBMISSION', ?, datetime('now', '+30 seconds'))
        `).run(randomUUID(), job.referenceId);
        return;
      }
      if (text.includes("invalid")) {
        database.prepare(`
          UPDATE invoices SET status = 'INVALID', validation_errors_json = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(JSON.stringify(result), job.referenceId);
        return;
      }
      if (text.includes("valid")) {
        const uuid = findByKeys(result, ["uuid", "documentUuid", "documentUUID"]);
        const longId = findByKeys(result, ["longId", "longID"]);
        const now = new Date();
        const validatedAt = now.toISOString();
        const cancellableUntil = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString();
        database.prepare(`
          UPDATE invoices
          SET status = 'VALID', lhdn_uuid = ?, lhdn_long_id = ?,
              validated_at = ?, cancellable_until = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(
          typeof uuid === "string" ? uuid : null,
          typeof longId === "string" ? longId : null,
          validatedAt,
          cancellableUntil,
          job.referenceId
        );
        if (tenant?.webhook_url) {
          database.prepare(`
            INSERT INTO job_queue (id, job_type, reference_id)
            VALUES (?, 'SEND_WEBHOOK', ?)
          `).run(randomUUID(), job.referenceId);
        }
        const buyer = invoice.buyer_json ? JSON.parse(String(invoice.buyer_json)) as { email?: string } : {};
        if (buyer.email && smtpConfigFromEnv(process.env)) {
          database.prepare(`
            INSERT INTO job_queue (id, job_type, reference_id)
            VALUES (?, 'SEND_EMAIL_PDF', ?)
          `).run(randomUUID(), job.referenceId);
        }
        return;
      }
      throw new Error("LHDN submission status is unknown");
    }

    if (job.jobType === "SEND_WEBHOOK") {
      const invoice = database.prepare("SELECT * FROM invoices WHERE id = ?")
        .get(job.referenceId) as Record<string, unknown> | undefined;
      const tenant = database.prepare("SELECT * FROM tenant_config WHERE id = 'default'")
        .get() as Record<string, unknown> | undefined;
      if (!invoice || !tenant?.webhook_url) return;
      const secret = decryptTenantWebhookSecret(tenant.webhook_secret, config);
      if (!secret) throw new Error("Webhook secret is not configured");
      const response = await sendWebhook(String(tenant.webhook_url), secret, {
        event: "invoice.validated",
        invoiceId: invoice.id,
        lhdnUuid: invoice.lhdn_uuid,
        validatedAt: invoice.validated_at
      });
      if (!response.ok) throw new Error(`Webhook returned HTTP ${response.status}`);
      return;
    }

    if (job.jobType === "SEND_EMAIL_PDF") {
      const invoice = database.prepare("SELECT * FROM invoices WHERE id = ?")
        .get(job.referenceId) as Record<string, unknown> | undefined;
      const smtp = smtpConfigFromEnv(process.env);
      if (!invoice || !smtp) return;
      const buyer = invoice.buyer_json ? JSON.parse(String(invoice.buyer_json)) as { email?: string } : {};
      if (!buyer.email) return;
      const payload = simplifiedInvoiceSchema.parse(JSON.parse(String(invoice.payload_json)));
      const pdf = await generateInvoicePdf({
        invoiceNumber: payload.invoiceNumber,
        supplierName: payload.supplier.name,
        buyerName: payload.buyer.name,
        status: String(invoice.status),
        lhdnUuid: String(invoice.lhdn_uuid ?? ""),
        validatedAt: String(invoice.validated_at ?? ""),
        lines: payload.lines,
        payableAmount: payload.payableAmount,
        currencyCode: payload.currencyCode
      });
      await sendPdfEmail(smtp, buyer.email, `Invoice ${payload.invoiceNumber}`, pdf);
      return;
    }

    if (job.jobType === "CANCEL_DOCUMENT") {
      const invoice = database.prepare("SELECT * FROM invoices WHERE id = ?")
        .get(job.referenceId) as Record<string, unknown> | undefined;
      if (!invoice?.lhdn_uuid) throw new Error("LHDN UUID not found");
      const queued = database.prepare("SELECT last_error FROM job_queue WHERE id = ?").get(job.id) as
        { last_error: string } | undefined;
      let reason = "Cancelled";
      try {
        reason = (JSON.parse(queued?.last_error ?? "{}") as { reason?: string }).reason ?? reason;
      } catch {
        // Reason remains the default.
      }
      throw new Error("CANCEL_DOCUMENT worker integration is pending tenant OAuth wiring");
    }

    throw new Error(`Unsupported job type: ${job.jobType}`);
  };
}
