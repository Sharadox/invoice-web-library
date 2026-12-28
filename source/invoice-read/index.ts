import type { Kysely } from "kysely";
import { createMoney } from "@sharadox/money-web-library/money";
import { selectInvoiceSummaries, toInvoiceSummary } from "@sharadox/invoice-web-library/invoice-select";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { Invoice } from "@sharadox/invoice-web-library/invoice/type";

/**
 * One document with its lines (in order) and its failed attempts (oldest first), or null when there is none. Ids that
 * aren't UUIDs find nothing.
 *
 * @example
 * const invoice = await readInvoice(database, invoiceId, "EUR");
 */
export async function readInvoice(
  database: Kysely<InvoiceDatabase>,
  invoiceId: string,
  currency: string,
): Promise<Invoice | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invoiceId)) return null;
  const row = await selectInvoiceSummaries(database).where("invoice.id", "=", invoiceId).executeTakeFirst();
  if (!row) return null;
  const lines = await database
    .selectFrom("invoice_line")
    .select(["position", "description", "quantity", "unit_amount", "tax_rate_basis_points"])
    .where("invoice_id", "=", invoiceId)
    .orderBy("position")
    .execute();
  const failures = await database
    .selectFrom("invoice_issue_failed")
    .select(["message_identifier", "created_at"])
    .where("invoice_id", "=", invoiceId)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  return {
    ...toInvoiceSummary(row, currency),
    lines: lines.map((line) => ({
      position: line.position,
      description: line.description,
      quantity: line.quantity,
      unitAmount: createMoney(Number(line.unit_amount), currency),
      taxRateBasisPoints: line.tax_rate_basis_points,
    })),
    failures: failures.map(({ message_identifier, created_at }) => ({
      messageIdentifier: message_identifier,
      at: created_at,
    })),
  };
}
