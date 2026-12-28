import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { parseBatchFile, validateBatchRows } from "./batchImport.js";

const header = [
  "invoiceNumber", "issueDate", "issueTime", "currencyCode",
  "supplierTin", "supplierRegistrationNumber", "supplierName", "supplierAddress",
  "supplierMsicCode", "supplierBusinessActivity",
  "buyerTin", "buyerRegistrationNumber", "buyerName", "buyerAddress",
  "lineId", "lineDescription", "lineQuantity", "lineUnitCode", "lineUnitPrice",
  "lineClassificationCode", "taxType", "taxPercent", "lineExtensionAmount",
  "taxExclusiveAmount", "taxInclusiveAmount", "payableAmount"
].join(",");

test("CSV batch parsing and validation", async () => {
  const csv = `${header}\nINV-BATCH,2026-12-28T00:00:00Z,12:30:00Z,MYR,C123,202401000001,Supplier,Kuala Lumpur,62011,Software,C456,,Buyer,Penang,1,Consulting,1,C62,100,001,06,0,100,100,100,100\n`;
  const rows = await parseBatchFile("batch.csv", Buffer.from(csv));
  const result = validateBatchRows(rows);

  assert.equal(rows.length, 1);
  assert.equal(result[0].errors.length, 0);
  assert.equal(result[0].invoice?.invoiceNumber, "INV-BATCH");
});

test("XLSX batch parsing", async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Invoices");
  const headers = header.split(",");
  sheet.addRow(headers);
  sheet.addRow([
    "INV-XLSX", "2026-12-28T00:00:00Z", "12:30:00Z", "MYR",
    "C123", "202401000001", "Supplier", "Kuala Lumpur", "62011", "Software",
    "C456", "", "Buyer", "Penang", "1", "Consulting", 1, "C62", 100,
    "001", "06", 0, 100, 100, 100, 100
  ]);
  const bytes = await workbook.xlsx.writeBuffer();
  const rows = await parseBatchFile("batch.xlsx", Buffer.from(bytes));

  assert.equal(rows.length, 1);
  assert.equal(rows[0].invoiceNumber, "INV-XLSX");
});
