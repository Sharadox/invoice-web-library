import type { InvoicingProviderErrorIdentifier } from "@sharadox/invoice-web-library/invoicing-provider-error/type";

/**
 * A provider's failure: its identifier (see `InvoicingProviderErrorIdentifier`), and the provider's own messages for
 * logs (never a key or a token).
 *
 * @example
 * throw new InvoicingProviderError("provider-refused", ["The cancellation reason is a required field"]);
 */
export class InvoicingProviderError extends Error {
  readonly identifier: InvoicingProviderErrorIdentifier;
  readonly details: readonly string[];
  constructor(identifier: InvoicingProviderErrorIdentifier, details: readonly string[] = []) {
    super(details.length ? `${identifier}: ${details.join("; ")}` : identifier);
    this.name = "InvoicingProviderError";
    this.identifier = identifier;
    this.details = details;
  }
}

/**
 * Whether something thrown is an `InvoicingProviderError`.
 *
 * @example
 * if (isInvoicingProviderError(error)) await recordFailure(error.identifier);
 */
export function isInvoicingProviderError(error: unknown): error is InvoicingProviderError {
  return error instanceof InvoicingProviderError;
}
