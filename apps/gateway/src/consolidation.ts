import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export interface ConsolidationResult {
  id: string;
  period: string;
  status: string;
  sourceCount: number;
  consolidatedInvoiceId: string | null;
  alreadyRun: boolean;
}

export function runConsolidation(database: DatabaseSync, period: string): ConsolidationResult {
  if (!/^\d{4}-\d{2}$/.test(period)) throw new Error("period must use YYYY-MM format");
  const existing = database.prepare(
    "SELECT * FROM consolidation_runs WHERE tenant_id = 'default' AND period = ?"
  ).get(period) as Record<string, unknown> | undefined;
  if (existing) {
    return {
      id: String(existing.id),
      period,
      status: String(existing.status),
      sourceCount: Number(existing.source_count),
      consolidatedInvoiceId: existing.consolidated_invoice_id == null
        ? null
        : String(existing.consolidated_invoice_id),
      alreadyRun: true
    };
  }

  const receipts = database.prepare(`
    SELECT id, payload_json
    FROM invoices
    WHERE tenant_id = 'default'
      AND is_b2c_walkin = 1
      AND status = 'WAITING_CONSOLIDATION'
  `).all() as Array<{ id: string; payload_json: string }>;
  const tenant = database.prepare("SELECT * FROM tenant_config WHERE id = 'default'")
    .get() as Record<string, unknown> | undefined;
  const runId = randomUUID();
  let consolidatedId: string | null = null;

  database.exec("BEGIN");
  try {
    if (receipts.length > 0) {
      const payloads = receipts.map((receipt) => JSON.parse(receipt.payload_json));
      const lines = payloads.flatMap((payload) => payload.lines ?? []);
      const amount = lines.reduce(
        (sum: number, line: { lineExtensionAmount: number }) => sum + line.lineExtensionAmount,
        0
      );
      consolidatedId = randomUUID();
      const payload = {
        documentType: "01",
        invoiceNumber: `CON-${period.replace("-", "")}`,
        issueDate: `${period}-01T00:00:00Z`,
        issueTime: "00:00:00Z",
        currencyCode: "MYR",
        supplier: {
          tin: tenant?.tin ?? "",
          registrationNumber: tenant?.brn_or_id ?? "",
          name: tenant?.name ?? "",
          address: "N/A",
          msicCode: tenant?.msic_code ?? "",
          businessActivity: "N/A"
        },
        buyer: { tin: "EI00000000010", name: "General Public", address: "N/A" },
        lines: [{
          id: "1",
          description: `B2C consolidated receipts for ${period}`,
          quantity: 1,
          unitCode: "C62",
          unitPrice: amount,
          classificationCode: "001",
          taxType: "06",
          taxPercent: 0,
          lineExtensionAmount: amount
        }],
        taxExclusiveAmount: amount,
        taxInclusiveAmount: amount,
        payableAmount: amount
      };
      database.prepare(`
        INSERT INTO invoices (id, tenant_id, invoice_number, doc_type, status, payload_json)
        VALUES (?, 'default', ?, '01', 'PENDING', ?)
      `).run(consolidatedId, `CON-${period.replace("-", "")}`, JSON.stringify(payload));
      database.prepare(`
        INSERT INTO job_queue (id, job_type, reference_id)
        VALUES (?, 'SUBMIT_DOCUMENT', ?)
      `).run(randomUUID(), consolidatedId);
      database.prepare(`
        UPDATE invoices SET status = 'CONSOLIDATED', updated_at = datetime('now')
        WHERE id IN (${receipts.map(() => "?").join(",")})
      `).run(...receipts.map((receipt) => receipt.id));
    }
    database.prepare(`
      INSERT INTO consolidation_runs (
        id, tenant_id, period, status, source_count, consolidated_invoice_id
      ) VALUES (?, 'default', ?, 'COMPLETED', ?, ?)
    `).run(runId, period, receipts.length, consolidatedId);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  return {
    id: runId,
    period,
    status: "COMPLETED",
    sourceCount: receipts.length,
    consolidatedInvoiceId: consolidatedId,
    alreadyRun: false
  };
}
