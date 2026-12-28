import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { INVOICE_ISSUED_TABLES } from "@sharadox/invoice-web-library/invoice-migration";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { readInvoice } from "@sharadox/invoice-web-library/invoice-read";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { isInvoicingProviderError } from "@sharadox/invoice-web-library/invoicing-provider-error";
import type { InvoiceDatabase } from "@sharadox/invoice-web-library/invoice-database/type";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { InvoicePlan } from "@sharadox/invoice-web-library/invoice-plan/type";
import type { Invoice } from "@sharadox/invoice-web-library/invoice/type";
import type {
  InvoicingProvider,
  IssuedDocument,
  ProviderDocument,
} from "@sharadox/invoice-web-library/invoicing-provider/type";

/** Reads a document that must exist. */
async function mustRead(database: Kysely<InvoiceDatabase>, invoiceId: string, currency: string): Promise<Invoice> {
  const invoice = await readInvoice(database, invoiceId, currency);
  if (!invoice) throw new InvoiceRefusal("invoice-missing");
  return invoice;
}

/** Every provider that issues: a provider that can't has no origin table of its own. */
const ISSUING_PROVIDERS: readonly string[] = Object.keys(INVOICE_ISSUED_TABLES);

/**
 * Whether a provider that issues may take over a draft planned under one that couldn't (a company that set up an
 * issuing provider since): any but a receipt, which pays a document made elsewhere that this provider never issued,
 * and but a draft saved from a document made elsewhere (`saveInvoiceDraft`), which exists already.
 */
const isAdoptable = (invoice: Invoice, provider: InvoicingProvider) =>
  provider.capabilities.includes("issue") &&
  !ISSUING_PROVIDERS.includes(invoice.providerIdentifier) &&
  invoice.kind !== "receipt" &&
  invoice.recordedDraft === null;

/** What the provider is asked to issue for a draft. */
async function askProvider(database: Kysely<InvoiceDatabase>, invoice: Invoice, options: InvoiceOptions) {
  const { provider, configuration, readCustomer } = options;
  const customer = await readCustomer(invoice.customerPartyId);
  const document: ProviderDocument = {
    invoiceId: invoice.id,
    customer,
    lines: invoice.lines.map(({ description, quantity, unitAmount, taxRateBasisPoints }) => ({
      description,
      quantity,
      unitAmount,
      taxRateBasisPoints,
    })),
    issuedOn: invoice.issuedOn,
    pricesIncludeTax: configuration.pricesIncludeTax,
    currency: configuration.currency,
  };
  if (invoice.kind === "invoice") return provider.issueInvoice(document);
  if (invoice.kind === "invoice-receipt") return provider.issueInvoiceReceipt(document);
  const sourceId = (invoice.creditedInvoiceId ?? invoice.paidInvoiceId)!;
  const source = await mustRead(database, sourceId, configuration.currency);
  if (invoice.kind === "credit-note") {
    const { reason_text } = await database
      .selectFrom("invoice_credit_note_of")
      .select("reason_text")
      .where("invoice_id", "=", invoice.id)
      .executeTakeFirstOrThrow();
    return provider.issueCreditNote({
      ...document,
      credited: source.externalId ? { kind: source.kind, externalId: source.externalId } : { number: source.number! },
      reason: reason_text,
    });
  }
  const { payment_method_identifier } = await database
    .selectFrom("invoice_receipt_of")
    .select("payment_method_identifier")
    .where("invoice_id", "=", invoice.id)
    .executeTakeFirstOrThrow();
  return provider.issueReceipt({
    invoiceId: invoice.id,
    customer,
    paid: { kind: source.kind, externalId: source.externalId! },
    amount: invoice.total,
    paidOn: invoice.issuedOn,
    method: payment_method_identifier,
  });
}

