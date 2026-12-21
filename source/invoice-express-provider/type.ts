/** How an InvoiceXpress account issues documents. */
export interface InvoiceExpressOptions {
  /** The account user's API key (`INVOICE_EXPRESS_API_KEY`). InvoiceXpress takes it only in the address; it is never logged. */
  apiKey: string;
  /** The API's address; `https://api-v3.app.invoicexpress.com` by default. */
  baseUrl?: string;
  /** Requests go through this (tests give `createTestInvoiceExpress().fetch`); the global `fetch` by default. */
  fetch?: typeof fetch;
  /** The series (sequence) to issue in; the account's default when left out. */
  sequenceId?: number;
  /** The item name every line is issued under (InvoiceXpress keeps items by name, 60 characters at most); `Service` by default. */
  itemName?: string;
  /** The unit of every line (one of InvoiceXpress's units); `service` by default. */
  unit?: string;
  /** The account's tax named for a rate in basis points; `IVA23` for 2300 by default (`IVA<percent>`). */
  taxName?: (basisPoints: number) => string;
  /** The AT exemption code (`M07`…) of documents with a line at 0%, when the company has one. */
  taxExemptionCode?: string;
  /** Payment methods (payment-web-library's) as SAF-T payment mechanisms; see `INVOICE_EXPRESS_PAYMENT_MECHANISMS`. */
  paymentMechanisms?: Record<string, string>;
}
