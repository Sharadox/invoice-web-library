import { INVOICE_NUMBER_MAXIMUM_LENGTH } from "@sharadox/invoice-web-library/invoice";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import type { InvoiceDraftFigures } from "@sharadox/invoice-web-library/invoice-record/type";

/** A typed-in identifier (number, ATCUD) trimmed, or undefined when it isn't one. */
const identifier = (text: string) => {
  const trimmed = text.trim().replace(/\s+/g, " ");
  return trimmed.length > 0 && trimmed.length <= INVOICE_NUMBER_MAXIMUM_LENGTH ? trimmed : undefined;
};

/**
 * Checks the figures of a document made elsewhere as typed (its number and ATCUD, date, total and tax in the company's
 * currency) and answers its number and ATCUD trimmed. Throws `InvoiceRefusal`: `number-invalid`, `atcud-invalid`,
 * `date-invalid` or `amount-invalid` (another currency, not whole cents, a total of zero or less, a negative tax or
 * one above the total).
 *
 * @example
 * const { number, atcud } = checkInvoiceFigures({ number: " FR 2027/14 ", atcud, issuedOn, total, tax }, "EUR");
 */
export function checkInvoiceFigures(
  { number: typedNumber, atcud: typedAtcud, issuedOn, total, tax }: InvoiceDraftFigures,
  currency: string,
): { number: string; atcud: string } {
  const number = identifier(typedNumber);
  if (!number) throw new InvoiceRefusal("number-invalid");
  const atcud = identifier(typedAtcud);
  if (!atcud) throw new InvoiceRefusal("atcud-invalid");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issuedOn) || Number.isNaN(Date.parse(issuedOn)))
    throw new InvoiceRefusal("date-invalid");
  if (
    total.currency !== currency ||
    tax.currency !== currency ||
    !Number.isSafeInteger(total.amount) ||
    !Number.isSafeInteger(tax.amount) ||
    total.amount <= 0 ||
    tax.amount < 0 ||
    tax.amount > total.amount
  )
    throw new InvoiceRefusal("amount-invalid");
  return { number, atcud };
}