/** Stores what the provider issued: its origin row in place of the draft, and its figures. */
async function storeIssued(
  database: Kysely<InvoiceDatabase>,
  invoiceId: string,
  provider: string,
  issued: IssuedDocument,
) {
  const table = INVOICE_ISSUED_TABLES[provider as keyof typeof INVOICE_ISSUED_TABLES];
  await inTransaction(database, async (transaction) => {
    const deleted = await transaction
      .deleteFrom("invoice_draft")
      .where("invoice_id", "=", invoiceId)
      .executeTakeFirst();
    if (deleted.numDeletedRows === 0n) return;
    const row = { invoice_id: invoiceId, external_id: issued.externalId, number: issued.number, atcud: issued.atcud };
    if (table === "invoice_invoice_express")
      await transaction
        .insertInto(table)
        .values({ ...row, permalink_token: issued.permalinkToken! })
        .execute();
    else await transaction.insertInto(table).values(row).execute();
    await transaction
      .updateTable("invoice")
      .set({ total_amount: issued.total.amount, tax_amount: Math.min(issued.tax.amount, issued.total.amount) })
      .where("id", "=", invoiceId)
      .execute();
  });
}

/**
 * Issues a draft at its provider (outside any transaction, so plan it and commit first): the client read from its
 * Party, the lines as planned, the same invoice id on every attempt (providers issue it once). On success the draft
 * becomes the provider's row (number, ATCUD, id, permalink) and the totals become the provider's (the legal
 * document's); `invoice-issued` follows. A provider failure is recorded (`invoice_issue_failed`, its identifier) and
 * the draft stays for `retryDraftInvoices`; `invoice-failed` follows, and the draft is answered. A document that
 * isn't a draft is answered as it is. A provider that can't issue (`recorded`) fails each time as
 * `provider-unsupported` (recorded, `invoice-failed`), its draft kept for the document made elsewhere. A provider that
 * issues takes over a draft planned under one that couldn't (its draft then names this provider), except a receipt.
 * Refusals: `invoice-missing`, `invoice-canceled`, `provider-other` (another provider that issues was to issue it, or
 * a receipt planned under one that couldn't).
 *
 * @example
 * const invoice = await issueDraftInvoice(database, invoiceId, options);
 * if (invoice.state === "draft") showFailure(invoice.failures.at(-1));
 */
export async function issueDraftInvoice(
  database: Kysely<InvoiceDatabase>,
  invoiceId: string,
  options: InvoiceOptions,
): Promise<Invoice> {
  const { provider, configuration, onEvent } = options;
  const invoice = await mustRead(database, invoiceId, configuration.currency);
  if (invoice.state === "canceled") throw new InvoiceRefusal("invoice-canceled");
  if (invoice.origin !== "draft") return invoice;
  if (invoice.providerIdentifier !== provider.identifier) {
    if (!isAdoptable(invoice, provider)) throw new InvoiceRefusal("provider-other");
    await database
      .updateTable("invoice_draft")
      .set({ provider_identifier: provider.identifier })
      .where("invoice_id", "=", invoiceId)
      .execute();
    invoice.providerIdentifier = provider.identifier;
  }
  let issued: IssuedDocument;
  try {
    issued = await askProvider(database, invoice, options);
  } catch (error) {
    if (!isInvoicingProviderError(error)) throw error;
    await database
      .insertInto("invoice_issue_failed")
      .values({ invoice_id: invoiceId, message_identifier: error.identifier })
      .execute();
    const failed = await mustRead(database, invoiceId, configuration.currency);
    await onEvent?.({ type: "invoice-failed", invoice: failed, messageIdentifier: error.identifier });
    return failed;
  }
  await storeIssued(database, invoiceId, provider.identifier, issued);
  const done = await mustRead(database, invoiceId, configuration.currency);
  await onEvent?.({ type: "invoice-issued", invoice: done });
  return done;
}

/**
 * Plans a document and issues it at once (`planInvoice`, then `issueDraftInvoice` after the plan is stored): what the
 * API's `invoice-issue` does. A provider failure leaves the draft, answered with its failure, for the hourly retry.
 * Run it outside a transaction; inside one, plan with `planInvoice` and issue after the commit. Refused up front with
 * `provider-records-only` when the provider can't issue (`recorded`): record the document made elsewhere instead.
 *
 * @example
 * const invoice = await issueInvoice(database, { kind: "invoice-receipt", customerPartyId, lines }, options);
 */
export async function issueInvoice(
  database: Kysely<InvoiceDatabase>,
  plan: InvoicePlan,
  options: InvoiceOptions,
): Promise<Invoice> {
  if (!options.provider.capabilities.includes("issue")) throw new InvoiceRefusal("provider-records-only");
  const invoiceId = await planInvoice(database, plan, options);
  return issueDraftInvoice(database, invoiceId, options);
}
