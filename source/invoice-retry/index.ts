import type { Kysely } from "kysely";
import { issueDraftInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import { INVOICE_ISSUED_TABLES } from "@sharadox/invoice-web-library/invoice-migration";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";

/**
 * The hourly job: issues again every draft this provider is to issue (not canceled), oldest first, up to `limit`
 * (50 by default), one at a time, with the drafts planned under a provider that couldn't issue (but receipts: see
 * `issueDraftInvoice`), which it takes over; never a draft saved from a document made elsewhere (`saveInvoiceDraft`). Answers how many were issued and how many failed again (recorded on
 * each). A provider that can't issue (`recorded`) tries nothing: its drafts wait for the documents made elsewhere.
 *
 * @example
 * const { issued, failed } = await retryDraftInvoices(database, options);
 */
export async function retryDraftInvoices(
  database: Kysely<InvoiceDatabase>,
  options: InvoiceOptions,
  { limit = 50 }: { limit?: number } = {},
): Promise<{ issued: number; failed: number }> {
  const { provider } = options;
  if (!provider.capabilities.includes("issue")) return { issued: 0, failed: 0 };
  const drafts = await database
    .selectFrom("invoice_draft")
    .innerJoin("invoice", "invoice.id", "invoice_draft.invoice_id")
    .select("invoice.id")
    .where((expression) =>
      expression.or([
        expression("invoice_draft.provider_identifier", "=", provider.identifier),
        expression.and([
          expression("invoice_draft.provider_identifier", "not in", Object.keys(INVOICE_ISSUED_TABLES)),
          expression.not(
            expression.exists(
              expression
                .selectFrom("invoice_receipt")
                .select("id")
                .whereRef("invoice_receipt.invoice_id", "=", "invoice.id"),
            ),
          ),
        ]),
      ]),
    )
    .where((expression) =>
      expression.not(
        expression.exists(
          expression
            .selectFrom("invoice_recorded_draft")
            .select("id")
            .whereRef("invoice_recorded_draft.invoice_id", "=", "invoice.id"),
        ),
      ),
    )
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
