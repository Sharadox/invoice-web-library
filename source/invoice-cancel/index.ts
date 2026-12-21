import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { INVOICE_REASON_MAXIMUM_LENGTH } from "@sharadox/invoice-web-library/invoice";
import { readInvoice } from "@sharadox/invoice-web-library/invoice-read";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { callProvider } from "@sharadox/invoice-web-library/provider-call";
import { invoiceToday } from "@sharadox/invoice-web-library/invoice-today";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { Invoice } from "@sharadox/invoice-web-library/invoice/type";

/**
 * Cancels (annuls) a document, with why. A draft is canceled here alone (it was never final, and stops being
 * retried). An issued document is canceled at its provider first, only on the day it is dated (in the company's time
 * zone: later, credit it instead) and only when no credit note or receipt (not canceled) depends on it; a document
 * made elsewhere was canceled there, and is recorded as canceled here on any day. `invoice-canceled` follows.
 * Refusals: `invoice-missing`, `invoice-canceled`, `reason-invalid`, `invoice-in-use`, `cancel-too-late`,
 * `provider-other`, `provider-unsupported`.
 *
 * @example
 * await cancelInvoice(database, { invoiceId, reason: "Issued to the wrong client." }, options);
 */
export async function cancelInvoice(
  database: Kysely<InvoiceDatabase>,
  { invoiceId, reason }: { invoiceId: string; reason: string },
  options: InvoiceOptions,
): Promise<Invoice> {
  const { provider, configuration, onEvent } = options;
  const text = reason.trim();
  if (text.length === 0 || text.length > INVOICE_REASON_MAXIMUM_LENGTH) throw new InvoiceRefusal("reason-invalid");
  await inTransaction(database, async (transaction) => {
    const invoice = await readInvoice(transaction, invoiceId, configuration.currency);
    if (!invoice) throw new InvoiceRefusal("invoice-missing");
    await sql`select id from invoice where id = ${invoiceId} for update`.execute(transaction);
    if (invoice.state === "canceled") throw new InvoiceRefusal("invoice-canceled");
    if (invoice.origin !== "draft") {
      const dependent = await sql<{ count: number }>`
        select count(*)::int as count from invoice dependent
        where (exists (select 1 from invoice_credit_note_of where invoice_id = dependent.id and credited_invoice_id = ${invoiceId})
          or exists (select 1 from invoice_receipt_of where invoice_id = dependent.id and paid_invoice_id = ${invoiceId}))
          and not exists (select 1 from invoice_canceled where invoice_id = dependent.id)`.execute(transaction);
      if (dependent.rows[0]!.count > 0) throw new InvoiceRefusal("invoice-in-use");
      if (invoice.origin !== "recorded") {
        if (invoice.issuedOn !== invoiceToday(options)) throw new InvoiceRefusal("cancel-too-late");
        if (invoice.origin !== provider.identifier) throw new InvoiceRefusal("provider-other");
        if (!provider.capabilities.includes("cancel")) throw new InvoiceRefusal("provider-unsupported");
        await callProvider(() => provider.cancel({ kind: invoice.kind, externalId: invoice.externalId! }, text));
      }
    }
    await transaction.insertInto("invoice_canceled").values({ invoice_id: invoiceId, reason_text: text }).execute();
  });
  const canceled = (await readInvoice(database, invoiceId, configuration.currency))!;
  await onEvent?.({ type: "invoice-canceled", invoice: canceled });
  return canceled;
}
