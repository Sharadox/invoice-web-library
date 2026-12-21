import type { ReactNode } from "react";
import type { Page } from "@sharadox/interface-web-library/page/type";
import type { PageRead } from "@sharadox/interface-web-library/paged-list/type";
import type { InvoiceLocale } from "@sharadox/invoice-web-library/invoice-words/type";
import type { InvoiceSummary } from "@sharadox/invoice-web-library/invoice/type";

export interface InvoiceTableProperties {
  locale: InvoiceLocale;
  /** The first page, on its way (`listInvoices`). */
  invoices: Promise<Page<InvoiceSummary>>;
  /** Reads the next page (a server action around `listInvoices` with the same filters), as the list's end nears. */
  readInvoicePage: PageRead<InvoiceSummary>;
  /** A document's page. */
  invoiceHref: (invoice: InvoiceSummary) => string;
  /** The client's name of a document (from the party library), shown beside it; left out, no Client column. */
  customerName?: (invoice: InvoiceSummary) => string;
  /** What the table holds ("Ana's Invoices"); the words' Invoices by default. */
  caption?: string;
  /** The way to make or record the first one, shown when there is none. */
  addAction?: ReactNode;
}
