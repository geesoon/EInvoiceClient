import { createHmac, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import nodemailer from "nodemailer";
import { decryptSecret } from "./vault.js";
import { GatewayConfig } from "./config.js";

export function webhookSignature(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export function smtpConfigFromEnv(env: NodeJS.ProcessEnv): SmtpConfig | null {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.SMTP_FROM) return null;
  return {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT ?? "587"),
    secure: env.SMTP_SECURE === "true",
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.SMTP_FROM
  };
}

export async function sendWebhook(
  url: string,
  secret: string,
  payload: unknown
): Promise<Response> {
  const body = JSON.stringify(payload);
  return fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-einvoice-signature": webhookSignature(secret, body)
    },
    body
  });
}

export async function sendPdfEmail(
  smtp: SmtpConfig,
  to: string,
  subject: string,
  pdf: Buffer
): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass }
  });
  await transporter.sendMail({
    from: smtp.from,
    to,
    subject,
    text: "Please find the e-Invoice PDF attached.",
    attachments: [{ filename: "einvoice.pdf", content: pdf }]
  });
}

export function enqueueNotification(
  database: DatabaseSync,
  invoiceId: string,
  type: "WEBHOOK" | "EMAIL_PDF",
  destination: string | null
): string {
  const id = randomUUID();
  database.prepare(`
    INSERT INTO notification_deliveries (
      id, tenant_id, invoice_id, notification_type, destination
    ) VALUES (?, 'default', ?, ?, ?)
  `).run(id, invoiceId, type, destination);
  return id;
}

export function recordNotificationResult(
  database: DatabaseSync,
  id: string,
  status: "COMPLETED" | "FAILED",
  responseStatus: number | null,
  error: string | null
): void {
  database.prepare(`
    UPDATE notification_deliveries
    SET status = ?, response_status = ?, last_error = ?, attempts = attempts + 1,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(status, responseStatus, error, id);
}

export function decryptTenantWebhookSecret(
  encryptedSecret: unknown,
  gatewayConfig: GatewayConfig
): string | null {
  if (typeof encryptedSecret !== "string") return null;
  return decryptSecret(encryptedSecret, gatewayConfig.encryptionKey);
}
