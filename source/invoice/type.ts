import type { Money } from "@sharadox/money-web-library/money/type";
import type { INVOICE_KINDS, INVOICE_ORIGINS, INVOICE_STATES } from "@sharadox/invoice-web-library/invoice";

/** A document's type: an invoice (fatura), an invoice-receipt (fatura-recibo), a receipt (recibo) or a credit note (nota de crédito). */
export type InvoiceKind = (typeof INVOICE_KINDS)[number];

/**
 * Where a document is in its life: `draft` (planned, not yet final at the provider: it may have failed and waits for
 * the hourly retry), `issued` (final, with its number and ATCUD), `sent` (emailed to the client), `canceled`
 * (annulled).
 */
export type InvoiceState = (typeof INVOICE_STATES)[number];

/** Who made the document final: an invoicing provider (`invoice-express`, `moloni`, `memory`), someone typing in a document made elsewhere (`recorded`), or no one yet (`draft`). */
export type InvoiceOrigin = (typeof INVOICE_ORIGINS)[number];

/** How much of an invoice credit notes have taken back: nothing, part, or all of it. */
export type InvoiceCreditState = "none" | "partial" | "full";

/** One line as given: what was sold, how many (a decimal string or number, up to 3 decimals), the price of one and its tax rate. */
export interface InvoiceLineInput {
  /** What was sold, 1–200 characters (the providers' limit). */
  description: string;
  quantity: number | string;
  /** The price of one, with tax when the company's prices include it, without it otherwise. */
  unitAmount: Money;
  /** The tax rate in basis points (23% is 2300). */
  taxRateBasisPoints: number;
}

/** One line as stored: what was sent to the provider. */
export interface InvoiceLine {
  position: number;
  description: string;
  /** The quantity as an exact decimal string (`"2.500"`). */
  quantity: string;
  unitAmount: Money;
  taxRateBasisPoints: number;
}

/** A failed attempt to issue a draft: why (a message identifier the screens translate) and when. */
export interface InvoiceIssueFailure {
  messageIdentifier: string;
  at: Date;
}

/** One document with everything known about it. */
export interface Invoice {
  id: string;
  kind: InvoiceKind;
  state: InvoiceState;
  origin: InvoiceOrigin;
  /** The provider that issues it while it is a draft, or that issued it (`recorded` for documents made elsewhere). */
  providerIdentifier: string;
  customerPartyId: string;
  /** The total the client pays (or gets back, for a credit note), with tax. */
  total: Money;
  tax: Money;
  /** The document's date (`2027-03-29`). */
  issuedOn: string;
  /** The legal number (`FR 2027/14`), once final. */
  number: string | null;
  /** The ATCUD (`JJ37GTBF-14`, or `N/D` where the provider gives none), once final. */
  atcud: string | null;
  /** The provider's own id of the document, once issued by one. */
  externalId: string | null;
  /** InvoiceXpress's public token of the document (its permalink), when it issued it. */
  permalinkToken: string | null;
  /** The PDF's file (file-web-library), once stored. */
  fileId: string | null;
  /**
   * For a draft of a document made elsewhere saved before its PDF (`saveInvoiceDraft`): its number and ATCUD as
   * printed, until it is recorded.
   */
  recordedDraft: { number: string; atcud: string } | null;
  lines: InvoiceLine[];
  /** For a credit note: the invoice it credits. */
  creditedInvoiceId: string | null;
  /** For a receipt: the invoice it is the receipt of. */
  paidInvoiceId: string | null;
  /** For an invoice or invoice-receipt: what its credit notes (not canceled) took back. */
  credited: Money;
  creditState: InvoiceCreditState;
  failures: InvoiceIssueFailure[];
  canceledReason: string | null;
  createdAt: Date;
}

/** One document as lists show it. */
export type InvoiceSummary = Omit<Invoice, "lines" | "failures">;

/** The client a provider issues a document to, read from the application's Party when the document is issued. */
export interface InvoiceCustomer {
  /** The Party's id: providers that keep their own clients find this one again by it. */
  code: string;
  name: string;
  /** The tax number, when the client gave one (none: "Consumidor Final"). */
  taxNumber?: { countryCode: string; value: string };
  email?: string;
  address?: { line1: string; line2?: string; postalCode: string; locality: string; countryCode: string };
}

/** The company's invoicing settings. */
export interface InvoiceConfiguration {
  /** The company's currency (ISO 4217, `EUR`). */
  currency: string;
  /** Whether the prices typed include tax (what the client pays) or not. */
  pricesIncludeTax: boolean;
  /** The company's time zone, for today's date (`Europe/Lisbon`). */
  timeZone: string;
}
