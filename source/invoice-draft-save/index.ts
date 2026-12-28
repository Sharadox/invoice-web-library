import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkInvoiceFigures } from "@sharadox/invoice-web-library/invoice-figure-check";
import { readInvoice } from "@sharadox/invoice-web-library/invoice-read";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import type { InvoiceDraftSave } from "@sharadox/invoice-web-library/invoice-draft-save/type";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { Invoice } from "@sharadox/invoice-web-library/invoice/type";

/** Each kind a new draft may have, and its type table. */
const TYPE_TABLES = { invoice: "invoice_invoice", "invoice-receipt": "invoice_invoice_receipt" } as const;

/**
 * Saves a draft of a document made elsewhere (Sage 50c) before its PDF is there: its figures as printed (number and
 * ATCUD, date, total, tax, checked as `recordInvoice` checks them) in `invoice_recorded_draft`, the document staying a
 * draft of the `recorded` provider (listed To Invoice, never issued by a provider set up later). Recording it needs
 * the PDF: `recordInvoice` with `draftInvoiceId` and `fileId` makes it final. With `draftInvoiceId` it writes new
 * figures for a draft there is (one saved before, or one queued To Invoice, whose kind, client and lines stay).
 * Refusals: `number-invalid`, `atcud-invalid`, `date-invalid`, `amount-invalid`, `invoice-missing`,
 * `invoice-canceled`, `invoice-not-draft`.
 *
 * @example
 * const draft = await saveInvoiceDraft(database, { kind: "invoice-receipt", customerPartyId, number: "FR 2027/14",
 *   atcud: "JJ37GTBF-14", issuedOn: "2027-03-29", total, tax }, options);
 * await recordInvoice(database, { draftInvoiceId: draft.id, ...figures, fileId }, options);
 */
export async function saveInvoiceDraft(
  database: Kysely<InvoiceDatabase>,
  draft: InvoiceDraftSave,
  { configuration }: Pick<InvoiceOptions, "configuration">,
): Promise<Invoice> {
  const { currency } = configuration;
  const { number, atcud } = checkInvoiceFigures(draft, currency);
  const amounts = { total_amount: draft.total.amount, tax_amount: draft.tax.amount, issued_on: draft.issuedOn };
  const id = await inTransaction(database, async (transaction) => {
    if (draft.draftInvoiceId === undefined) {
      const { id: invoiceId } = await transaction
        .insertInto("invoice")
        .values({ customer_party_id: draft.customerPartyId, ...amounts })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction.insertInto(TYPE_TABLES[draft.kind]).values({ invoice_id: invoiceId }).execute();
      await transaction
        .insertInto("invoice_draft")
        .values({ invoice_id: invoiceId, provider_identifier: "recorded" })
        .execute();
      await transaction.insertInto("invoice_recorded_draft").values({ invoice_id: invoiceId, number, atcud }).execute();
      return invoiceId;
    }
    const invoiceId = draft.draftInvoiceId;
    await transaction.selectFrom("invoice").select("id").where("id", "=", invoiceId).forUpdate().execute();
    const found = await readInvoice(transaction, invoiceId, currency);
    if (!found) throw new InvoiceRefusal("invoice-missing");
    if (found.state === "canceled") throw new InvoiceRefusal("invoice-canceled");
    if (found.state !== "draft") throw new InvoiceRefusal("invoice-not-draft");
    await transaction
      .insertInto("invoice_recorded_draft")
      .values({ invoice_id: invoiceId, number, atcud })
      .onConflict((conflict) => conflict.column("invoice_id").doUpdateSet({ number, atcud }))
      .execute();
    await transaction.updateTable("invoice").set(amounts).where("id", "=", invoiceId).execute();
    return invoiceId;
  });
  return (await readInvoice(database, id, currency))!;
}
