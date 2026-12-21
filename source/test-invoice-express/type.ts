/** How the stand-in behaves. */
export interface TestInvoiceExpressOptions {
  /** The key it accepts (others answer 401); `test` by default. */
  apiKey?: string;
  /** How many times each PDF answers 202 (being generated) before its address; 0 by default. */
  pdfPending?: number;
  /** How many SAF-T requests answer 202 before the file; 1 by default (the API is asynchronous). */
  saftPending?: number;
  /** Whether the month has no documents to export. */
  saftEmpty?: boolean;
  /** Whether final documents get an ATCUD (false: an account whose series wasn't communicated to the Tax Authority). */
  atcud?: boolean;
}

/** A document the stand-in keeps. */
export interface TestInvoiceExpressDocument {
  id: number;
  /** Its path segment (`invoices`, `invoice_receipts`, `credit_notes`, `receipts`). */
  segment: string;
  type: string;
  status: string;
  sequenceNumber: string;
  atcud: string;
  token: string;
  date: string;
  clientName: string;
  items: unknown[];
  beforeTaxes: number;
  taxes: number;
  total: number;
  proprietaryUid: string | null;
  cancelReason: string | null;
  /** The body it was created with (the wrapper's content, or the partial payment). */
  body: Record<string, unknown>;
  /** The document it is issued against (a credit note's invoice, a receipt's). */
  ownerId: number | null;
  /** The emails sent with it. */
  sent?: Record<string, unknown>[];
}

/** The stand-in: its `fetch`, what it was asked, its documents, and a way to make it fail. */
export interface TestInvoiceExpress {
  fetch: typeof fetch;
  requests: { method: string; url: string; headers: Record<string, string>; body: unknown }[];
  documents: Map<number, TestInvoiceExpressDocument>;
  /** The next request answers this status and body (InvoiceXpress's 500 error by default). */
  failNext: (status: number, body?: unknown) => void;
}
