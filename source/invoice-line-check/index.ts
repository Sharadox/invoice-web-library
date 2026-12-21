import { readDecimal } from "@sharadox/money-web-library/decimal-read";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { INVOICE_DESCRIPTION_MAXIMUM_LENGTH, INVOICE_LINE_MAXIMUM } from "@sharadox/invoice-web-library/invoice";
import type { InvoiceLineInput } from "@sharadox/invoice-web-library/invoice/type";
import type { ProviderLine } from "@sharadox/invoice-web-library/invoicing-provider/type";

/** A quantity as an exact decimal string with three places, or undefined when it isn't one the table holds. */
function readQuantity(quantity: number | string): string | undefined {
  let decimal;
  try {
    decimal = readDecimal(quantity);
  } catch {
    return undefined;
  }
  const thousandths = (decimal.units * 1000n) / decimal.scale;
  if ((decimal.units * 1000n) % decimal.scale !== 0n || thousandths <= 0n || thousandths > 999_999_999_999n)
    return undefined;
  const text = thousandths.toString().padStart(4, "0");
  return `${text.slice(0, -3)}.${text.slice(-3)}`;
}

/**
 * A document's lines, checked and written as stored and sent: 1 to 500 of them, each with a description (trimmed,
 * 1–200 characters), a quantity above zero with at most three decimals, a unit amount in the company's currency
 * (never negative) and a tax rate of 0–10000 basis points. Throws `InvoiceRefusal("lines-invalid")` otherwise.
 *
 * @example
 * checkInvoiceLines([{ description: "Cushion", quantity: 2, unitAmount, taxRateBasisPoints: 2300 }], "EUR");
 */
export function checkInvoiceLines(lines: readonly InvoiceLineInput[], currency: string): ProviderLine[] {
  if (lines.length === 0 || lines.length > INVOICE_LINE_MAXIMUM) throw new InvoiceRefusal("lines-invalid");
  return lines.map(({ description, quantity, unitAmount, taxRateBasisPoints }) => {
    const text = description.trim();
    const exact = readQuantity(quantity);
    if (
      text.length === 0 ||
      text.length > INVOICE_DESCRIPTION_MAXIMUM_LENGTH ||
      exact === undefined ||
      unitAmount.currency !== currency ||
      !Number.isSafeInteger(unitAmount.amount) ||
      unitAmount.amount < 0 ||
      !Number.isInteger(taxRateBasisPoints) ||
      taxRateBasisPoints < 0 ||
      taxRateBasisPoints > 10000
    )
      throw new InvoiceRefusal("lines-invalid");
    return { description: text, quantity: exact, unitAmount, taxRateBasisPoints };
  });
}
