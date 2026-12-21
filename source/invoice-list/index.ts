import { sql, type Kysely } from "kysely";
import { readPage } from "@sharadox/interface-web-library/page";
import {
  INVOICE_KIND_SQL,
  INVOICE_STATE_SQL,
  selectInvoiceSummaries,
  toInvoiceSummary,
} from "@sharadox/invoice-web-library/invoice-select";
import type { Page } from "@sharadox/interface-web-library/page/type";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceListInput } from "@sharadox/invoice-web-library/invoice-list/type";
import type { InvoiceSummary } from "@sharadox/invoice-web-library/invoice/type";

/** A text for `like` that matches itself only. */
const literal = (text: string) => text.replace(/[\\%_]/g, (character) => `\\${character}`);

/**
 * A page of documents, newest first (by date, then as made), up to 100 at a time (`readPage`): all of them, or those
 * of one client, of some kinds or states, dated within `from`–`to`, or whose number holds `search`. Throws
 * `PageInputError` for a wrong `limit` or `cursor`.
 *
 * @example
 * const page = await listInvoices(database, { customerPartyId, states: ["issued", "sent"] }, "EUR");
 */
export async function listInvoices(
  database: Kysely<InvoiceDatabase>,
  { customerPartyId, kinds, states, from, to, search, cursor, limit }: InvoiceListInput,
  currency: string,
): Promise<Page<InvoiceSummary>> {
  let query = selectInvoiceSummaries(database);
  if (customerPartyId) query = query.where("invoice.customer_party_id", "=", customerPartyId);
  if (kinds?.length) query = query.where(INVOICE_KIND_SQL, "in", kinds);
  if (states?.length) query = query.where(INVOICE_STATE_SQL, "in", states);
  if (from) query = query.where("invoice.issued_on", ">=", from);
  if (to) query = query.where("invoice.issued_on", "<=", to);
  const words = search?.trim();
  if (words)
    query = query.where(
      sql`coalesce(invoice_invoice_express.number, invoice_moloni.number, invoice_memory.number, invoice_recorded.number)`,
      "ilike",
      `%${literal(words)}%`,
    );
  const page = await readPage(
    query,
    [
      { expression: sql`invoice.issued_on::timestamp`, direction: "desc", type: "timestamp" },
      { expression: sql`invoice.id`, direction: "desc", type: "uuid" },
    ],
    { cursor, limit },
  );
  return { items: page.items.map((row) => toInvoiceSummary(row, currency)), nextCursor: page.nextCursor };
}
