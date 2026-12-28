import { zonedParts } from "@sharadox/time-web-library/zoned-time";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";

/**
 * Today's date in the company's time zone (`2027-03-29`), by the options' clock.
 *
 * @example
 * const issuedOn = invoiceToday(options);
 */
export function invoiceToday({ configuration, now = () => new Date() }: Pick<InvoiceOptions, "configuration" | "now">) {
  return zonedParts(now(), configuration.timeZone).date;
}
