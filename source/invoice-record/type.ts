import type { Money } from "@sharadox/money-web-library/money/type";
import type { InvoiceKind, InvoiceLineInput } from "@sharadox/invoice-web-library/invoice/type";

/**
 * A document made elsewhere (Sage 50c), typed in: its type, its client (or, for a credit note or a receipt, the
 * document it credits or pays, whose client it takes), its legal number and ATCUD as printed, its date, its total and
 * tax, its PDF (a file uploaded with file-web-library, `completeUpload`), and optionally its lines.
 */
export interface InvoiceRecording {
  kind: InvoiceKind;
  customerPartyId?: string;
  creditedInvoiceId?: string;
  paidInvoiceId?: string;
  /** For a credit note: why. */
  reason?: string;
  /** For a receipt: how it was paid (`bank-transfer`…). */
  paymentMethod?: string;
  number: string;
  atcud: string;
  issuedOn: string;
  total: Money;
  tax: Money;
  fileId: string;
  lines?: InvoiceLineInput[];
}
