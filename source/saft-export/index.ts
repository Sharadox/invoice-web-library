import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { callProvider } from "@sharadox/invoice-web-library/provider-call";
import { invoiceToday } from "@sharadox/invoice-web-library/invoice-today";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { SaftExport, SaftPeriod } from "@sharadox/invoice-web-library/invoicing-provider/type";

/**
 * The SAF-T (PT) file of a month, for the accountant, from the provider: `pending` while it is made (ask again),
 * `ready` with its address, or `empty`. Months from 2015 to the current one. Refusals: `period-invalid`,
 * `provider-unsupported` (the file comes from wherever the documents are made: Sage, Moloni's own screens).
 *
 * @example
 * const saft = await exportSaft({ year: 2027, month: 3 }, options);
 */
export async function exportSaft({ year, month }: SaftPeriod, options: InvoiceOptions): Promise<SaftExport> {
  const today = invoiceToday(options);
  const asked = `${year}-${String(month).padStart(2, "0")}`;
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    year < 2015 ||
    month < 1 ||
    month > 12 ||
    asked > today.slice(0, 7)
  )
    throw new InvoiceRefusal("period-invalid");
  if (!options.provider.capabilities.includes("saft")) throw new InvoiceRefusal("provider-unsupported");
  return callProvider(() => options.provider.exportSaft({ year, month }));
}
