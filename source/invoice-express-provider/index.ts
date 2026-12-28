import { InvoicingProviderError } from "@sharadox/invoice-web-library/invoicing-provider-error";
import { countryName, readProviderAmount, writeProviderAmount } from "@sharadox/invoice-web-library/provider-amount";
import type { InvoiceCustomer, InvoiceKind } from "@sharadox/invoice-web-library/invoice/type";
import type { InvoiceExpressOptions } from "@sharadox/invoice-web-library/invoice-express-provider/type";
import type {
  InvoicingProvider,
  IssuedDocument,
  ProviderDocument,
  ProviderReference,
  SaftExport,
} from "@sharadox/invoice-web-library/invoicing-provider/type";

/** InvoiceXpress's API v3 address. */
export const INVOICE_EXPRESS_ADDRESS = "https://api-v3.app.invoicexpress.com";

/**
 * Payment methods as SAF-T payment mechanisms (`CC` card, `MB` Multibanco, `TB` transfer, `NU` cash, `OU` other): MB
 * WAY and credit on a referrer's account are `OU` until the accountant says otherwise.
 */
export const INVOICE_EXPRESS_PAYMENT_MECHANISMS: Readonly<Record<string, string>> = {
  card: "CC",
  "mb-way": "OU",
  multibanco: "MB",
  "bank-transfer": "TB",
  cash: "NU",
  credit: "OU",
};

/** Each kind's path segment, the wrapper key of its bodies and answers, and its AT document code. */
const KINDS: Record<InvoiceKind, { path: string; wrapper: string; code: string }> = {
  invoice: { path: "invoices", wrapper: "invoice", code: "FT" },
  "invoice-receipt": { path: "invoice_receipts", wrapper: "invoice_receipt", code: "FR" },
  receipt: { path: "receipts", wrapper: "receipt", code: "RG" },
  "credit-note": { path: "credit_notes", wrapper: "credit_note", code: "NC" },
};

/** An InvoiceXpress document as its answers give it (create, change-state, read and partial payments). */
interface Answered {
  id: number;
  status: string;
  sequence_number: string;
  atcud?: string;
  token?: string | null;
  permalink?: string;
  total?: number;
  taxes?: number;
  summary?: { total: number; taxes: number };
}

/** An answer's status and body. */
interface Answer {
  status: number;
  body: Record<string, unknown>;
}

/** `2027-03-29` as InvoiceXpress's partial payments take dates, `29/03/2027`. */
const dayMonthYear = (date: string) => date.split("-").reverse().join("/");

/** A failing answer as the error it means. */
function failure({ status, body }: Answer): InvoicingProviderError {
  const errors = Array.isArray(body.errors) ? (body.errors as { error: string }[]).map(({ error }) => error) : [];
  const details = errors.length ? errors : typeof body.message === "string" ? [body.message] : [];
  if (status === 401) return new InvoicingProviderError("provider-authentication", details);
  if (status === 404) return new InvoicingProviderError("provider-missing", details);
  if (status === 409) return new InvoicingProviderError("provider-conflict", details);
  if (status >= 500) return new InvoicingProviderError("provider-unavailable", details);
  return new InvoicingProviderError("provider-refused", details);
}

/**
 * The InvoiceXpress provider (API v3, a certified Portuguese invoicing service): every document is created as a draft
 * with the library's invoice id as `proprietary_uid` (a repeat returns the same document, so a retry never issues
 * twice), then finalized with `change-state`; receipts are partial payments of an invoice (with the id as
 * `Idempotency-Key`); PDFs, emails, cancellations and the monthly SAF-T export are the API's own. Prices are sent as
 * typed (`prices_include_tax` when they include tax), and the totals kept are the ones InvoiceXpress computed.
 *
 * @example
 * const provider = createInvoiceExpressProvider({ apiKey: process.env.INVOICE_EXPRESS_API_KEY! });
 */
