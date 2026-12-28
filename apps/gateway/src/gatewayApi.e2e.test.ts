import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./database.js";

test("gateway API flow ingests invoices, imports a batch, exposes errors and retries a failed job", async () => {
  const directory = mkdtempSync(join(tmpdir(), "einvoice-api-e2e-"));
  const database = openDatabase(join(directory, "gateway.sqlite"));
  const apiKey = "gateway-e2e-bootstrap-key";
  const app = await buildApp(loadConfig({
    DATABASE_URL: join(directory, "gateway.sqlite"),
    ENCRYPTION_KEY: "77".repeat(32),
    BOOTSTRAP_API_KEY: apiKey
  }), database);
  try {
    const adminShell = await app.inject({ method: "GET", url: "/admin/" });
    assert.equal(adminShell.statusCode, 200);
    assert.match(adminShell.headers["content-type"] ?? "", /text\/html/);
    assert.match(adminShell.body, /<app-root><\/app-root>/);
    const stylesheetPath = adminShell.body.match(/href="([^"]+\.css)"/)?.[1];
    assert.ok(stylesheetPath, "Angular shell should reference its compiled stylesheet");
    const stylesheet = await app.inject({ method: "GET", url: `/admin/${stylesheetPath}` });
    assert.equal(stylesheet.statusCode, 200);
    assert.match(stylesheet.body, /\.bg-slate-50/);

    const invoice = {
      documentType: "01",
      invoiceNumber: "E2E-INV-001",
      issueDate: "2026-12-28T00:00:00Z",
      issueTime: "12:30:00Z",
      currencyCode: "MYR",
      supplier: { tin: "C123", registrationNumber: "202401000001", name: "Supplier", address: "Kuala Lumpur", msicCode: "62011", businessActivity: "Software" },
      buyer: { tin: "C456", name: "Buyer", address: "Penang" },
      lines: [{ id: "1", description: "Consulting", quantity: 1, unitCode: "C62", unitPrice: 100, classificationCode: "001", taxType: "06", taxPercent: 0, lineExtensionAmount: 100 }],
      taxExclusiveAmount: 100,
      taxInclusiveAmount: 100,
      payableAmount: 100
    };
    const invoiceHeaders = { "x-api-key": apiKey, "idempotency-key": "e2e-invoice-key" };

    const ingest = await app.inject({ method: "POST", url: "/api/v1/invoices", headers: invoiceHeaders, payload: invoice });
    assert.equal(ingest.statusCode, 202);
    const invoiceId = ingest.json().id as string;
    const list = await app.inject({ method: "GET", url: "/api/v1/invoices?status=PENDING", headers: { "x-api-key": apiKey } });
    assert.equal(list.statusCode, 200);
    assert.equal(list.json().invoices[0].id, invoiceId);
    const detail = await app.inject({ method: "GET", url: `/api/v1/invoices/${invoiceId}`, headers: { "x-api-key": apiKey } });
    assert.equal(detail.statusCode, 200);
    assert.equal(detail.json().status, "PENDING");

    const maliciousReceipt = await app.inject({
      method: "POST", url: "/api/v1/receipts/b2c", headers: { "x-api-key": apiKey },
      payload: { ...invoice, invoiceNumber: '<img src=x onerror="alert(1)">' }
    });
    assert.equal(maliciousReceipt.statusCode, 201);
    const buyerPage = await app.inject({
      method: "GET", url: `/r/${maliciousReceipt.json().receiptToken}`, headers: { accept: "text/html" }
    });
    assert.equal(buyerPage.statusCode, 200);
    assert.match(buyerPage.body, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
    assert.doesNotMatch(buyerPage.body, /<img src=x/);

    const csv = [
      "invoiceNumber,issueDate,issueTime,currencyCode,supplierTin,supplierRegistrationNumber,supplierName,supplierAddress,supplierMsicCode,supplierBusinessActivity,buyerTin,buyerName,buyerAddress,lineId,lineDescription,lineQuantity,lineUnitCode,lineUnitPrice,lineClassificationCode,taxType,taxPercent,lineExtensionAmount,taxExclusiveAmount,taxInclusiveAmount,payableAmount",
      "E2E-BATCH-001,2026-12-28T00:00:00Z,12:30:00Z,MYR,C123,202401000001,Supplier,Kuala Lumpur,62011,Software,C456,Buyer,Penang,1,Consulting,1,C62,100,001,06,0,100,100,100,100"
    ].join("\n");
    const boundary = "----gateway-e2e-boundary";
    const multipartBody = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="invoices.csv"\r\nContent-Type: text/csv\r\n\r\n${csv}\r\n--${boundary}--\r\n`;
    const batch = await app.inject({
      method: "POST", url: "/api/v1/invoices/batch-upload",
      headers: { "x-api-key": apiKey, "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: multipartBody
    });
    assert.equal(batch.statusCode, 202);
    assert.equal(batch.json().acceptedRows, 1);
    assert.equal(batch.json().rejectedRows, 0);
    const errorReport = await app.inject({ method: "GET", url: batch.json().errorsUrl, headers: { "x-api-key": apiKey } });
    assert.equal(errorReport.statusCode, 200);
    assert.match(errorReport.headers["content-type"] ?? "", /text\/csv/);

    const failedJobId = randomUUID();
    database.prepare("INSERT INTO job_queue (id, job_type, reference_id, status, attempts, last_error) VALUES (?, 'SUBMIT_DOCUMENT', ?, 'FAILED', 5, 'e2e failure')")
      .run(failedJobId, invoiceId);
    const retry = await app.inject({ method: "POST", url: `/api/v1/admin/jobs/${failedJobId}/retry`, headers: { "x-api-key": apiKey } });
    assert.equal(retry.statusCode, 202);
    assert.equal(database.prepare("SELECT status FROM job_queue WHERE id = ?").get(failedJobId)?.status, "QUEUED");
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE entity_id = ? AND event_type = 'MANUAL_RETRY'").get(failedJobId)?.count, 1);
  } finally {
    await app.close();
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
