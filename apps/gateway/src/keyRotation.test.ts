import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openDatabase } from "./database.js";
import { rotateTenantSecrets } from "./keyRotation.js";
import { decryptSecret, encryptSecret } from "./vault.js";

test("tenant vault key rotation re-encrypts all secret fields and rejects a wrong old key without changes", () => {
  const directory = mkdtempSync(join(tmpdir(), "einvoice-key-rotation-"));
  const database = openDatabase(join(directory, "gateway.sqlite"));
  const oldKey = "88".repeat(32);
  const newKey = "99".repeat(32);
  const secrets = {
    clientId: "test-client-id",
    clientSecret: "test-client-secret",
    certificate: "test-pfx-base64",
    passphrase: "test-pfx-passphrase",
    webhook: "test-webhook-secret"
  };
  try {
    database.prepare(`INSERT INTO tenant_config (
      id, name, tin, brn_or_id, id_type, msic_code, environment,
      encrypted_client_id, encrypted_client_secret, encrypted_cert_pfx, encrypted_cert_pass, webhook_secret
    ) VALUES ('default', 'Test', 'T1', 'R1', 'BRN', '62011', 'sandbox', ?, ?, ?, ?, ?)`)
      .run(
        encryptSecret(secrets.clientId, oldKey),
        encryptSecret(secrets.clientSecret, oldKey),
        Buffer.from(encryptSecret(secrets.certificate, oldKey), "utf8"),
        encryptSecret(secrets.passphrase, oldKey),
        encryptSecret(secrets.webhook, oldKey)
      );

    const before = database.prepare("SELECT encrypted_client_secret FROM tenant_config WHERE id = 'default'").get() as { encrypted_client_secret: string };
    assert.throws(() => rotateTenantSecrets(database, "aa".repeat(32), newKey));
    const unchanged = database.prepare("SELECT encrypted_client_secret FROM tenant_config WHERE id = 'default'").get() as { encrypted_client_secret: string };
    assert.equal(unchanged.encrypted_client_secret, before.encrypted_client_secret);

    assert.equal(rotateTenantSecrets(database, oldKey, newKey), 5);
    const tenant = database.prepare("SELECT encrypted_client_id, encrypted_client_secret, encrypted_cert_pfx, encrypted_cert_pass, webhook_secret FROM tenant_config WHERE id = 'default'")
      .get() as Record<string, unknown>;
    const certificate = Buffer.from(tenant.encrypted_cert_pfx as Uint8Array).toString("utf8");
    assert.equal(decryptSecret(String(tenant.encrypted_client_id), newKey), secrets.clientId);
    assert.equal(decryptSecret(String(tenant.encrypted_client_secret), newKey), secrets.clientSecret);
    assert.equal(decryptSecret(certificate, newKey), secrets.certificate);
    assert.equal(decryptSecret(String(tenant.encrypted_cert_pass), newKey), secrets.passphrase);
    assert.equal(decryptSecret(String(tenant.webhook_secret), newKey), secrets.webhook);
    assert.throws(() => decryptSecret(String(tenant.encrypted_client_secret), oldKey));
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
