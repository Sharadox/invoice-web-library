import { createTestPdf } from "@sharadox/file-web-library/test-pdf";
import { createMoney } from "@sharadox/money-web-library/money";
import { calculateTotals } from "@sharadox/money-web-library/total-calculate";
import { InvoicingProviderError } from "@sharadox/invoice-web-library/invoicing-provider-error";
import type { InvoiceKind } from "@sharadox/invoice-web-library/invoice/type";
import type { InvoicingProviderErrorIdentifier } from "@sharadox/invoice-web-library/invoicing-provider-error/type";
import type {
  InvoicingCapability,
  InvoicingProvider,
  IssuedDocument,
  ProviderDocument,
} from "@sharadox/invoice-web-library/invoicing-provider/type";
import type {
  MemoryDocument,
  MemoryInvoicingOptions,
  MemoryInvoicingProvider,
} from "@sharadox/invoice-web-library/memory-provider/type";

/** Each kind's document code. */
const CODES: Record<InvoiceKind, string> = {
  invoice: "FT",
  "invoice-receipt": "FR",
  receipt: "RG",
  "credit-note": "NC",
};

/** Everything a provider can do. */
const EVERYTHING: readonly InvoicingCapability[] = ["issue", "pdf", "email", "cancel", "saft"];

/**
 * An invoicing provider in memory, for tests and previews without a provider's account: it issues every document at
 * once (once per invoice id, as the real ones, which is also its id there), numbers them `FT M/1`, `FR M/2`… with an ATCUD `MEMORY-<n>`, computes
 * totals with money-web-library, makes real one-page PDFs, and keeps everything in `documents`. Nothing it issues is a
 * legal document.
 *
 * @example
 * const provider = createMemoryInvoicingProvider();
 * provider.failNext("provider-unavailable");
 */
export function createMemoryInvoicingProvider({
  capabilities = EVERYTHING,
  pdfPending = 0,
}: MemoryInvoicingOptions = {}): InvoicingProvider & MemoryInvoicingProvider {
  const documents = new Map<string, MemoryDocument>();
  const failures: InvoicingProviderErrorIdentifier[] = [];
  const pdfCalls = new Map<string, number>();
  let sequence = 0;

  /** Throws the next failure, or `provider-unsupported` for what it was told it can't do. */
  function check(capability: InvoicingCapability) {
    const failure = failures.shift();
    if (failure) throw new InvoicingProviderError(failure);
    if (!capabilities.includes(capability)) throw new InvoicingProviderError("provider-unsupported");
  }

  /** The document of an external id, or a `provider-missing` error. */
  function find(externalId: string): MemoryDocument {
    const document = [...documents.values()].find((candidate) => candidate.externalId === externalId);
    if (!document) throw new InvoicingProviderError("provider-missing");
    return document;
  }

  /** Issues once per invoice id. */
  function issue(kind: InvoiceKind, invoiceId: string, figures: () => Pick<IssuedDocument, "total" | "tax">) {
    check("issue");
    const existing = documents.get(invoiceId);
    if (existing) return existing;
    sequence += 1;
    const document: MemoryDocument = {
      kind,
      invoiceId,
      externalId: invoiceId,
      number: `${CODES[kind]} M/${sequence}`,
      atcud: `MEMORY-${sequence}`,
      ...figures(),
      canceledReason: null,
      sent: [],
    };
    documents.set(invoiceId, document);
    return document;
  }

  /** A document's totals as money-web-library computes them. */
  const totals =
    ({ lines, currency, pricesIncludeTax }: ProviderDocument) =>
    () => {
      const { gross, tax } = calculateTotals({
        currency,
        pricesIncludeTax,
        lines: lines.map(({ quantity, unitAmount, taxRateBasisPoints }) => ({
          quantity,
          unitAmount,
          taxBasisPoints: taxRateBasisPoints,
        })),
      });
      return { total: gross, tax };
    };

  /** What a caller sees of a document: an issued document, without the memory's own fields. */
  const issued = ({ externalId, number, atcud, total, tax }: MemoryDocument): IssuedDocument => ({
    externalId,
    number,
    atcud,
    total,
    tax,
  });

  return {
    identifier: "memory",
    capabilities,
    documents,
    failNext: (identifier) => {
      failures.push(identifier);
    },
    issueInvoice: async (document) => issued(issue("invoice", document.invoiceId, totals(document))),
    issueInvoiceReceipt: async (document) => issued(issue("invoice-receipt", document.invoiceId, totals(document))),
    issueCreditNote: async (note) => {
      if ("externalId" in note.credited && !documents.has(note.invoiceId)) find(note.credited.externalId);
      return issued(issue("credit-note", note.invoiceId, totals(note)));
    },
    issueReceipt: async ({ invoiceId, paid, amount }) => {
      if (!documents.has(invoiceId)) find(paid.externalId);
      return issued(issue("receipt", invoiceId, () => ({ total: amount, tax: createMoney(0, amount.currency) })));
    },
    readPdf: async ({ externalId }) => {
      check("pdf");
      find(externalId);
      const calls = (pdfCalls.get(externalId) ?? 0) + 1;
      pdfCalls.set(externalId, calls);
      return calls <= pdfPending ? null : createTestPdf();
    },
    cancel: async ({ externalId }, reason) => {
      check("cancel");
      const document = find(externalId);
      if (document.canceledReason !== null) throw new InvoicingProviderError("provider-conflict");
      document.canceledReason = reason;
    },
    send: async ({ externalId }, { to }) => {
      check("email");
      find(externalId).sent.push(to);
    },
    exportSaft: async ({ year, month }) => {
      check("saft");
      return { status: "ready", url: `https://memory.invalid/saft/${year}-${month}.xml` };
    },
  };
}
