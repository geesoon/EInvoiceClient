import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { decryptSecret, encryptSecret, encodeEncryptionKey } from "./vault.js";

test("AES-256-GCM vault round trips plaintext", () => {
  const key = randomBytes(32).toString("hex");
  const encrypted = encryptSecret("gateway-secret", key);

  assert.notEqual(encrypted, "gateway-secret");
  assert.equal(decryptSecret(encrypted, key), "gateway-secret");
});

test("vault rejects an encryption key that is not 32 bytes", () => {
  assert.throws(() => encodeEncryptionKey("00"), /exactly 64 hexadecimal characters/);
});
