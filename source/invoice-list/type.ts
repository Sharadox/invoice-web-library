import type { PageInput } from "@sharadox/interface-web-library/page/type";
import type { InvoiceKind, InvoiceState } from "@sharadox/invoice-web-library/invoice/type";

/** Which documents to list: of one client, of some kinds or states, dated within a span, a page at a time. */
export interface InvoiceListInput extends PageInput {
  customerPartyId?: string;
  kinds?: InvoiceKind[];
  states?: InvoiceState[];
  /** Dated on or after (`2027-03-01`). */
  from?: string;
  /** Dated on or before. */
  to?: string;
  /** A part of the number. */
  search?: string;
}
