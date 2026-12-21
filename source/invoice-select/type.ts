import type { selectInvoiceSummaries } from "@sharadox/invoice-web-library/invoice-select";

/** One row of `selectInvoiceSummaries`. */
export type InvoiceSummaryRow = Awaited<
  ReturnType<ReturnType<typeof selectInvoiceSummaries>["executeTakeFirstOrThrow"]>
>;
