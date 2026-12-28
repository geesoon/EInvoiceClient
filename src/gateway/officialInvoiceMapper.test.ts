import assert from "node:assert/strict";
import test from "node:test";
import { mapToOfficialInvoiceJson } from "./officialInvoiceMapper.js";
import type { SimplifiedInvoice } from "./ublMapper.js";

const invoice: SimplifiedInvoice = {
  documentType: "01",
  invoiceNumber: "INV-OFFICIAL-TEMPLATE",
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
  buyer: {
    tin: "C456",
    registrationNumber: "202402000002",
    name: "Buyer",
    address: "Penang"
  },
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

test("official Invoice 1.1 template retains required UBL namespaces", () => {
  const document = mapToOfficialInvoiceJson(invoice);
  assert.equal(document._D, "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2");
  assert.equal(document._A, "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2");
  assert.equal(document._B, "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2");
  assert.ok(Array.isArray(document.Invoice));
});

test("official template mapper patches core simplified fields", () => {
  const document = mapToOfficialInvoiceJson(invoice);
  const mapped = (document.Invoice as Array<Record<string, unknown>>)[0];
  assert.equal((mapped.ID as Array<{ "_": string }>)[0]._ , "INV-OFFICIAL-TEMPLATE");
  assert.equal((mapped.InvoiceTypeCode as Array<{ "_": string }>)[0]._ , "01");
  assert.equal((mapped.DocumentCurrencyCode as Array<{ "_": string }>)[0]._ , "MYR");
});
