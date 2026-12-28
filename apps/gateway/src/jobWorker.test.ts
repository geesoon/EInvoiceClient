import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openDatabase } from "./database.js";
import { DurableWorker } from "./jobWorker.js";

test("stale processing lease is returned to queued", async () => {
  const directory = mkdtempSync(join(tmpdir(), "einvoice-worker-"));
  const database = openDatabase(join(directory, "gateway.sqlite"));
  database.prepare(`
    INSERT INTO job_queue (id, job_type, reference_id, status, locked_at)
    VALUES (?, 'TEST_JOB', 'ref-1', 'PROCESSING', datetime('now', '-10 minutes'))
  `).run("stale-job");

  const worker = new DurableWorker(database, async () => undefined);
  worker.recoverStaleJobs();

  const stale = database.prepare(
    "SELECT status, locked_at FROM job_queue WHERE id = 'stale-job'"
  ).get() as { status: string; locked_at: string | null };
  assert.equal(stale.status, "QUEUED");
  assert.equal(stale.locked_at, null);
  database.close();
  rmSync(directory, { recursive: true, force: true });
});
