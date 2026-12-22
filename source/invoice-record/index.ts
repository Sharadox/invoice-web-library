import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { readFiles } from "@sharadox/file-web-library/file-record";
import { INVOICE_NUMBER_MAXIMUM_LENGTH, INVOICE_REASON_MAXIMUM_LENGTH } from "@sharadox/invoice-web-library/invoice";
import { refuseConflict } from "@sharadox/invoice-web-library/conflict-refuse";
import { checkInvoiceLines } from "@sharadox/invoice-web-library/invoice-line-check";
import { readInvoice } from "@sharadox/invoice-web-library/invoice-read";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";
import type { InvoiceDraftRecording, InvoiceRecording } from "@sharadox/invoice-web-library/invoice-record/type";
import type { Invoice } from "@sharadox/invoice-web-library/invoice/type";
import type { InvoiceFileDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

/** Each kind's type table. */
const TYPE_TABLES = {
  invoice: "invoice_invoice",
  "invoice-receipt": "invoice_invoice_receipt",
  receipt: "invoice_receipt",
  "credit-note": "invoice_credit_note",
} as const;

/** A typed-in identifier (number, ATCUD) trimmed, or undefined when it isn't one. */
const identifier = (text: string) => {
  const trimmed = text.trim().replace(/\s+/g, " ");
  return trimmed.length > 0 && trimmed.length <= INVOICE_NUMBER_MAXIMUM_LENGTH ? trimmed : undefined;
};

/** The document made elsewhere for a queued draft: its origin becomes `invoice_recorded`, its figures the printed ones. */
async function recordDraft(
  database: Kysely<InvoiceFileDatabase>,
  recording: InvoiceDraftRecording,
  recorded: { number: string; atcud: string; fileId: string },
  currency: string,
) {
  const invoiceId = recording.draftInvoiceId;
  await inTransaction(database, async (transaction) => {
    await transaction.selectFrom("invoice").select("id").where("id", "=", invoiceId).forUpdate().execute();
    const draft = await readInvoice(transaction, invoiceId, currency);
    if (!draft) throw new InvoiceRefusal("invoice-missing");
    if (draft.state === "canceled") throw new InvoiceRefusal("invoice-canceled");
    if (draft.state !== "draft") throw new InvoiceRefusal("invoice-not-draft");
    await transaction.deleteFrom("invoice_draft").where("invoice_id", "=", invoiceId).execute();
    await refuseConflict(
      () =>
        transaction
          .insertInto("invoice_recorded")
          .values({ invoice_id: invoiceId, number: recorded.number, atcud: recorded.atcud })
          .execute(),
      "number-taken",
    );
    await refuseConflict(
      () =>
        transaction.insertInto("invoice_file").values({ invoice_id: invoiceId, file_id: recorded.fileId }).execute(),
      "file-in-use",
    );
    await transaction
      .updateTable("invoice")
      .set({ total_amount: recording.total.amount, tax_amount: recording.tax.amount, issued_on: recording.issuedOn })
      .where("id", "=", invoiceId)
      .execute();
  });
  return invoiceId;
}

/**
 * Records a document made elsewhere (the `recorded` provider's way, and any company's documents made before): its
 * row, type, number and ATCUD (`invoice_recorded`), its PDF (a file of file-web-library's that is a PDF), its lines
 * when given, and what it credits or pays, in one transaction. It is final at once (no draft) and is never sent to a
 * provider. With `draftInvoiceId` it is the document made for a queued draft (one planned with a provider that can't
 * issue, listed To Invoice): the draft becomes it, keeping its id, kind, client, lines and what it credits or pays,
 * with the printed figures (number, ATCUD, date, total, tax, PDF); its failed attempts stay as its history.
 * `invoice-recorded` follows. Refusals: `invoice-missing`, `invoice-not-draft`, `invoice-draft`, `invoice-canceled`,
 * `invoice-not-creditable`, `invoice-not-payable`, `number-invalid`, `atcud-invalid`, `date-invalid`,
 * `amount-invalid`, `reason-invalid`, `payment-method-invalid`, `lines-invalid`, `file-missing`, `file-not-pdf`,
 * `files-missing`, `number-taken`, `file-in-use`.
 *
 * @example
 * await recordInvoice(database, { kind: "invoice-receipt", customerPartyId, number: "FR 2027/14", atcud: "JJ37GTBF-14",
 *   issuedOn: "2027-03-29", total, tax, fileId }, options);
 * await recordInvoice(database, { draftInvoiceId, number: "FR 2027/15", atcud: "JJ37GTBF-15", issuedOn: "2027-03-30",
 *   total, tax, fileId }, options);
 */
export async function recordInvoice(
  database: Kysely<InvoiceFileDatabase>,
  recording: InvoiceRecording,
  options: Pick<InvoiceOptions, "configuration" | "files" | "onEvent">,
): Promise<Invoice> {
  const { configuration, files, onEvent } = options;
  const { currency } = configuration;
  const number = identifier(recording.number);
  if (!number) throw new InvoiceRefusal("number-invalid");
  const atcud = identifier(recording.atcud);
  if (!atcud) throw new InvoiceRefusal("atcud-invalid");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(recording.issuedOn) || Number.isNaN(Date.parse(recording.issuedOn)))
    throw new InvoiceRefusal("date-invalid");
  const { total, tax } = recording;
  if (
    total.currency !== currency ||
    tax.currency !== currency ||
    !Number.isSafeInteger(total.amount) ||
    !Number.isSafeInteger(tax.amount) ||
    total.amount <= 0 ||
    tax.amount < 0 ||
    tax.amount > total.amount
  )
    throw new InvoiceRefusal("amount-invalid");
  const fresh = recording.draftInvoiceId === undefined ? recording : undefined;
  const lines = fresh?.lines?.length ? checkInvoiceLines(fresh.lines, currency) : [];
  const reason = fresh?.reason?.trim() ?? "";
  if (fresh?.kind === "credit-note" && (reason.length === 0 || reason.length > INVOICE_REASON_MAXIMUM_LENGTH))
    throw new InvoiceRefusal("reason-invalid");
  const paymentMethod = fresh?.paymentMethod ?? "";
  if (fresh?.kind === "receipt" && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(paymentMethod))
    throw new InvoiceRefusal("payment-method-invalid");
  if (!files) throw new InvoiceRefusal("files-missing");
  const [file] = await readFiles({ ...files, database }, { fileIds: [recording.fileId] });
  if (!file) throw new InvoiceRefusal("file-missing");
  if (file.contentType !== "application/pdf") throw new InvoiceRefusal("file-not-pdf");
  const id =
    recording.draftInvoiceId !== undefined
      ? await recordDraft(database, recording, { number, atcud, fileId: file.fileId }, currency)
      : await inTransaction(database, async (transaction) => {
          let customerPartyId = recording.customerPartyId;
          const sourceId = recording.kind === "credit-note" ? recording.creditedInvoiceId : recording.paidInvoiceId;
          if (recording.kind === "credit-note" || recording.kind === "receipt") {
            const source = await readInvoice(transaction, sourceId ?? "", currency);
            if (!source) throw new InvoiceRefusal("invoice-missing");
            if (source.state === "draft") throw new InvoiceRefusal("invoice-draft");
            if (source.state === "canceled") throw new InvoiceRefusal("invoice-canceled");
            if (
              recording.kind === "receipt"
                ? source.kind !== "invoice"
                : !["invoice", "invoice-receipt"].includes(source.kind)
            )
              throw new InvoiceRefusal(recording.kind === "receipt" ? "invoice-not-payable" : "invoice-not-creditable");
            customerPartyId = source.customerPartyId;
          }
          if (!customerPartyId) throw new InvoiceRefusal("invoice-missing");
          const { id: invoiceId } = await transaction
            .insertInto("invoice")
            .values({
              customer_party_id: customerPartyId,
              total_amount: total.amount,
              tax_amount: tax.amount,
              issued_on: recording.issuedOn,
            })
            .returning("id")
            .executeTakeFirstOrThrow();
          await transaction.insertInto(TYPE_TABLES[recording.kind]).values({ invoice_id: invoiceId }).execute();
          await refuseConflict(
            () => transaction.insertInto("invoice_recorded").values({ invoice_id: invoiceId, number, atcud }).execute(),
            "number-taken",
          );
          await refuseConflict(
            () =>
              transaction.insertInto("invoice_file").values({ invoice_id: invoiceId, file_id: file.fileId }).execute(),
            "file-in-use",
          );
          if (lines.length)
            await transaction
              .insertInto("invoice_line")
              .values(
                lines.map((line, index) => ({
                  invoice_id: invoiceId,
                  position: index + 1,
                  description: line.description,
                  quantity: line.quantity,
                  unit_amount: line.unitAmount.amount,
                  tax_rate_basis_points: line.taxRateBasisPoints,
                })),
              )
              .execute();
          if (recording.kind === "credit-note")
            await transaction
              .insertInto("invoice_credit_note_of")
              .values({ invoice_id: invoiceId, credited_invoice_id: sourceId!, reason_text: reason })
              .execute();
          if (recording.kind === "receipt")
            await transaction
              .insertInto("invoice_receipt_of")
              .values({ invoice_id: invoiceId, paid_invoice_id: sourceId!, payment_method_identifier: paymentMethod })
              .execute();
          return invoiceId;
        });
  const recorded = (await readInvoice(database, id, currency))!;
  await onEvent?.({ type: "invoice-recorded", invoice: recorded });
  return recorded;
}
