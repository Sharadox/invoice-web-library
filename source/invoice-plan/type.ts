import type { Money } from "@sharadox/money-web-library/money/type";
import type { InvoiceLineInput } from "@sharadox/invoice-web-library/invoice/type";

/**
 * A document to issue through the provider: an invoice (for an amount owed) or an invoice-receipt (for a payment
 * received) to a client, with its lines; a credit note of an issued invoice, with its lines and why; or a receipt of
 * a payment of an issued invoice. `issuedOn` is today in the company's time zone unless given.
 */
export type InvoicePlan =
  | { kind: "invoice" | "invoice-receipt"; customerPartyId: string; lines: InvoiceLineInput[]; issuedOn?: string }
  | { kind: "credit-note"; creditedInvoiceId: string; lines: InvoiceLineInput[]; reason: string; issuedOn?: string }
  | { kind: "receipt"; paidInvoiceId: string; amount: Money; paymentMethod: string; issuedOn?: string };
