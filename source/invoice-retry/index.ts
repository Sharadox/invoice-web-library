import type { Kysely } from "kysely";
import { issueDraftInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";

/**
 * The hourly job: issues again every draft this provider is to issue (not canceled), oldest first, up to `limit`
 * (50 by default), one at a time. Answers how many were issued and how many failed again (recorded on each).
 *
 * @example
 * const { issued, failed } = await retryDraftInvoices(database, options);
 */
export async function retryDraftInvoices(
  database: Kysely<InvoiceDatabase>,
  options: InvoiceOptions,
  { limit = 50 }: { limit?: number } = {},
): Promise<{ issued: number; failed: number }> {
  const drafts = await database
    .selectFrom("invoice_draft")
    .innerJoin("invoice", "invoice.id", "invoice_draft.invoice_id")
    .select("invoice.id")
    .where("invoice_draft.provider_identifier", "=", options.provider.identifier)
    .where((expression) =>
      expression.not(
        expression.exists(
          expression
            .selectFrom("invoice_canceled")
            .select("id")
            .whereRef("invoice_canceled.invoice_id", "=", "invoice.id"),
        ),
      ),
    )
    .orderBy("invoice.created_at")
    .orderBy("invoice.id")
    .limit(limit)
    .execute();
  let issued = 0;
  for (const { id } of drafts) if ((await issueDraftInvoice(database, id, options)).state !== "draft") issued += 1;
  return { issued, failed: drafts.length - issued };
}
