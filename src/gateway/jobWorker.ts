import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export type JobHandler = (job: {
  id: string;
  jobType: string;
  referenceId: string;
}) => Promise<void>;

export class DurableWorker {
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly database: DatabaseSync,
    private readonly handler: JobHandler,
    private readonly intervalMs = 1000
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.pollOnce(), this.intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  recoverStaleJobs(): void {
    this.database.prepare(`
      UPDATE job_queue
      SET status = 'QUEUED', locked_at = NULL, locked_by = NULL,
          run_after = datetime('now'), updated_at = datetime('now'),
          last_error = COALESCE(last_error, 'Processing lease expired')
      WHERE status = 'PROCESSING'
        AND datetime(locked_at) <= datetime('now', '-5 minutes')
    `).run();
  }

  async pollOnce(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      this.recoverStaleJobs();

      const row = this.database.prepare(`
        SELECT id, job_type, reference_id, attempts, max_attempts
        FROM job_queue
        WHERE status = 'QUEUED' AND run_after <= datetime('now')
        ORDER BY created_at
        LIMIT 1
      `).get() as {
        id: string;
        job_type: string;
        reference_id: string;
        attempts: number;
        max_attempts: number;
      } | undefined;
      if (!row) return;

      const workerId = randomUUID();
      const claimed = this.database.prepare(`
        UPDATE job_queue
        SET status = 'PROCESSING', attempts = attempts + 1,
            locked_at = datetime('now'), locked_by = ?, updated_at = datetime('now')
        WHERE id = ? AND status = 'QUEUED'
      `).run(workerId, row.id) as unknown as { changes: number };
      if (claimed.changes !== 1) return;

      try {
        await this.handler({
          id: row.id,
          jobType: row.job_type,
          referenceId: row.reference_id
        });
        this.database.prepare(`
          UPDATE job_queue
          SET status = 'COMPLETED', locked_at = NULL, locked_by = NULL,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(row.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const attempts = row.attempts + 1;
        const terminal = attempts >= row.max_attempts;
        this.database.prepare(`
          UPDATE job_queue
          SET status = ?, attempts = ?, last_error = ?, locked_at = NULL,
              locked_by = NULL, run_after = datetime('now', '+30 seconds'),
              updated_at = datetime('now')
          WHERE id = ?
        `).run(terminal ? "FAILED" : "QUEUED", attempts, message, row.id);
      }
    } finally {
      this.running = false;
    }
  }
}
