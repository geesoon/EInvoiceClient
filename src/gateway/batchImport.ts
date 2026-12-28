import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import { simplifiedInvoiceSchema, SimplifiedInvoice } from "./ublMapper.js";

export interface BatchRowResult {
  rowNumber: number;
  invoice?: SimplifiedInvoice;
  errors: string[];
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function rowToInvoice(row: Record<string, unknown>): unknown {
  const quantity = numberValue(row.lineQuantity);
  const unitPrice = numberValue(row.lineUnitPrice);
  const lineExtensionAmount = numberValue(row.lineExtensionAmount);
  return {
    documentType: row.documentType || "01",
    invoiceNumber: row.invoiceNumber,
    issueDate: row.issueDate,
    issueTime: row.issueTime,
    currencyCode: row.currencyCode,
    supplier: {
      tin: row.supplierTin,
      registrationNumber: row.supplierRegistrationNumber,
      name: row.supplierName,
      address: row.supplierAddress,
      msicCode: row.supplierMsicCode,
      businessActivity: row.supplierBusinessActivity
    },
    buyer: {
      tin: row.buyerTin || undefined,
      registrationNumber: row.buyerRegistrationNumber || undefined,
      name: row.buyerName,
      address: row.buyerAddress
    },
    lines: [{
      id: String(row.lineId ?? "1"),
      description: row.lineDescription,
      quantity,
      unitCode: row.lineUnitCode,
      unitPrice,
      classificationCode: row.lineClassificationCode,
      taxType: row.taxType,
      taxPercent: numberValue(row.taxPercent),
      lineExtensionAmount
    }],
    taxExclusiveAmount: numberValue(row.taxExclusiveAmount),
    taxInclusiveAmount: numberValue(row.taxInclusiveAmount),
    payableAmount: numberValue(row.payableAmount)
  };
}

export function validateBatchRows(rows: Array<Record<string, unknown>>): BatchRowResult[] {
  return rows.map((row, index) => {
    const result = rowToInvoice(row);
    const parsed = simplifiedInvoiceSchema.safeParse(result);
    if (!parsed.success) {
      return {
        rowNumber: index + 2,
        errors: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      };
    }
    return { rowNumber: index + 2, invoice: parsed.data, errors: [] };
  });
}

export async function parseBatchFile(
  filename: string,
  bytes: Buffer
): Promise<Array<Record<string, unknown>>> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv")) {
    const records = parse(bytes.toString("utf8"), {
      columns: true,
      skip_empty_lines: true,
      bom: true,
      relax_column_count: true
    }) as Array<Record<string, unknown>>;
    return records;
  }
  if (lower.endsWith(".xlsx")) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];
    const headerRow = sheet.getRow(1);
    const headers = headerRow.values as unknown[];
    const rows: Array<Record<string, unknown>> = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const record: Record<string, unknown> = {};
      headers.slice(1).forEach((header, index) => {
        record[String(header)] = row.getCell(index + 1).value;
      });
      rows.push(record);
    });
    return rows;
  }
  throw new Error("Only CSV and XLSX batch files are supported");
}
