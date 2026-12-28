import assert from "node:assert/strict";
import test from "node:test";
import { generateInvoicePdf } from "./pdfInvoice.js";
import { webhookSignature } from "./notifier.js";

test("webhook signature is deterministic HMAC-SHA256", () => {
  assert.equal(
    webhookSignature("secret", '{"event":"invoice.validated"}'),
    "66c6540e21cba33b7e46a1013e4379b580c12db04d2687ed18120a60e0dc680d"
  );
});

test("invoice PDF is generated", async () => {
  const pdf = await generateInvoicePdf({
    invoiceNumber: "INV-PDF",
    supplierName: "Supplier",
    buyerName: "Buyer",
    status: "VALID",
    lhdnUuid: "uuid",
    validatedAt: "2026-12-28T12:00:00Z",
    shareUrl: "https://example.test/uuid",
    lines: [{ description: "Consulting", quantity: 1, unitPrice: 100, lineExtensionAmount: 100 }],
    payableAmount: 100,
    currencyCode: "MYR"
  });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
});
