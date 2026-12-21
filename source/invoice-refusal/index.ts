import type { InvoiceRefusalReason } from "@sharadox/invoice-web-library/invoice-refusal/type";

/**
 * An invoice operation refused for a known reason (see `InvoiceRefusalReason`): the operations answer it as
 * `{ refused: reason }`, and screens translate it.
 *
 * @example
 * throw new InvoiceRefusal("invoice-draft");
 */
export class InvoiceRefusal extends Error {
  readonly reason: InvoiceRefusalReason;
  constructor(reason: InvoiceRefusalReason) {
    super(reason);
    this.name = "InvoiceRefusal";
    this.reason = reason;
  }
}

/**
 * Whether something thrown is an `InvoiceRefusal`.
 *
 * @example
 * if (isInvoiceRefusal(error)) return { refused: error.reason };
 */
export function isInvoiceRefusal(error: unknown): error is InvoiceRefusal {
  return error instanceof InvoiceRefusal;
}
