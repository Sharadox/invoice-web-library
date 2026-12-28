import { z } from "zod";
import { cancelInvoice } from "@sharadox/invoice-web-library/invoice-cancel";
import { issueInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import { listInvoices } from "@sharadox/invoice-web-library/invoice-list";
import { readInvoicePdf } from "@sharadox/invoice-web-library/invoice-pdf-read";
import { readInvoice } from "@sharadox/invoice-web-library/invoice-read";
import { saveInvoiceDraft } from "@sharadox/invoice-web-library/invoice-draft-save";
import { recordInvoice } from "@sharadox/invoice-web-library/invoice-record";
import { InvoiceRefusal } from "@sharadox/invoice-web-library/invoice-refusal";
import { sendInvoice } from "@sharadox/invoice-web-library/invoice-send";
import { exportSaft } from "@sharadox/invoice-web-library/saft-export";
import {
  INVOICE_KINDS,
  INVOICE_ORIGINS,
  INVOICE_STATES,
  INVOICE_DESCRIPTION_MAXIMUM_LENGTH,
  INVOICE_LINE_MAXIMUM,
  INVOICE_NUMBER_MAXIMUM_LENGTH,
  INVOICE_REASON_MAXIMUM_LENGTH,
} from "@sharadox/invoice-web-library/invoice";
import type { InvoiceOperation } from "@sharadox/invoice-web-library/invoice-operation/type";
import type { InvoiceOptions } from "@sharadox/invoice-web-library/invoice-options/type";

const id = z.uuid();
const day = z.iso.date();
const money = z.object({ amount: z.number().int(), currency: z.string().length(3) });
const kind = z.enum(INVOICE_KINDS);
const state = z.enum(INVOICE_STATES);
const method = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(64);
const reason = z.string().max(INVOICE_REASON_MAXIMUM_LENGTH * 2);
const lines = z
  .array(
    z.object({
      description: z.string().max(INVOICE_DESCRIPTION_MAXIMUM_LENGTH * 2),
      quantity: z.union([z.number(), z.string().max(20)]),
      unitAmount: money,
      taxRateBasisPoints: z.number().int(),
    }),
  )
  .min(1)
  .max(INVOICE_LINE_MAXIMUM);

/** What a document made elsewhere carries, as printed, but its PDF. */
const draftFigures = {
  number: z.string().max(INVOICE_NUMBER_MAXIMUM_LENGTH * 2),
  atcud: z.string().max(INVOICE_NUMBER_MAXIMUM_LENGTH * 2),
  issuedOn: day,
  total: money,
  tax: money,
};

/** What every document made elsewhere carries, as printed. */
const figures = { ...draftFigures, fileId: id };

const summary = {
  id,
  kind,
  state,
  origin: z.enum(INVOICE_ORIGINS),
  providerIdentifier: z.string(),
  customerPartyId: id,
  total: money,
  tax: money,
  issuedOn: day,
  number: z.string().nullable(),
  atcud: z.string().nullable(),
  externalId: z.string().nullable(),
  permalinkToken: z.string().nullable(),
  fileId: id.nullable(),
  recordedDraft: z.object({ number: z.string(), atcud: z.string() }).nullable(),
  creditedInvoiceId: id.nullable(),
  paidInvoiceId: id.nullable(),
  credited: money,
  creditState: z.enum(["none", "partial", "full"]),
  canceledReason: z.string().nullable(),
  createdAt: z.date(),
};
const invoice = z.object({
  ...summary,
  lines: z.array(
    z.object({
      position: z.number().int(),
      description: z.string(),
      quantity: z.string(),
      unitAmount: money,
      taxRateBasisPoints: z.number().int(),
    }),
  ),
  failures: z.array(z.object({ messageIdentifier: z.string(), at: z.date() })),
});

/** Declares one operation, keeping its input and output types. */
const operation = <Input extends z.ZodType, Output extends z.ZodType>(declared: InvoiceOperation<Input, Output>) =>
  declared;

/**
 * The invoice operations, each declared once for an application's operation registry (its API routes, server
 * actions, OpenAPI and `llms.txt`): `invoice-list`, `invoice-read`, `invoice-issue` (an invoice, invoice-receipt or
 * receipt through the provider), `invoice-credit` (a credit note), `invoice-record` (a document made elsewhere),
 * `invoice-draft-save` (its draft, before its PDF), `invoice-cancel`, `invoice-pdf-read`, `invoice-send` and `invoice-saft-export`. Each names the way of the Action it
 * needs; the application decides which Action (`invoice`; a client reading their own: `own-work`, scoped to their
 * Party), checks it, parses the input with `input`, and answers an `InvoiceRefusal` as `{ "refused": reason }`.
 *
 * @example
 * const operations = createInvoiceOperations(options);
 * const issue = operations["invoice-issue"];
 * const invoice = await issue.run(database, issue.input.parse(body));
 */
export function createInvoiceOperations(options: InvoiceOptions) {
  const { currency } = options.configuration;
  return {
    "invoice-list": operation({
      name: "invoice-list",
      way: "read",
      description:
        "Lists invoices, invoice-receipts, receipts and credit notes, newest first, a page at a time (limit up to 100, then nextCursor): of one client, some kinds or states, dates within from–to, or a number containing search.",
      input: z.object({
        customerPartyId: id.optional(),
        kinds: z.array(kind).max(4).optional(),
        states: z.array(state).max(4).optional(),
        from: day.optional(),
        to: day.optional(),
        search: z.string().max(100).optional(),
        cursor: z.string().max(500).nullable().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      output: z.object({ items: z.array(z.object(summary)), nextCursor: z.string().nullable() }),
      run: (database, input) => listInvoices(database, input, currency),
    }),
    "invoice-read": operation({
      name: "invoice-read",
      way: "read",
      description:
        "Reads one document: its kind, state (draft, issued, sent, canceled), number and ATCUD, totals in cents, lines, what it credits or pays, how much is credited, its PDF's file and its failed attempts.",
      input: z.object({ invoiceId: id }),
      output: invoice,
      run: async (database, { invoiceId }) => {
        const found = await readInvoice(database, invoiceId, currency);
        if (!found) throw new InvoiceRefusal("invoice-missing");
        return found;
      },
    }),
    "invoice-issue": operation({
      name: "invoice-issue",
      way: "create",
      description:
        "Issues a legal document through the company's certified invoicing provider: an invoice (an amount owed) or an invoice-receipt (a payment received) to a client with its lines (unit amounts in cents, tax rates in basis points), or a receipt of a payment of an issued invoice. If the provider fails, the document stays a draft with its failure and is retried hourly. Refused with provider-records-only when the company records documents made elsewhere instead.",
      input: z.discriminatedUnion("kind", [
        z.object({
          kind: z.enum(["invoice", "invoice-receipt"]),
          customerPartyId: id,
          lines,
          issuedOn: day.optional(),
        }),
        z.object({
          kind: z.literal("receipt"),
          paidInvoiceId: id,
          amount: money,
          paymentMethod: method,
          issuedOn: day.optional(),
        }),
      ]),
      output: invoice,
      run: (database, input) => issueInvoice(database, input, options),
    }),
    "invoice-credit": operation({
      name: "invoice-credit",
      way: "create",
      description:
        "Issues a credit note against an issued invoice or invoice-receipt (a refund, a discount after the fact), with its lines and why; never more than the invoice's total in all.",
      input: z.object({ invoiceId: id, lines, reason, issuedOn: day.optional() }),
      output: invoice,
      run: (database, { invoiceId, ...input }) =>
        issueInvoice(database, { kind: "credit-note", creditedInvoiceId: invoiceId, ...input }, options),
    }),
    "invoice-record": operation({
      name: "invoice-record",
      way: "create",
      description:
        "Records a document made elsewhere (in Sage 50c, say): its kind, client (or the invoice it credits or pays), number and ATCUD as printed, date, total and tax in cents, its PDF (a file id from an upload) and optionally its lines. With draftInvoiceId instead of kind, client and lines, it is the document made for a queued draft (a payment or document still To Invoice, planned while the company makes its documents elsewhere): the draft becomes it, keeping its kind, client and lines; refused with invoice-not-draft once it is final.",
      input: z.union([
        z.object({ draftInvoiceId: id, ...figures }),
        z.object({
          kind,
          customerPartyId: id.optional(),
          creditedInvoiceId: id.optional(),
          paidInvoiceId: id.optional(),
          reason: reason.optional(),
          paymentMethod: method.optional(),
          ...figures,
          lines: lines.optional(),
        }),
      ]),
      output: invoice,
      run: (database, input) => recordInvoice(database, input, options),
    }),
    "invoice-draft-save": operation({
      name: "invoice-draft-save",
      way: "write",
      description:
        "Saves a draft of a document made elsewhere before its PDF is there: an invoice or invoice-receipt to a client with its number and ATCUD as printed, date, total and tax in cents. It stays a draft (listed To Invoice, recordedDraft holding the number and ATCUD) until invoice-record with draftInvoiceId and the PDF's fileId makes it final. With draftInvoiceId instead of kind and client, it writes new figures for a draft (one saved before, or one queued To Invoice); refused with invoice-not-draft once it is final.",
      input: z.union([
        z.object({ draftInvoiceId: id, ...draftFigures }),
        z.object({ kind: z.enum(["invoice", "invoice-receipt"]), customerPartyId: id, ...draftFigures }),
      ]),
      output: invoice,
      run: (database, input) => saveInvoiceDraft(database, input, options),
    }),
    "invoice-cancel": operation({
      name: "invoice-cancel",
      way: "write",
      description:
        "Cancels a document with why: a draft, a document made elsewhere (canceled there), or one the provider issued today (later, credit it instead). Refused while a credit note or receipt depends on it.",
      input: z.object({ invoiceId: id, reason }),
      output: invoice,
      run: (database, input) => cancelInvoice(database, input, options),
    }),
    "invoice-pdf-read": operation({
      name: "invoice-pdf-read",
      way: "read",
      description:
        "Gives the file id of a document's PDF (served at /file/<fileId>.pdf), fetching it from the provider the first time; refused with pdf-pending while the provider makes it (ask again in a few seconds).",
      input: z.object({ invoiceId: id }),
      output: z.object({ fileId: id }),
      run: (database, { invoiceId }) => readInvoicePdf(database, invoiceId, options),
    }),
    "invoice-send": operation({
      name: "invoice-send",
      way: "write",
      description: "Emails a final document to an address (the client's), with a subject and body when given.",
      input: z.object({
        invoiceId: id,
        to: z.string().max(254),
        subject: z.string().max(200).optional(),
        body: z.string().max(10000).optional(),
      }),
      output: invoice,
      run: (database, input) => sendInvoice(database, input, options),
    }),
    "invoice-saft-export": operation({
      name: "invoice-saft-export",
      way: "read",
      description:
        "Asks the provider for a month's SAF-T (PT) file for the accountant: pending (ask again shortly), ready with its address, or empty.",
      input: z.object({ year: z.number().int(), month: z.number().int() }),
      output: z.discriminatedUnion("status", [
        z.object({ status: z.literal("pending") }),
        z.object({ status: z.literal("ready"), url: z.string() }),
        z.object({ status: z.literal("empty") }),
      ]),
      run: (_database, period) => exportSaft(period, options),
    }),
  };
}
