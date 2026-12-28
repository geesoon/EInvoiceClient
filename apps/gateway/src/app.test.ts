import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./database.js";

test("health is public and admin routes require a valid API key", async () => {
  const directory = mkdtempSync(join(tmpdir(), "einvoice-gateway-"));
  const database = openDatabase(join(directory, "gateway.sqlite"));
  const config = loadConfig({
    DATABASE_URL: join(directory, "gateway.sqlite"),
    ENCRYPTION_KEY: "11".repeat(32),
    BOOTSTRAP_API_KEY: "stage1-bootstrap-key"
  });
  const app = await buildApp(config, database);

  try {
    const health = await app.inject({ method: "GET", url: "/health" });
    assert.equal(health.statusCode, 200);

    const unauthorized = await app.inject({
      method: "GET",
      url: "/api/v1/admin/tenant"
    });
    assert.equal(unauthorized.statusCode, 401);

    const authorized = await app.inject({
      method: "GET",
      url: "/api/v1/admin/tenant",
      headers: { "x-api-key": "stage1-bootstrap-key" }
    });
    assert.equal(authorized.statusCode, 404);
  } finally {
    await app.close();
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("tenant configuration can be created and secret fields are redacted", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "einvoice-gateway-"));
  const database = openDatabase(join(directory, "gateway.sqlite"));
  const config = loadConfig({
    DATABASE_URL: join(directory, "gateway.sqlite"),
    ENCRYPTION_KEY: "22".repeat(32),
    BOOTSTRAP_API_KEY: "stage1-bootstrap-key"
  });
  const app = await buildApp(config, database);

  try {
    const create = await app.inject({
      method: "POST",
      url: "/api/v1/admin/tenant",
      headers: { "x-api-key": "stage1-bootstrap-key" },
      payload: {
        name: "Test SME",
        tin: "C1234567890",
        brnOrId: "202401000001",
        idType: "BRN",
        msicCode: "62011",
        environment: "sandbox",
        clientId: "client",
        clientSecret: "secret"
      }
    });

    await t.test("invoice ingestion is idempotent and enqueues submission", async () => {
      const directory = mkdtempSync(join(tmpdir(), "einvoice-gateway-"));
      const database = openDatabase(join(directory, "gateway.sqlite"));
      const config = loadConfig({
        DATABASE_URL: join(directory, "gateway.sqlite"),
        ENCRYPTION_KEY: "33".repeat(32),
        BOOTSTRAP_API_KEY: "stage1-bootstrap-key"
      });
      const app = await buildApp(config, database);
      const invoice = {
        documentType: "01",
        invoiceNumber: "INV-STAGE4",
        issueDate: "2026-12-28T00:00:00Z",
        issueTime: "12:30:00Z",
        currencyCode: "MYR",
        supplier: {
          tin: "C123",
          registrationNumber: "202401000001",
          name: "Supplier",
          address: "Kuala Lumpur",
          msicCode: "62011",
          businessActivity: "Software"
        },
        buyer: { tin: "C456", name: "Buyer", address: "Penang" },
        lines: [{
          id: "1",
          description: "Consulting",
          quantity: 1,
          unitCode: "C62",
          unitPrice: 100,
          classificationCode: "001",
          taxType: "06",
          taxPercent: 0,
          lineExtensionAmount: 100
        }],
        taxExclusiveAmount: 100,
        taxInclusiveAmount: 100,
        payableAmount: 100
      };

      try {
        const first = await app.inject({
          method: "POST",
          url: "/api/v1/invoices",
          headers: { "x-api-key": "stage1-bootstrap-key", "idempotency-key": "idem-stage4" },
          payload: invoice
        });
        assert.equal(first.statusCode, 202);
        const second = await app.inject({
          method: "POST",
          url: "/api/v1/invoices",
          headers: { "x-api-key": "stage1-bootstrap-key", "idempotency-key": "idem-stage4" },
          payload: invoice
        });
        assert.equal(second.statusCode, 202);
        assert.equal(second.json().id, first.json().id);
        const queued = database.prepare(
          "SELECT COUNT(*) AS count FROM job_queue WHERE job_type = 'SUBMIT_DOCUMENT'"
        ).get() as { count: number };
        assert.equal(queued.count, 1);
      } finally {
        await app.close();
        database.close();
        rmSync(directory, { recursive: true, force: true });
      }
    });

    await t.test("B2C receipt link can be claimed once", async (t) => {
      const directory = mkdtempSync(join(tmpdir(), "einvoice-gateway-"));
      const database = openDatabase(join(directory, "gateway.sqlite"));
      const config = loadConfig({
        DATABASE_URL: join(directory, "gateway.sqlite"),
        ENCRYPTION_KEY: "44".repeat(32),
        BOOTSTRAP_API_KEY: "stage1-bootstrap-key"
      });
      const app = await buildApp(config, database);
      const receipt = {
        documentType: "01",
        invoiceNumber: "RCPT-STAGE5",
        issueDate: "2026-12-28T00:00:00Z",
        issueTime: "12:30:00Z",
        currencyCode: "MYR",
        supplier: {
          tin: "C123",
          registrationNumber: "202401000001",
          name: "Supplier",
          address: "Kuala Lumpur",
          msicCode: "62011",
          businessActivity: "Retail"
        },
        buyer: { tin: "EI00000000010", name: "General Public", address: "Walk-in" },
        lines: [{
          id: "1",
          description: "Purchase",
          quantity: 1,
          unitCode: "C62",
          unitPrice: 10,
          classificationCode: "001",
          taxType: "06",
          taxPercent: 0,
          lineExtensionAmount: 10
        }],
        taxExclusiveAmount: 10,
        taxInclusiveAmount: 10,
        payableAmount: 10
      };

      try {
        const create = await app.inject({
          method: "POST",
          url: "/api/v1/receipts/b2c",
          headers: { "x-api-key": "stage1-bootstrap-key" },
          payload: receipt
        });
        assert.equal(create.statusCode, 201);
        const token = create.json().receiptToken;

        const lookup = await app.inject({ method: "GET", url: `/r/${token}` });
        assert.equal(lookup.statusCode, 200);
        assert.equal(lookup.json().status, "WAITING_CONSOLIDATION");

        const claim = await app.inject({
          method: "POST",
          url: `/r/${token}`,
          payload: {
            name: "Buyer",
            identityType: "TIN",
            identityValue: "C456",
            tin: "C456",
            address: "Penang"
          }
        });

        await t.test("monthly consolidation is reentrant", async () => {
          const directory = mkdtempSync(join(tmpdir(), "einvoice-gateway-"));
          const database = openDatabase(join(directory, "gateway.sqlite"));
          const config = loadConfig({
            DATABASE_URL: join(directory, "gateway.sqlite"),
            ENCRYPTION_KEY: "55".repeat(32),
            BOOTSTRAP_API_KEY: "stage1-bootstrap-key"
          });
          const app = await buildApp(config, database);
          const receipt = {
            documentType: "01",
            invoiceNumber: "RCPT-CONSOL",
            issueDate: "2026-12-28T00:00:00Z",
            issueTime: "12:30:00Z",
            currencyCode: "MYR",
            supplier: {
              tin: "C123",
              registrationNumber: "202401000001",
              name: "Supplier",
              address: "Kuala Lumpur",
              msicCode: "62011",
              businessActivity: "Retail"
            },
            buyer: { tin: "EI00000000010", name: "General Public", address: "Walk-in" },
            lines: [{
              id: "1",
              description: "Purchase",
              quantity: 1,
              unitCode: "C62",
              unitPrice: 25,
              classificationCode: "001",
              taxType: "06",
              taxPercent: 0,
              lineExtensionAmount: 25
            }],
            taxExclusiveAmount: 25,
            taxInclusiveAmount: 25,
            payableAmount: 25
          };

          try {
            const create = await app.inject({
              method: "POST",
              url: "/api/v1/receipts/b2c",
              headers: { "x-api-key": "stage1-bootstrap-key" },
              payload: receipt
            });
            assert.equal(create.statusCode, 201);

            const first = await app.inject({
              method: "POST",
              url: "/api/v1/consolidation/run",
              headers: { "x-api-key": "stage1-bootstrap-key" },
              payload: { period: "2026-12" }
            });
            assert.equal(first.statusCode, 201);
            assert.equal(first.json().sourceCount, 1);

            const second = await app.inject({
              method: "POST",
              url: "/api/v1/consolidation/run",
              headers: { "x-api-key": "stage1-bootstrap-key" },
              payload: { period: "2026-12" }
            });
            assert.equal(second.statusCode, 200);
            assert.equal(second.json().alreadyRun, true);
          } finally {
            await app.close();
            database.close();
            rmSync(directory, { recursive: true, force: true });
          }
        });
        assert.equal(claim.statusCode, 202);

        const claimedAgain = await app.inject({
          method: "POST",
          url: `/r/${token}`,
          payload: {
            name: "Buyer",
            identityType: "TIN",
            identityValue: "C456",
            address: "Penang"
          }
        });
        assert.equal(claimedAgain.statusCode, 409);
      } finally {
        await app.close();
        database.close();
        rmSync(directory, { recursive: true, force: true });
      }
    });
    assert.equal(create.statusCode, 201);

    const read = await app.inject({
      method: "GET",
      url: "/api/v1/admin/tenant",
      headers: { "x-api-key": "stage1-bootstrap-key" }
    });
    assert.equal(read.statusCode, 200);
    assert.equal(read.json().hasClientId, true);
    assert.equal("clientId" in read.json(), false);
  } finally {
    await app.close();
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
