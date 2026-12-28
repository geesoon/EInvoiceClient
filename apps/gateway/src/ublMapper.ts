import { z } from "zod";

export const simplifiedInvoiceSchema = z.object({
  documentType: z.enum(["01", "02", "03", "04", "11", "12", "13", "14"]).default("01"),
  invoiceNumber: z.string().min(1),
  issueDate: z.string().datetime({ offset: true }),
  issueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d(Z|[+-]\d{2}:?\d{2})?$/),
  currencyCode: z.string().length(3),
  supplier: z.object({
    tin: z.string().min(1),
    registrationNumber: z.string().min(1),
    name: z.string().min(1),
    address: z.string().min(1),
    msicCode: z.string().min(1),
    businessActivity: z.string().min(1)
  }),
  buyer: z.object({
    tin: z.string().optional(),
    registrationNumber: z.string().optional(),
    name: z.string().min(1),
    address: z.string().min(1)
  }).refine((buyer) => buyer.tin || buyer.registrationNumber, {
    message: "buyer tin or registrationNumber is required"
  }),
  lines: z.array(z.object({
    id: z.string().min(1),
    description: z.string().min(1),
    quantity: z.number().positive(),
    unitCode: z.string().min(1),
    unitPrice: z.number().nonnegative(),
    classificationCode: z.string().min(1),
    taxType: z.string().min(1),
    taxPercent: z.number().nonnegative(),
    lineExtensionAmount: z.number().nonnegative()
  })).min(1),
  taxExclusiveAmount: z.number().nonnegative(),
  taxInclusiveAmount: z.number().nonnegative(),
  payableAmount: z.number().nonnegative()
});

export type SimplifiedInvoice = z.infer<typeof simplifiedInvoiceSchema>;

export function mapSimplifiedInvoice(input: SimplifiedInvoice): Record<string, unknown> {
  const invoice = simplifiedInvoiceSchema.parse(input);
  const taxExclusive = invoice.lines.reduce((sum, line) => sum + line.lineExtensionAmount, 0);
  if (Math.abs(taxExclusive - invoice.taxExclusiveAmount) > 0.01) {
    throw new Error("taxExclusiveAmount does not equal the sum of invoice lines");
  }

  return {
    "_D": "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
    "_A": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
    "_B": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
    "Invoice": [
      {
        "ID": [{ _: invoice.invoiceNumber }],
        "IssueDate": [{ _: invoice.issueDate.slice(0, 10) }],
        "IssueTime": [{ _: invoice.issueTime }],
        "InvoiceTypeCode": [{ _: invoice.documentType }],
        "DocumentCurrencyCode": [{ _: invoice.currencyCode }],
        "AccountingSupplierParty": [{
          "Party": [{
            "PartyIdentification": [{ "ID": [{ _: invoice.supplier.registrationNumber }] }],
            "PartyName": [{ "Name": [{ _: invoice.supplier.name }] }],
            "PostalAddress": [{ "AddressLine": [{ "Line": [{ _: invoice.supplier.address }] }] }],
            "IndustryClassificationCode": [{ _: invoice.supplier.msicCode }]
          }]
        }],
        "AccountingCustomerParty": [{
          "Party": [{
            "PartyIdentification": [{
              "ID": [{ _: invoice.buyer.tin ?? invoice.buyer.registrationNumber }]
            }],
            "PartyName": [{ "Name": [{ _: invoice.buyer.name }] }],
            "PostalAddress": [{ "AddressLine": [{ "Line": [{ _: invoice.buyer.address }] }] }]
          }]
        }],
        "InvoiceLine": invoice.lines.map((line) => ({
          "ID": [{ _: line.id }],
          "InvoicedQuantity": [{ _: line.quantity, unitCode: line.unitCode }],
          "LineExtensionAmount": [{ _: line.lineExtensionAmount, currencyID: invoice.currencyCode }],
          "Item": [{
            "Description": [{ _: line.description }],
            "CommodityClassification": [{ "ItemClassificationCode": [{ _: line.classificationCode }] }]
          }],
          "Price": [{ "PriceAmount": [{ _: line.unitPrice, currencyID: invoice.currencyCode }] }]
        })),
        "LegalMonetaryTotal": [{
          "TaxExclusiveAmount": [{ _: invoice.taxExclusiveAmount, currencyID: invoice.currencyCode }],
          "TaxInclusiveAmount": [{ _: invoice.taxInclusiveAmount, currencyID: invoice.currencyCode }],
          "PayableAmount": [{ _: invoice.payableAmount, currencyID: invoice.currencyCode }]
        }]
      }
    ]
  };
}
