import type { Money } from "@sharadox/money-web-library/money/type";
import type { InvoiceKind, InvoiceLineInput } from "@sharadox/invoice-web-library/invoice/type";

/** What a document made elsewhere carries, as printed, but its PDF: its legal number and ATCUD, its date, total and tax. */
export interface InvoiceDraftFigures {
  number: string;
  atcud: string;
  issuedOn: string;
  total: Money;
  tax: Money;
}

/** What every document made elsewhere carries, as printed: its legal number and ATCUD, its date, total, tax and PDF. */
export interface InvoiceRecordedFigures extends InvoiceDraftFigures {
  /** Its PDF: a file uploaded with file-web-library (`completeUpload`). */
  fileId: string;
}

/**
 * A new document made elsewhere (Sage 50c), typed in: its type, its client (or, for a credit note or a receipt, the
 * document it credits or pays, whose client it takes), its figures, and optionally its lines.
 */
export interface InvoiceNewRecording extends InvoiceRecordedFigures {
  draftInvoiceId?: undefined;
  kind: InvoiceKind;
  customerPartyId?: string;
  creditedInvoiceId?: string;
  paidInvoiceId?: string;
  /** For a credit note: why. */
  reason?: string;
  /** For a receipt: how it was paid (`bank-transfer`…). */
  paymentMethod?: string;
  lines?: InvoiceLineInput[];
}

/**
 * The document made elsewhere for a queued draft (one planned with a provider that can't issue, listed To Invoice):
 * the draft's id and the figures; its kind, client, lines and what it credits or pays are the draft's.
 */
export interface InvoiceDraftRecording extends InvoiceRecordedFigures {
  draftInvoiceId: string;
}

/** A document made elsewhere: a new one, or the one made for a queued draft. */
export type InvoiceRecording = InvoiceNewRecording | InvoiceDraftRecording;
