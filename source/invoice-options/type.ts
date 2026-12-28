import type { FileServer } from "@sharadox/file-web-library/file-server/type";
import type { Invoice, InvoiceConfiguration, InvoiceCustomer } from "@sharadox/invoice-web-library/invoice/type";
import type { InvoicingProvider, ProviderEmail } from "@sharadox/invoice-web-library/invoicing-provider/type";

/** Something that happened to a document, for the application (emails, Communications, the feed). */
export type InvoiceEvent =
  | { type: "invoice-issued"; invoice: Invoice }
  | { type: "invoice-failed"; invoice: Invoice; messageIdentifier: string }
  | { type: "invoice-recorded"; invoice: Invoice }
  | { type: "invoice-canceled"; invoice: Invoice }
  | { type: "invoice-sent"; invoice: Invoice };

/** What the invoice functions work with: the company's settings, its provider, and the application's parts. */
export interface InvoiceOptions {
  configuration: InvoiceConfiguration;
  provider: InvoicingProvider;
  /** The client a document is issued to, from its Party (party-web-library's `readParty`, mapped). */
  readCustomer: (partyId: string) => Promise<InvoiceCustomer>;
  /** Where PDFs are stored (file-web-library's server without its database, which is the functions' own). */
  files?: Omit<FileServer, "database">;
  /** Sends a document by email when its provider can't (`recorded`, Moloni): the application's own email with the PDF. */
  deliver?: (invoice: Invoice, email: ProviderEmail) => Promise<void>;
  /** Told of each event, after the change is stored. */
  onEvent?: (event: InvoiceEvent) => Promise<void> | void;
  /** The clock; `new Date()` by default. */
  now?: () => Date;
}
