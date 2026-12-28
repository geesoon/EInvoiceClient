import invoiceTemplate from "./fixtures/invoice-1.1.json" with { type: "json" };
import { SimplifiedInvoice } from "./ublMapper.js";

type JsonObject = Record<string, unknown>;

function cloneTemplate(): JsonObject {
  return JSON.parse(JSON.stringify(invoiceTemplate)) as JsonObject;
}

function valueAt(values: unknown[]): JsonObject {
  return values[0] as JsonObject;
}

export function mapToOfficialInvoiceJson(invoice: SimplifiedInvoice): JsonObject {
  const document = cloneTemplate();
  const invoiceObject = (document.Invoice as JsonObject[])[0];

  valueAt(invoiceObject.ID as unknown[])._ = invoice.invoiceNumber;
  valueAt(invoiceObject.IssueDate as unknown[])._ = invoice.issueDate.slice(0, 10);
  valueAt(invoiceObject.IssueTime as unknown[])._ = invoice.issueTime;
  valueAt(invoiceObject.InvoiceTypeCode as unknown[])._ = invoice.documentType;
  valueAt(invoiceObject.DocumentCurrencyCode as unknown[])._ = invoice.currencyCode;

  const supplierParty = (
    (invoiceObject.AccountingSupplierParty as JsonObject[])[0].Party as JsonObject[]
  )[0];
  valueAt(supplierParty.IndustryClassificationCode as unknown[])._ = invoice.supplier.msicCode;
  const supplierIdentifiers = supplierParty.PartyIdentification as JsonObject[];
  valueAt(supplierIdentifiers[0].ID as unknown[])._ = invoice.supplier.tin;
  valueAt(supplierIdentifiers[1].ID as unknown[])._ = invoice.supplier.registrationNumber;
  valueAt(supplierParty.PartyLegalEntity as unknown[]).RegistrationName =
    [{ "_": invoice.supplier.name }];

  const supplierAddress = (supplierParty.PostalAddress as JsonObject[])[0];
  (supplierAddress.AddressLine as JsonObject[])[0].Line =
    [{ "_": invoice.supplier.address }];

  const buyerParty = (
    (invoiceObject.AccountingCustomerParty as JsonObject[])[0].Party as JsonObject[]
  )[0];
  const buyerIdentifiers = buyerParty.PartyIdentification as JsonObject[];
  valueAt(buyerIdentifiers[0].ID as unknown[])._ =
    invoice.buyer.tin ?? invoice.buyer.registrationNumber;
  valueAt(buyerIdentifiers[1].ID as unknown[])._ =
    invoice.buyer.registrationNumber ?? "NA";
  valueAt(buyerParty.PartyLegalEntity as unknown[]).RegistrationName =
    [{ "_": invoice.buyer.name }];
  const buyerAddress = (buyerParty.PostalAddress as JsonObject[])[0];
  (buyerAddress.AddressLine as JsonObject[])[0].Line =
    [{ "_": invoice.buyer.address }];

  const lines = invoiceObject.InvoiceLine as JsonObject[];
  if (lines.length !== 1) {
    throw new Error("Official template MVP mapper currently supports exactly one invoice line");
  }
  const line = lines[0];
  valueAt(line.ID as unknown[])._ = invoice.lines[0].id;
  valueAt(line.InvoicedQuantity as unknown[])._ = invoice.lines[0].quantity;
  (line.InvoicedQuantity as JsonObject[])[0].unitCode = invoice.lines[0].unitCode;
  valueAt(line.LineExtensionAmount as unknown[])._ = invoice.lines[0].lineExtensionAmount;
  valueAt((line.Item as JsonObject[])[0].Description as unknown[])._ =
    invoice.lines[0].description;
  const classifications = (line.Item as JsonObject[])[0].CommodityClassification as JsonObject[];
  valueAt(classifications[0].ItemClassificationCode as unknown[])._ =
    invoice.lines[0].classificationCode;
  valueAt((line.Price as JsonObject[])[0].PriceAmount as unknown[])._ =
    invoice.lines[0].unitPrice;

  const monetary = (invoiceObject.LegalMonetaryTotal as JsonObject[])[0];
  valueAt(monetary.LineExtensionAmount as unknown[])._ = invoice.taxExclusiveAmount;
  valueAt(monetary.TaxExclusiveAmount as unknown[])._ = invoice.taxExclusiveAmount;
  valueAt(monetary.TaxInclusiveAmount as unknown[])._ = invoice.taxInclusiveAmount;
  valueAt(monetary.PayableAmount as unknown[])._ = invoice.payableAmount;

  return document;
}
