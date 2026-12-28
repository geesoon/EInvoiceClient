import PDFDocument from "pdfkit";
import QRCode from "qrcode";

export interface PdfInvoiceInput {
  invoiceNumber: string;
  supplierName: string;
  buyerName: string;
  status: string;
  lhdnUuid?: string | null;
  validatedAt?: string | null;
  shareUrl?: string | null;
  lines: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    lineExtensionAmount: number;
  }>;
  payableAmount: number;
  currencyCode: string;
}

export async function generateInvoicePdf(input: PdfInvoiceInput): Promise<Buffer> {
  const qrData = input.shareUrl ? await QRCode.toDataURL(input.shareUrl) : null;
  const doc = new PDFDocument({ margin: 50 });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  doc.fontSize(20).text("E-Invoice", { align: "center" });
  doc.moveDown();
  doc.fontSize(12).text(`Invoice: ${input.invoiceNumber}`);
  doc.text(`Supplier: ${input.supplierName}`);
  doc.text(`Buyer: ${input.buyerName}`);
  doc.text(`Status: ${input.status}`);
  if (input.lhdnUuid) doc.text(`LHDN UUID: ${input.lhdnUuid}`);
  if (input.validatedAt) doc.text(`Validation date/time: ${input.validatedAt}`);
  doc.moveDown();

  doc.text("Lines");
  for (const line of input.lines) {
    doc.text(
      `${line.description} — ${line.quantity} × ${line.unitPrice} ${input.currencyCode} = ${line.lineExtensionAmount}`
    );
  }
  doc.moveDown();
  doc.fontSize(14).text(`Payable: ${input.payableAmount} ${input.currencyCode}`);

  if (qrData) {
    doc.moveDown();
    doc.fontSize(10).text("MyInvois share QR");
    doc.image(qrData, { width: 120 });
  }

  doc.end();
  return completed;
}
