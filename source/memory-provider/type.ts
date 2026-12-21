import type { InvoicingCapability, IssuedDocument } from "@sharadox/invoice-web-library/invoicing-provider/type";
import type { InvoicingProviderErrorIdentifier } from "@sharadox/invoice-web-library/invoicing-provider-error/type";
import type { InvoiceKind } from "@sharadox/invoice-web-library/invoice/type";

/** A document the memory provider issued. */
export interface MemoryDocument extends IssuedDocument {
  kind: InvoiceKind;
  invoiceId: string;
  canceledReason: string | null;
  sent: string[];
}

/** The memory provider, with what it issued in view and a way to make its next call fail. */
export interface MemoryInvoicingProvider {
  readonly identifier: "memory";
  documents: Map<string, MemoryDocument>;
  /** The next call throws an `InvoicingProviderError` with this identifier. */
  failNext: (identifier: InvoicingProviderErrorIdentifier) => void;
}

/** How the memory provider behaves. */
export interface MemoryInvoicingOptions {
  /** What it says it can do (everything by default); the rest throws `provider-unsupported`. */
  capabilities?: readonly InvoicingCapability[];
  /** How many times each PDF is still being made (null) before its bytes; 0 by default. */
  pdfPending?: number;
}
