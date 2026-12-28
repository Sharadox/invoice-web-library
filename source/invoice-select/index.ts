import { sql, type Kysely } from "kysely";
import { createMoney } from "@sharadox/money-web-library/money";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceSummaryRow } from "@sharadox/invoice-web-library/invoice-select/type";
import type {
  InvoiceKind,
  InvoiceOrigin,
  InvoiceState,
  InvoiceSummary,
} from "@sharadox/invoice-web-library/invoice/type";

/** The SQL of a document's kind. */
export const INVOICE_KIND_SQL = sql<InvoiceKind>`case
  when exists (select 1 from invoice_invoice where invoice_id = invoice.id) then 'invoice'
  when exists (select 1 from invoice_invoice_receipt where invoice_id = invoice.id) then 'invoice-receipt'
  when exists (select 1 from invoice_receipt where invoice_id = invoice.id) then 'receipt'
  else 'credit-note' end`;

/** The SQL of a document's state. */
export const INVOICE_STATE_SQL = sql<InvoiceState>`case
  when exists (select 1 from invoice_canceled where invoice_id = invoice.id) then 'canceled'
  when exists (select 1 from invoice_draft where invoice_id = invoice.id) then 'draft'
  when exists (select 1 from invoice_sent where invoice_id = invoice.id) then 'sent'
  else 'issued' end`;

/**
 * Every document's summary as one query (its kind, state, origin, number and ATCUD from whichever origin table it
 * has, the figures typed for a draft of a document made elsewhere, its PDF, what it credits or pays, what its credit notes took back), for `where`, ordering and paging.
 *
 * @example
 * const rows = await selectInvoiceSummaries(database).where("invoice.id", "=", invoiceId).execute();
 */
export function selectInvoiceSummaries(database: Kysely<InvoiceDatabase>) {
  return database
    .selectFrom("invoice")
    .leftJoin("invoice_draft", "invoice_draft.invoice_id", "invoice.id")
    .leftJoin("invoice_invoice_express", "invoice_invoice_express.invoice_id", "invoice.id")
    .leftJoin("invoice_moloni", "invoice_moloni.invoice_id", "invoice.id")
    .leftJoin("invoice_memory", "invoice_memory.invoice_id", "invoice.id")
    .leftJoin("invoice_recorded", "invoice_recorded.invoice_id", "invoice.id")
    .leftJoin("invoice_recorded_draft", "invoice_recorded_draft.invoice_id", "invoice.id")
    .leftJoin("invoice_file", "invoice_file.invoice_id", "invoice.id")
    .leftJoin("invoice_credit_note_of", "invoice_credit_note_of.invoice_id", "invoice.id")
    .leftJoin("invoice_receipt_of", "invoice_receipt_of.invoice_id", "invoice.id")
    .leftJoin("invoice_canceled", "invoice_canceled.invoice_id", "invoice.id")
    .select([
      "invoice.id",
      "invoice.customer_party_id",
      "invoice.total_amount",
      "invoice.tax_amount",
      sql<string>`invoice.issued_on::text`.as("issued_on"),
      "invoice.created_at",
      INVOICE_KIND_SQL.as("kind"),
      INVOICE_STATE_SQL.as("state"),
      sql<InvoiceOrigin>`case
        when invoice_draft.id is not null then 'draft'
        when invoice_invoice_express.id is not null then 'invoice-express'
        when invoice_moloni.id is not null then 'moloni'
        when invoice_memory.id is not null then 'memory'
        else 'recorded' end`.as("origin"),
      "invoice_draft.provider_identifier",
      sql<
        string | null
      >`coalesce(invoice_invoice_express.number, invoice_moloni.number, invoice_memory.number, invoice_recorded.number)`.as(
        "number",
      ),
      sql<
        string | null
      >`coalesce(invoice_invoice_express.atcud, invoice_moloni.atcud, invoice_memory.atcud, invoice_recorded.atcud)`.as(
        "atcud",
      ),
      sql<
        string | null
      >`coalesce(invoice_invoice_express.external_id, invoice_moloni.external_id, invoice_memory.external_id)`.as(
        "external_id",
      ),
      "invoice_invoice_express.permalink_token",
      "invoice_recorded_draft.number as recorded_draft_number",
      "invoice_recorded_draft.atcud as recorded_draft_atcud",
      "invoice_file.file_id",
      "invoice_credit_note_of.credited_invoice_id",
      "invoice_receipt_of.paid_invoice_id",
      "invoice_canceled.reason_text as canceled_reason",
      sql<string>`(select coalesce(sum(note.total_amount), 0)::text from invoice_credit_note_of credit
        join invoice note on note.id = credit.invoice_id
        where credit.credited_invoice_id = invoice.id
          and not exists (select 1 from invoice_canceled where invoice_id = note.id))`.as("credited_amount"),
    ]);
}

/**
 * A summary row as the `InvoiceSummary` lists show, its amounts as Money in the company's currency.
 *
 * @example
 * const summaries = rows.map((row) => toInvoiceSummary(row, "EUR"));
 */
export function toInvoiceSummary(row: InvoiceSummaryRow, currency: string): InvoiceSummary {
  const total = createMoney(Number(row.total_amount), currency);
  const credited = createMoney(Number(row.credited_amount), currency);
  return {
    id: row.id,
    kind: row.kind,
    state: row.state,
    origin: row.origin,
    providerIdentifier: row.provider_identifier ?? row.origin,
    customerPartyId: row.customer_party_id,
    total,
    tax: createMoney(Number(row.tax_amount), currency),
    issuedOn: row.issued_on,
    number: row.number,
    atcud: row.atcud,
    externalId: row.external_id,
    permalinkToken: row.permalink_token,
    fileId: row.file_id,
    recordedDraft:
      row.recorded_draft_number === null
        ? null
        : { number: row.recorded_draft_number, atcud: row.recorded_draft_atcud! },
    creditedInvoiceId: row.credited_invoice_id,
    paidInvoiceId: row.paid_invoice_id,
    credited,
    creditState: credited.amount === 0 ? "none" : credited.amount >= total.amount ? "full" : "partial",
    canceledReason: row.canceled_reason,
    createdAt: row.created_at,
  };
}
