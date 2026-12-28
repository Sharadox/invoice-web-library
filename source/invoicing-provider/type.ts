import type { Money } from "@sharadox/money-web-library/money/type";
import type { InvoiceCustomer, InvoiceKind } from "@sharadox/invoice-web-library/invoice/type";

/**
 * What a provider can do, so an application knows what to do itself: `issue` (invoices, invoice-receipts, credit notes
 * and receipts), `pdf` (read a document's PDF), `email` (send a document to the client), `cancel` (annul a document
 * at the provider), `saft` (export the SAF-T (PT) file of a month).
 */
export type InvoicingCapability = "issue" | "pdf" | "email" | "cancel" | "saft";

/** A document the provider issued, as it knows it: its type and its own id. */
export interface ProviderReference {
  kind: InvoiceKind;
  externalId: string;
}

/** One line sent to the provider. */
export interface ProviderLine {
  description: string;
  /** An exact decimal string (`"2.500"`). */
  quantity: string;
  /** The price of one: with tax when the document's `pricesIncludeTax`, without it otherwise. */
  unitAmount: Money;
  taxRateBasisPoints: number;
}

/** An invoice or invoice-receipt to issue. */
export interface ProviderDocument {
  /**
   * The document's id in this library, the same on every attempt: providers use it to issue a document once only
   * (InvoiceXpress's `proprietary_uid`, Moloni's `our_reference`).
   */
  invoiceId: string;
  customer: InvoiceCustomer;
  lines: ProviderLine[];
  /** The document's date (`2027-03-29`). */
  issuedOn: string;
  pricesIncludeTax: boolean;
  currency: string;
}

/** A credit note to issue, against a document the provider issued or one made elsewhere (by its number). */
export interface ProviderCreditNote extends ProviderDocument {
  credited: ProviderReference | { number: string };
  reason: string;
}

/** A receipt to issue for a payment of an invoice the provider issued. */
export interface ProviderReceipt {
  invoiceId: string;
  customer: InvoiceCustomer;
  paid: ProviderReference;
  amount: Money;
  /** The day the money arrived (`2027-03-29`). */
  paidOn: string;
  /** How it was paid, as payment-web-library names it (`card`, `mb-way`, `multibanco`, `bank-transfer`, `cash`, `credit`). */
  method: string;
}

/** A document the provider made final. */
export interface IssuedDocument {
  externalId: string;
  /** The legal number as printed (`FR A/14`). */
  number: string;
  /** The ATCUD, or `N/D` where the provider gives none. */
  atcud: string;
  /** InvoiceXpress's public token (the permalink's last part), for providers that have one. */
  permalinkToken?: string;
  /** The total and tax the provider computed: the legal document's figures, kept by this library. */
  total: Money;
  tax: Money;
}

/** An email the provider sends with the document. */
export interface ProviderEmail {
  to: string;
  subject?: string;
  body?: string;
}

/** A month of documents for the accountant. */
export interface SaftPeriod {
  year: number;
  /** 1–12. */
  month: number;
}

/** The SAF-T file: still being made, ready at an address (valid for a while), or nothing to export that month. */
export type SaftExport = { status: "pending" } | { status: "ready"; url: string } | { status: "empty" };

/**
 * A certified invoicing service (or a stand-in), behind which this library issues every document. Each method throws
 * an `InvoicingProviderError` when the provider fails or refuses; one the provider can't do throws it with
 * `provider-unsupported` (and is missing from `capabilities`).
 *
 * Adding a provider: a module implementing this, a migration adding its table `invoice_<identifier>` (`external_id`,
 * `number`, `atcud`) to the origin check, and its identifier in `INVOICE_ORIGINS` and `INVOICE_ISSUED_TABLES` (see
 * the README).
 */
export interface InvoicingProvider {
  /** Kebab-case, naming its table (`invoice-express` → `invoice_invoice_express`). */
  readonly identifier: string;
  readonly capabilities: readonly InvoicingCapability[];
  issueInvoice(document: ProviderDocument): Promise<IssuedDocument>;
  issueInvoiceReceipt(document: ProviderDocument): Promise<IssuedDocument>;
  issueCreditNote(note: ProviderCreditNote): Promise<IssuedDocument>;
  issueReceipt(receipt: ProviderReceipt): Promise<IssuedDocument>;
  /** The PDF's bytes, or null while the provider is still making it. */
  readPdf(reference: ProviderReference): Promise<Uint8Array | null>;
  cancel(reference: ProviderReference, reason: string): Promise<void>;
  send(reference: ProviderReference, email: ProviderEmail): Promise<void>;
  exportSaft(period: SaftPeriod): Promise<SaftExport>;
}
