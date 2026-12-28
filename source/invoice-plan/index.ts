import { sql, type Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { calculateTotals } from "@sharadox/money-web-library/total-calculate";
import { INVOICE_REASON_MAXIMUM_LENGTH } from "@sharadox/invoice-web-library/invoice";
import { checkInvoiceLines } from "@sharadox/invoice-web-library/invoice-line-check";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { INVOICE_KIND_SQL, INVOICE_STATE_SQL } from "@sharadox/invoice-web-library/invoice-select";
import { invoiceToday } from "@sharadox/invoice-web-library/invoice-today";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { InvoicePlan } from "@sharadox/invoice-web-library/invoice-plan/type";
import type { ProviderLine } from "@sharadox/invoice-web-library/invoicing-provider/type";

/** Each kind's type table. */
const TYPE_TABLES = {
  invoice: "invoice_invoice",
  "invoice-receipt": "invoice_invoice_receipt",
  receipt: "invoice_receipt",
  "credit-note": "invoice_credit_note",
} as const;

/** A date `yyyy-mm-dd` that is one. */
const isDate = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && new Date(`${text}T00:00:00Z`).toISOString().startsWith(text);

/**
 * Locks an issued document a credit note or a receipt is made for, and answers what the new one needs from it: its
 * client, total, origin, and what its credit notes or receipts (not canceled) already cover.
 */
async function lockSource(transaction: Kysely<InvoiceDatabase>, invoiceId: string, covering: "credit" | "receipt") {
  const source = await transaction
    .selectFrom("invoice")
    .select([
      "id",
      "customer_party_id",
      "total_amount",
      INVOICE_KIND_SQL.as("kind"),
      INVOICE_STATE_SQL.as("state"),
      sql<string>`case
        when exists (select 1 from invoice_invoice_express where invoice_id = invoice.id) then 'invoice-express'
        when exists (select 1 from invoice_moloni where invoice_id = invoice.id) then 'moloni'
        when exists (select 1 from invoice_memory where invoice_id = invoice.id) then 'memory'
        else 'recorded' end`.as("origin"),
      (covering === "credit"
        ? sql<string>`(select coalesce(sum(note.total_amount), 0)::text from invoice_credit_note_of link
            join invoice note on note.id = link.invoice_id where link.credited_invoice_id = invoice.id
            and not exists (select 1 from invoice_canceled where invoice_id = note.id))`
        : sql<string>`(select coalesce(sum(paid.total_amount), 0)::text from invoice_receipt_of link
            join invoice paid on paid.id = link.invoice_id where link.paid_invoice_id = invoice.id
            and not exists (select 1 from invoice_canceled where invoice_id = paid.id))`
      ).as("covered"),
    ])
    .where("id", "=", invoiceId)
    .forUpdate()
    .executeTakeFirst();
  if (!source) throw new InvoiceRefusal("invoice-missing");
  if (source.state === "draft") throw new InvoiceRefusal("invoice-draft");
  if (source.state === "canceled") throw new InvoiceRefusal("invoice-canceled");
  return { ...source, total: Number(source.total_amount), covered: Number(source.covered) };
}

/**
 * Plans a document the provider will issue: its row, type, lines and totals (money-web-library's `calculateTotals`,
 * the company's `pricesIncludeTax`), what it credits or pays, and its draft naming the provider, in one transaction
 * (the caller's, when it is in one), without calling the provider: `issueDraftInvoice` does, after the commit (a
 * provider call never holds a transaction open, and a draft that fails is retried by `retryDraftInvoices`). A credit
 * note never credits more than its invoice's total, nor receipts cover more than it; both lock the invoice first, and
 * need it issued by this provider (a credit note may also credit a document made elsewhere, by its number). A provider
 * that can't issue (`recorded`) plans too: its draft waits in Finance's To Invoice list (`listInvoices` of drafts) for
 * the document made elsewhere (`recordInvoice` with `draftInvoiceId`), so recording a payment never depends on its
 * document. Answers the id. Refusals: `invoice-missing`, `invoice-draft`, `invoice-canceled`,
 * `invoice-not-creditable`, `invoice-not-payable`, `provider-other`, `lines-invalid`, `amount-invalid`,
 * `date-invalid`, `reason-invalid`, `payment-method-invalid`, `credit-exceeded`, `payment-exceeded`.
 *
 * @example
 * const invoiceId = await planInvoice(database, { kind: "invoice-receipt", customerPartyId, lines }, options);
 */
export async function planInvoice(
  database: Kysely<InvoiceDatabase>,
  plan: InvoicePlan,
  options: InvoiceOptions,
): Promise<string> {
  const { provider, configuration } = options;
  const issuedOn = plan.issuedOn ?? invoiceToday(options);
  if (!isDate(issuedOn)) throw new InvoiceRefusal("date-invalid");
  let lines: ProviderLine[] = [];
  let total = 0;
  let tax = 0;
  if (plan.kind === "receipt") {
    const { amount } = plan;
    if (amount.currency !== configuration.currency || !Number.isSafeInteger(amount.amount) || amount.amount <= 0)
      throw new InvoiceRefusal("amount-invalid");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(plan.paymentMethod)) throw new InvoiceRefusal("payment-method-invalid");
    total = amount.amount;
  } else {
    lines = checkInvoiceLines(plan.lines, configuration.currency);
    const totals = calculateTotals({
      currency: configuration.currency,
      pricesIncludeTax: configuration.pricesIncludeTax,
      lines: lines.map(({ quantity, unitAmount, taxRateBasisPoints }) => ({
        quantity,
        unitAmount,
        taxBasisPoints: taxRateBasisPoints,
      })),
    });
    total = totals.gross.amount;
    tax = totals.tax.amount;
  }
  const reason = plan.kind === "credit-note" ? plan.reason.trim() : "";
  if (plan.kind === "credit-note" && (reason.length === 0 || reason.length > INVOICE_REASON_MAXIMUM_LENGTH))
    throw new InvoiceRefusal("reason-invalid");
  return inTransaction(database, async (transaction) => {
    let customerPartyId: string;
    if (plan.kind === "credit-note" || plan.kind === "receipt") {
      const receipt = plan.kind === "receipt";
      const source = await lockSource(
        transaction,
        receipt ? plan.paidInvoiceId : plan.creditedInvoiceId,
        receipt ? "receipt" : "credit",
      );
      if (receipt ? source.kind !== "invoice" : !["invoice", "invoice-receipt"].includes(source.kind))
        throw new InvoiceRefusal(receipt ? "invoice-not-payable" : "invoice-not-creditable");
      if (source.origin !== provider.identifier && (receipt || source.origin !== "recorded"))
        throw new InvoiceRefusal("provider-other");
      if (source.covered + total > source.total)
        throw new InvoiceRefusal(receipt ? "payment-exceeded" : "credit-exceeded");
      customerPartyId = source.customer_party_id;
    } else customerPartyId = plan.customerPartyId;
    const { id } = await transaction
      .insertInto("invoice")
      .values({ customer_party_id: customerPartyId, total_amount: total, tax_amount: tax, issued_on: issuedOn })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto(TYPE_TABLES[plan.kind]).values({ invoice_id: id }).execute();
    if (lines.length)
      await transaction
        .insertInto("invoice_line")
        .values(
          lines.map((line, index) => ({
            invoice_id: id,
            position: index + 1,
            description: line.description,
            quantity: line.quantity,
            unit_amount: line.unitAmount.amount,
            tax_rate_basis_points: line.taxRateBasisPoints,
          })),
        )
        .execute();
    if (plan.kind === "credit-note")
      await transaction
        .insertInto("invoice_credit_note_of")
        .values({ invoice_id: id, credited_invoice_id: plan.creditedInvoiceId, reason_text: reason })
        .execute();
    if (plan.kind === "receipt")
      await transaction
        .insertInto("invoice_receipt_of")
        .values({ invoice_id: id, paid_invoice_id: plan.paidInvoiceId, payment_method_identifier: plan.paymentMethod })
        .execute();
    await transaction
      .insertInto("invoice_draft")
      .values({ invoice_id: id, provider_identifier: provider.identifier })
      .execute();
    return id;
  });
}
