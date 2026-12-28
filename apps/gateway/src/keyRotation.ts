import { DatabaseSync } from "node:sqlite";
import { decryptSecret, encodeEncryptionKey, encryptSecret } from "./vault.js";

const encryptedFields = [
  "encrypted_client_id",
  "encrypted_client_secret",
  "encrypted_cert_pfx",
  "encrypted_cert_pass",
  "webhook_secret"
] as const;

function cipherText(value: unknown): string {
  return typeof value === "string" ? value : Buffer.from(value as Uint8Array).toString("utf8");
}

/** Re-encrypts tenant vault fields atomically. Both keys must be 64-character hex strings. */
export function rotateTenantSecrets(database: DatabaseSync, oldKey: string, newKey: string): number {
  encodeEncryptionKey(oldKey);
  encodeEncryptionKey(newKey);
  const tenants = database.prepare("SELECT id, encrypted_client_id, encrypted_client_secret, encrypted_cert_pfx, encrypted_cert_pass, webhook_secret FROM tenant_config")
    .all() as Array<Record<string, unknown>>;
  const rotated = tenants.map((tenant) => {
    const values: Record<string, string | Buffer | null> = {};
    let fieldCount = 0;
    for (const field of encryptedFields) {
      const value = tenant[field];
      if (value === null || value === undefined) {
        values[field] = null;
        continue;
      }
      const plaintext = decryptSecret(cipherText(value), oldKey);
      const encrypted = encryptSecret(plaintext, newKey);
      values[field] = field === "encrypted_cert_pfx" ? Buffer.from(encrypted, "utf8") : encrypted;
      fieldCount++;
    }
    return { id: String(tenant.id), values, fieldCount };
  });

  database.exec("BEGIN IMMEDIATE");
  try {
    const update = database.prepare(`
      UPDATE tenant_config SET encrypted_client_id = ?, encrypted_client_secret = ?, encrypted_cert_pfx = ?,
        encrypted_cert_pass = ?, webhook_secret = ?, updated_at = datetime('now') WHERE id = ?
    `);
    for (const tenant of rotated) {
      update.run(
        tenant.values.encrypted_client_id,
        tenant.values.encrypted_client_secret,
        tenant.values.encrypted_cert_pfx,
        tenant.values.encrypted_cert_pass,
        tenant.values.webhook_secret,
        tenant.id
      );
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  return rotated.reduce((total, tenant) => total + tenant.fieldCount, 0);
}
