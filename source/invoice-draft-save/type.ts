import type { InvoiceDraftFigures } from "@sharadox/invoice-web-library/invoice-record/type";

/** A new draft of a document made elsewhere (Sage 50c), typed in before its PDF: its type, its client and its figures. */
export interface InvoiceNewDraftSave extends InvoiceDraftFigures {
  draftInvoiceId?: undefined;
  kind: "invoice" | "invoice-receipt";
  customerPartyId: string;
}

/** New figures for a draft: one saved before (`InvoiceNewDraftSave`) or one queued To Invoice. */
export interface InvoiceDraftUpdate extends InvoiceDraftFigures {
  draftInvoiceId: string;
}

/** A draft of a document made elsewhere to save: a new one, or new figures for one there is. */
export type InvoiceDraftSave = InvoiceNewDraftSave | InvoiceDraftUpdate;
