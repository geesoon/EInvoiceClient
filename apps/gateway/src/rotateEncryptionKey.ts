import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { openDatabase } from "./database.js";
import { rotateTenantSecrets } from "./keyRotation.js";

const oldKey = process.env.OLD_ENCRYPTION_KEY;
const newKey = process.env.NEW_ENCRYPTION_KEY;
if (!oldKey || !newKey) {
  throw new Error("OLD_ENCRYPTION_KEY and NEW_ENCRYPTION_KEY are required");
}

const databaseUrl = process.env.DATABASE_URL ?? "./data/gateway.sqlite";
const databasePath = resolve(databaseUrl.startsWith("file:") ? databaseUrl.slice("file:".length) : databaseUrl);
if (!existsSync(databasePath)) throw new Error("Database file does not exist; refusing to create a database during key rotation");

const database = openDatabase(databasePath);
try {
  const count = rotateTenantSecrets(database, oldKey, newKey);
  console.log(`Re-encrypted ${count} tenant secret field(s). Set ENCRYPTION_KEY to the new key before restarting the gateway.`);
} finally {
  database.close();
}
