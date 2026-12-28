import assert from "node:assert/strict";
import test from "node:test";
import forge from "node-forge";
import {
  extractPfxMaterial,
  signDocumentDraft,
  verifyDocumentDraft
} from "./documentSigner.js";
import { mapSimplifiedInvoice } from "./ublMapper.js";

function createPfxFixture(): { pfxBase64: string; passphrase: string } {
  const passphrase = "test-passphrase";
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = keys.publicKey;
  certificate.serialNumber = "01";
  certificate.validity.notBefore = new Date();
  certificate.validity.notAfter = new Date(Date.now() + 86400000);
  certificate.setSubject([{ name: "commonName", value: "Stage 3 Test" }]);
  certificate.setIssuer([{ name: "commonName", value: "Stage 3 Test" }]);
  certificate.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    keys.privateKey,
    certificate,
    passphrase,
    { algorithm: "aes256" }
  );
  const pfxBase64 = forge.util.encode64(forge.asn1.toDer(p12Asn1).getBytes());
  return { pfxBase64, passphrase };
}

test("map simplified invoice to UBL-shaped JSON", () => {
  const document = mapSimplifiedInvoice({
    documentType: "01",
    invoiceNumber: "INV-001",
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
  });

  assert.equal((document as { Invoice: unknown[] }).Invoice.length, 1);
  assert.equal((document as { "_D": string })["_D"], "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2");
});

test("PFX draft document signing round trip", () => {
  const fixture = createPfxFixture();
  const material = extractPfxMaterial(fixture.pfxBase64, fixture.passphrase);
  const envelope = signDocumentDraft({ Invoice: [{ ID: [{ _: "INV-001" }] }] }, material);

  assert.equal(envelope.compatibility, "STAGE3_DRAFT_NOT_LHDN_CERTIFIED");
  assert.equal(envelope.documentHash.length > 0, true);
  assert.equal(verifyDocumentDraft(envelope, material.certificatePem), true);
});
