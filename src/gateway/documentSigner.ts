import { createHash, createSign, createVerify } from "node:crypto";
import forge from "node-forge";

export interface PfxMaterial {
  privateKeyPem: string;
  certificatePem: string;
  certificateDerBase64: string;
  certificateSubject: string;
  certificateIssuer: string;
  certificateSerialNumber: string;
}

export function extractPfxMaterial(pfxBase64: string, passphrase: string): PfxMaterial {
  const binary = forge.util.decode64(pfxBase64);
  const asn1 = forge.asn1.fromDer(binary);
  const pfx = forge.pkcs12.pkcs12FromAsn1(asn1, false, passphrase);

  const keyBags = pfx.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const keyBag = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0]
    ?? pfx.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag]?.[0];
  if (!keyBag?.key) throw new Error("PFX does not contain a private key");

  const certBags = pfx.getBags({ bagType: forge.pki.oids.certBag });
  const certificate = certBags[forge.pki.oids.certBag]?.[0]?.cert;
  if (!certificate) throw new Error("PFX does not contain a certificate");

  return {
    privateKeyPem: forge.pki.privateKeyToPem(keyBag.key),
    certificatePem: forge.pki.certificateToPem(certificate),
    certificateDerBase64: forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(certificate)).getBytes()),
    certificateSubject: certificate.subject.getField("CN")?.value ?? "",
    certificateIssuer: certificate.issuer.getField("CN")?.value ?? "",
    certificateSerialNumber: certificate.serialNumber
  };
}

export function canonicalJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map((key) =>
    `${JSON.stringify(key)}:${canonicalJson(object[key])}`
  ).join(",")}}`;
}

export function sha256Base64(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("base64");
}

export interface SigningEnvelope {
  document: Record<string, unknown>;
  documentHash: string;
  signatureBase64: string;
  certificateDerBase64: string;
  algorithm: "RSA-SHA256";
  canonicalization: "STAGE3_DRAFT_SORTED_KEYS";
  compatibility: "STAGE3_DRAFT_NOT_LHDN_CERTIFIED";
}

export function signDocumentDraft(
  document: Record<string, unknown>,
  material: PfxMaterial
): SigningEnvelope {
  const canonical = canonicalJson(document);
  const sign = createSign("RSA-SHA256");
  sign.update(canonical);
  sign.end();

  return {
    document,
    documentHash: sha256Base64(canonical),
    signatureBase64: sign.sign(material.privateKeyPem).toString("base64"),
    certificateDerBase64: material.certificateDerBase64,
    algorithm: "RSA-SHA256",
    canonicalization: "STAGE3_DRAFT_SORTED_KEYS",
    compatibility: "STAGE3_DRAFT_NOT_LHDN_CERTIFIED"
  };
}

export function verifyDocumentDraft(
  envelope: SigningEnvelope,
  certificatePem: string
): boolean {
  const verify = createVerify("RSA-SHA256");
  verify.update(canonicalJson(envelope.document));
  verify.end();
  return verify.verify(certificatePem, Buffer.from(envelope.signatureBase64, "base64"));
}
