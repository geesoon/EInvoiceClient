import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

const migrations: Array<{ name: string; sql: string }> = [
  {
    name: "001_stage1_tenant_and_api_keys",
    sql: `
      CREATE TABLE IF NOT EXISTS tenant_config (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        tin TEXT NOT NULL,
        brn_or_id TEXT NOT NULL,
        id_type TEXT NOT NULL,
        sst_number TEXT,
        msic_code TEXT NOT NULL,
        environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'production')),
        encrypted_client_id TEXT,
        encrypted_client_secret TEXT,
        encrypted_cert_pfx BLOB,
        encrypted_cert_pass TEXT,
        webhook_url TEXT,
        webhook_secret TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        revoked_at TEXT
      );
    `
  },
  {
    name: "002_stage4_invoices_and_jobs",
    sql: `
      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        invoice_number TEXT NOT NULL,
        idempotency_key TEXT,
        doc_type TEXT NOT NULL DEFAULT '01',
        status TEXT NOT NULL DEFAULT 'PENDING',
        payload_json TEXT NOT NULL,
        signed_ubl_json TEXT,
        submission_uid TEXT,
        lhdn_uuid TEXT,
        lhdn_long_id TEXT,
        validation_errors_json TEXT,
        validated_at TEXT,
        cancellable_until TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (tenant_id, invoice_number),
        UNIQUE (tenant_id, idempotency_key)
      );

      CREATE TABLE IF NOT EXISTS job_queue (
        id TEXT PRIMARY KEY,
        job_type TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'QUEUED',
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        run_after TEXT NOT NULL DEFAULT (datetime('now')),
        locked_at TEXT,
        locked_by TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_job_queue_claim
      ON job_queue(status, run_after);
    `
  },
  {
    name: "003_stage5_buyer_receipts",
    sql: `
      ALTER TABLE invoices ADD COLUMN is_b2c_walkin INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE invoices ADD COLUMN buyer_json TEXT;

      CREATE TABLE IF NOT EXISTS receipt_links (
        id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        expires_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (invoice_id) REFERENCES invoices(id)
      );

      CREATE INDEX IF NOT EXISTS idx_receipt_links_invoice
      ON receipt_links(invoice_id);
    `
  },
  {
    name: "004_stage6_batch_and_consolidation",
    sql: `
      CREATE TABLE IF NOT EXISTS batch_imports (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'default',
        filename TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'VALIDATED',
        total_rows INTEGER NOT NULL DEFAULT 0,
        accepted_rows INTEGER NOT NULL DEFAULT 0,
        rejected_rows INTEGER NOT NULL DEFAULT 0,
        error_report_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS consolidation_runs (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'default',
        period TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'COMPLETED',
        source_count INTEGER NOT NULL DEFAULT 0,
        consolidated_invoice_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (tenant_id, period)
      );
    `
  },
  {
    name: "005_stage7_notifications",
    sql: `
      CREATE TABLE IF NOT EXISTS notification_deliveries (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'default',
        invoice_id TEXT NOT NULL,
        notification_type TEXT NOT NULL,
        destination TEXT,
        status TEXT NOT NULL DEFAULT 'QUEUED',
        attempts INTEGER NOT NULL DEFAULT 0,
        response_status INTEGER,
        last_error TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_notification_invoice
      ON notification_deliveries(invoice_id);
    `
  },
  {
    name: "006_stage10_pipeline_hardening",
    sql: `
      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'default',
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        details_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_audit_entity
      ON audit_events(entity_type, entity_id);

      CREATE TABLE IF NOT EXISTS pipeline_audit (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL DEFAULT 'default',
        event_type TEXT NOT NULL,
        reference_id TEXT NOT NULL,
        details_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_job_queue_status
      ON job_queue(status, run_after);
    `
  }
];

export function openDatabase(databaseUrl: string): DatabaseSync {
  if (databaseUrl.startsWith("file:")) {
    databaseUrl = databaseUrl.slice("file:".length);
  }
  mkdirSync(dirname(databaseUrl), { recursive: true });
  const database = new DatabaseSync(databaseUrl);
  database.exec("PRAGMA journal_mode = WAL;");
  database.exec("PRAGMA foreign_keys = ON;");
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  for (const migration of migrations) {
    const applied = database.prepare(
      "SELECT 1 FROM schema_migrations WHERE name = ?"
    ).get(migration.name);
    if (applied) continue;

    database.exec("BEGIN;");
    try {
      database.exec(migration.sql);
      database.prepare(
        "INSERT INTO schema_migrations (name) VALUES (?)"
      ).run(migration.name);
      database.exec("COMMIT;");
    } catch (error) {
      database.exec("ROLLBACK;");
      throw error;
    }
  }
  return database;
}