export function createInvoiceExpressProvider({
  apiKey,
  baseUrl = INVOICE_EXPRESS_ADDRESS,
  fetch: send = fetch,
  sequenceId,
  itemName = "Service",
  unit = "service",
  taxName = (basisPoints) => `IVA${basisPoints / 100}`,
  taxExemptionCode,
  paymentMechanisms = INVOICE_EXPRESS_PAYMENT_MECHANISMS,
}: InvoiceExpressOptions): InvoicingProvider {
  /** One request; failures (and a network that fails) become `InvoicingProviderError`s. */
  async function call(
    method: string,
    path: string,
    {
      body,
      query = {},
      headers = {},
    }: { body?: unknown; query?: Record<string, string>; headers?: Record<string, string> } = {},
  ): Promise<Answer> {
    const address = new URL(path, baseUrl);
    address.searchParams.set("api_key", apiKey);
    for (const [name, value] of Object.entries(query)) address.searchParams.set(name, value);
    let response: Response;
    try {
      response = await send(address, {
        method,
        headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...headers },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new InvoicingProviderError("provider-unavailable");
    }
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }
    const answer = { status: response.status, body: parsed };
    if (response.status >= 300) throw failure(answer);
    return answer;
  }

  /** A document's own figures and names, from any of its answers. */
  function read(kind: InvoiceKind, document: Answered, currency: string): IssuedDocument {
    return {
      externalId: String(document.id),
      number: `${KINDS[kind].code} ${document.sequence_number}`,
      atcud: document.atcud || "N/D",
      permalinkToken: document.token ?? document.permalink!.split("/").at(-1)!,
      total: readProviderAmount((document.summary ?? document).total!, currency),
      tax: readProviderAmount((document.summary ?? document).taxes!, currency),
    };
  }

  /** The client of a document. */
  const client = ({ name, email, taxNumber, address }: InvoiceCustomer) => ({
    name,
    ...(email ? { email } : {}),
    ...(taxNumber ? { fiscal_id: taxNumber.value, country: countryName(taxNumber.countryCode) } : {}),
    ...(address
      ? {
          address: [address.line1, address.line2].filter(Boolean).join(", "),
          postal_code: address.postalCode,
          city: address.locality,
          address_country: countryName(address.countryCode),
        }
      : {}),
  });

  /** A document's body: its date, client, lines and series. */
  const body = (document: ProviderDocument) => ({
    date: document.issuedOn,
    due_date: document.issuedOn,
    client: client(document.customer),
    items: document.lines.map((line) => ({
      name: itemName,
      description: line.description,
      unit_price: writeProviderAmount(line.unitAmount),
      quantity: line.quantity,
      unit,
      tax: { name: taxName(line.taxRateBasisPoints) },
    })),
    ...(document.pricesIncludeTax ? { prices_include_tax: true } : {}),
    ...(sequenceId === undefined ? {} : { sequence_id: sequenceId }),
    ...(taxExemptionCode && document.lines.some(({ taxRateBasisPoints }) => taxRateBasisPoints === 0)
      ? { tax_exemption: taxExemptionCode }
      : {}),
  });

  /** Creates a document (or finds the one made before with this id) and finalizes it unless it already is. */
  async function issue(kind: InvoiceKind, document: ProviderDocument, fields: Record<string, unknown>) {
    const { path, wrapper } = KINDS[kind];
    const created = await call("POST", `/api/v3/${path}`, {
      body: { [wrapper]: { ...body(document), ...fields }, proprietary_uid: document.invoiceId },
    });
    let answered = created.body[wrapper] as Answered;
    if (answered.status === "draft") {
      const finalized = await call("PUT", `/api/v3/${path}/${answered.id}/change-state.json`, {
        body: { [wrapper]: { state: "finalized" } },
      });
      answered = { ...answered, ...(finalized.body[wrapper] as Answered) };
    }
    return read(kind, answered, document.currency);
  }

  /** A document's path. */
  const at = ({ kind, externalId }: ProviderReference) => `/api/v3/${KINDS[kind].path}/${externalId}`;

  return {
    identifier: "invoice-express",
    capabilities: ["issue", "pdf", "email", "cancel", "saft"],
    issueInvoice: (document) => issue("invoice", document, {}),
    issueInvoiceReceipt: (document) => issue("invoice-receipt", document, {}),
    issueCreditNote: ({ credited, reason, ...document }) =>
      issue(
        "credit-note",
        document,
        "externalId" in credited
          ? { owner_invoice_id: Number(credited.externalId), observations: reason }
          : { raw_owner_invoice: credited.number, observations: reason },
      ),
    async issueReceipt({ invoiceId, paid, amount, paidOn, method }) {
      const answer = await call("POST", `/api/v3/documents/${paid.externalId}/partial_payments.json`, {
        headers: { "idempotency-key": invoiceId },
        body: {
          partial_payment: {
            amount: writeProviderAmount(amount),
            payment_date: dayMonthYear(paidOn),
            payment_mechanism: paymentMechanisms[method] ?? "OU",
          },
        },
      });
      const issued = read("receipt", answer.body.receipt as Answered, amount.currency);
      return { ...issued, total: amount, tax: { amount: 0, currency: amount.currency } };
    },
    async readPdf(reference) {
      const answer = await call("GET", `${at(reference)}/pdf`);
      if (answer.status === 202) return null;
      let response: Response;
      try {
        response = await send((answer.body.pdf as { url: string }).url);
      } catch {
        throw new InvoicingProviderError("provider-unavailable");
      }
      if (!response.ok) throw new InvoicingProviderError("provider-unavailable");
      return new Uint8Array(await response.arrayBuffer());
    },
    async cancel(reference, reason) {
      await call("PUT", `${at(reference)}/change-state.json`, {
        body: { [KINDS[reference.kind].wrapper]: { state: "canceled", message: reason } },
      });
    },
    async send(reference, { to, subject, body: text }) {
      await call("POST", `${at(reference)}/send`, {
        body: {
          send: { to, ...(subject === undefined ? {} : { subject }), ...(text === undefined ? {} : { body: text }) },
        },
      });
    },
    async exportSaft({ year, month }): Promise<SaftExport> {
      const answer = await call("GET", "/api/v3/saft/export.json", {
        query: { type: "all", period: "month", year: String(year), month: String(month) },
      });
      if (answer.status === 202) return { status: "pending" };
      return typeof answer.body.url === "string" ? { status: "ready", url: answer.body.url } : { status: "empty" };
    },
  };
}
