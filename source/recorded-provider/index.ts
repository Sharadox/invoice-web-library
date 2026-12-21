import { InvoicingProviderError } from "@sharadox/invoice-web-library/invoicing-provider-error";
import type { InvoicingProvider } from "@sharadox/invoice-web-library/invoicing-provider/type";

/** Every call of the recorded provider: it does nothing at a provider. */
const nothing = async (): Promise<never> => {
  throw new InvoicingProviderError("provider-unsupported");
};

/**
 * The provider of a company whose invoices are made elsewhere (Sage 50c, a desktop program no web platform can
 * drive): it issues nothing and can do nothing (`capabilities` is empty). Finance records each document made there,
 * with its number, ATCUD and PDF (`recordInvoice`); the platform lists payments still to invoice, emails the PDFs
 * itself, and the accountant takes the SAF-T from the other program.
 *
 * @example
 * const provider = process.env.INVOICE_EXPRESS_API_KEY ? createInvoiceExpressProvider({ apiKey }) : createRecordedInvoicingProvider();
 */
export function createRecordedInvoicingProvider(): InvoicingProvider {
  return {
    identifier: "recorded",
    capabilities: [],
    issueInvoice: nothing,
    issueInvoiceReceipt: nothing,
    issueCreditNote: nothing,
    issueReceipt: nothing,
    readPdf: nothing,
    cancel: nothing,
    send: nothing,
    exportSaft: nothing,
  };
}
