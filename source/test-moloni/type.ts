import type { MoloniTokenStore } from "@sharadox/invoice-web-library/moloni-grant/type";

/** How the stand-in behaves. */
export interface TestMoloniOptions {
  /** The developer credentials it accepts; `developer` and `secret` by default. */
  clientId?: string;
  clientSecret?: string;
  /** The clock of its tokens. */
  now?: () => number;
  /** Whether `getOne` gives each line's `document_product_id` (undocumented); true by default. */
  productIds?: boolean;
}

/** A document the stand-in keeps. */
export interface TestMoloniDocument {
  id: number;
  /** Its class (`invoices`, `invoiceReceipts`, `creditNotes`, `receipts`). */
  className: string;
  number: number;
  date: string;
  customerId: number;
  ourReference: string;
  /** 0 draft, 1 closed, 2 canceled. */
  status: number;
  gross: number;
  taxes: number;
  products: unknown[];
  associated: unknown[];
  payments: unknown[];
  body: Record<string, unknown>;
  canceledReason: string | null;
}

/** The stand-in: its `fetch`, a token store holding its current tokens, what it was asked and what it keeps. */
export interface TestMoloni {
  fetch: typeof fetch;
  tokens: MoloniTokenStore;
  /** Makes the stored access token expired, so the provider refreshes it. */
  expireToken: () => void;
  requests: { method: string; url: string; headers: Record<string, string>; body: unknown }[];
  documents: Map<number, TestMoloniDocument>;
  customers: { customer_id: number; number: string; vat: string; name: string; body: Record<string, unknown> }[];
  /** The next request answers this status and body. */
  failNext: (status: number, body?: unknown) => void;
}
