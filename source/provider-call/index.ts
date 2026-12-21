import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { isInvoicingProviderError } from "@sharadox/invoice-web-library/invoicing-provider-error";

/**
 * Runs a provider call, its failure answered as a refusal with the same identifier (`provider-unavailable`,
 * `provider-refused`…), so an operation answers `{ refused }` as for any other.
 *
 * @example
 * await callProvider(() => provider.cancel(reference, reason));
 */
export async function callProvider<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (isInvoicingProviderError(error)) throw new InvoiceRefusal(error.identifier);
    throw error;
  }
}
