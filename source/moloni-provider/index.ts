import { InvoicingProviderError } from "@sharadox/invoice-web-library/invoicing-provider-error";
import { MOLONI_ADDRESS, requestMoloniTokens } from "@sharadox/invoice-web-library/moloni-grant";
import { readProviderAmount, writeProviderAmount } from "@sharadox/invoice-web-library/provider-amount";
import type { InvoiceCustomer, InvoiceKind } from "@sharadox/invoice-web-library/invoice/type";
import type {
  InvoicingProvider,
  IssuedDocument,
  ProviderDocument,
  ProviderLine,
} from "@sharadox/invoice-web-library/invoicing-provider/type";
import type { MoloniOptions } from "@sharadox/invoice-web-library/moloni-provider/type";

/** Each kind's Moloni class. */
const CLASSES: Record<InvoiceKind, string> = {
  invoice: "invoices",
  "invoice-receipt": "invoiceReceipts",
  receipt: "receipts",
  "credit-note": "creditNotes",
};

/** Portugal's final consumer, the tax number of a client who gave none. */
const FINAL_CONSUMER = "999999990";

/** A document as Moloni's `getOne` answers it (the fields this provider reads). */
interface MoloniDocument {
  document_id: number;
  number: number;
  status: number;
  net_value: number;
  taxes_value: number;
  atcud?: string;
  document_type: { saft_code: string };
  document_set: { name: string };
  products: { document_product_id?: number }[];
}

/** A unit price without tax, as Moloni's `price` takes it (5 decimals), from a price that includes it or not. */
function netPrice({ unitAmount, taxRateBasisPoints }: ProviderLine, pricesIncludeTax: boolean): number {
  const major = writeProviderAmount(unitAmount);
  if (!pricesIncludeTax) return major;
  return Math.round((major * 10000 * 100000) / (10000 + taxRateBasisPoints)) / 100000;
}

/**
 * The Moloni provider (API v1, a certified Portuguese invoicing service, OAuth 2.0): invoices, invoice-receipts and
 * credit notes are inserted closed (`status: 1`) with the library's invoice id as `our_reference`, looked for first so
 * a retry never issues twice; receipts settle an invoice; PDFs come from `documents/getPDFLink`, cancellations from
 * `documents/documentCancel`. Clients are found by tax number and the Party's code, else made. The access token is
 * refreshed through the token store before it expires.
 *
 * What Moloni's API doesn't do, so `capabilities` leaves out: sending a document by email (the application sends the
 * PDF itself) and the SAF-T export (made in Moloni). Its documented answers name no ATCUD (`N/D` unless one comes) and
 * no line ids for credit notes (`document_product_id`, read when present; without it a credit note is
 * `provider-unsupported`), and receipts carry no reference to find them again after a lost answer.
 *
 * @example
 * const provider = createMoloniProvider({ clientId, clientSecret, companyId: 5, tokens, documentSetId: 1, productId: 1,
 *   taxIds: { 2300: 1 }, paymentMethodIds: { card: 1 }, customer: { languageId: 1, maturityDateId: 1, paymentMethodId: 1 } });
 */
export function createMoloniProvider(options: MoloniOptions): InvoicingProvider {
  const {
    companyId,
    tokens,
    baseUrl = MOLONI_ADDRESS,
    fetch: send = fetch,
    now = Date.now,
    documentSetId,
    productId,
    taxIds,
    exemptionReason,
    paymentMethodIds,
    customer: defaults,
  } = options;

  /** The access token, refreshed (and stored) when it has less than a minute left. */
  async function accessToken(): Promise<string> {
    const current = await tokens.read();
    if (current.expiresAt - 60_000 > now()) return current.accessToken;
    const renewed = await requestMoloniTokens(options, { refreshToken: current.refreshToken });
    await tokens.write(renewed);
    return renewed.accessToken;
  }

  /** One request to `<class>/<method>`, with the company; data errors and refusals become `InvoicingProviderError`s. */
  async function call<Answer>(method: string, body: Record<string, unknown>): Promise<Answer> {
    const address = new URL(`${baseUrl}/${method}/`);
    address.searchParams.set("access_token", await accessToken());
    address.searchParams.set("json", "true");
    address.searchParams.set("human_errors", "true");
    let response: Response;
    try {
      response = await send(address, {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body: JSON.stringify({ company_id: companyId, ...body }),
      });
    } catch {
      throw new InvoicingProviderError("provider-unavailable");
    }
    const answer = (await response.json().catch(() => null)) as unknown;
    if (response.status >= 500) throw new InvoicingProviderError("provider-unavailable");
    if (response.status === 400 || response.status === 401)
      throw new InvoicingProviderError("provider-authentication", [
        String((answer as { error_description?: string } | null)?.error_description ?? ""),
      ]);
    if (!response.ok || answer === null) throw new InvoicingProviderError("provider-refused");
    if (Array.isArray(answer) && answer.some((item) => typeof item === "string" || "code" in (item as object)))
      throw new InvoicingProviderError(
        "provider-refused",
        answer.map((error) =>
          typeof error === "string" ? error : String((error as { description?: string }).description),
        ),
      );
    if ((answer as { valid?: number }).valid === 0)
      throw new InvoicingProviderError("provider-refused", [String((answer as { message?: string }).message ?? "")]);
    return answer as Answer;
  }

  /** The Moloni client of a Party: found by tax number and code, else made. */
  async function customerId({ code, name, taxNumber, email, address }: InvoiceCustomer): Promise<number> {
    const vat = taxNumber?.value ?? FINAL_CONSUMER;
    const number = code.replaceAll("-", "").slice(-20);
    const found = await call<{ customer_id: number; number: string }[]>("customers/getByVat", { vat });
    const match = found.find((candidate) => candidate.number === number);
    if (match) return match.customer_id;
    const countryIds = defaults.countryIds ?? { PT: 1 };
    const made = await call<{ customer_id: number }>("customers/insert", {
      vat,
      number,
      name,
      language_id: defaults.languageId,
      address: address ? [address.line1, address.line2].filter(Boolean).join(", ") : "Desconhecido",
      zip_code: address?.postalCode ?? "",
      city: address?.locality ?? "Desconhecido",
      country_id:
        countryIds[(address?.countryCode ?? taxNumber?.countryCode ?? "PT").toUpperCase()] ?? countryIds.PT ?? 1,
      email: email ?? "",
      maturity_date_id: defaults.maturityDateId,
      payment_method_id: defaults.paymentMethodId,
      copies: [],
    });
    return made.customer_id;
  }

  /** One product line of a document. */
  const product = (line: ProviderLine, pricesIncludeTax: boolean, extra: Record<string, unknown> = {}) => ({
    product_id: productId,
    name: line.description,
    qty: Number(line.quantity),
    price: netPrice(line, pricesIncludeTax),
    ...extra,
    ...(line.taxRateBasisPoints === 0
      ? { taxes: [], exemption_reason: exemptionReason ?? "" }
      : { taxes: [{ tax_id: taxIds[line.taxRateBasisPoints] }] }),
  });

  /** A document of a class, read back. */
  async function readDocument(kind: InvoiceKind, documentId: number | string, currency: string) {
    const document = await call<MoloniDocument>(`${CLASSES[kind]}/getOne`, { document_id: Number(documentId) });
    return { document, issued: toIssued(document, currency) };
  }

  /** A closed document's legal figures. */
  const toIssued = (document: MoloniDocument, currency: string): IssuedDocument => ({
    externalId: String(document.document_id),
    number: `${document.document_type.saft_code} ${document.document_set.name}/${document.number}`,
    atcud: document.atcud || "N/D",
    total: readProviderAmount(document.net_value, currency),
    tax: readProviderAmount(document.taxes_value, currency),
  });

  /** Issues a document of a class once: the one with this `our_reference`, or a new one inserted closed. */
  async function issue(kind: InvoiceKind, document: ProviderDocument, fields: (customer: number) => Promise<object>) {
    const existing = await call<Partial<MoloniDocument>>(`${CLASSES[kind]}/getOne`, {
      our_reference: document.invoiceId,
    });
    if (existing.document_id) return toIssued(existing as MoloniDocument, document.currency);
    const customer = await customerId(document.customer);
    const inserted = await call<{ document_id: number }>(`${CLASSES[kind]}/insert`, {
      date: document.issuedOn,
      expiration_date: document.issuedOn,
      document_set_id: documentSetId,
      customer_id: customer,
      our_reference: document.invoiceId,
      status: 1,
      ...(await fields(customer)),
    });
    return (await readDocument(kind, inserted.document_id, document.currency)).issued;
  }

  /** What Moloni can't do. */
  const unsupported = async (): Promise<never> => {
    throw new InvoicingProviderError("provider-unsupported");
  };

  return {
    identifier: "moloni",
    capabilities: ["issue", "pdf", "cancel"],
    issueInvoice: (document) =>
      issue("invoice", document, async () => ({
        products: document.lines.map((line) => product(line, document.pricesIncludeTax)),
      })),
    issueInvoiceReceipt: (document) =>
      issue("invoice-receipt", document, async () => ({
        products: document.lines.map((line) => product(line, document.pricesIncludeTax)),
      })),
    issueCreditNote: ({ credited, reason, ...document }) => {
      if (!("externalId" in credited)) return unsupported();
      return issue("credit-note", document, async () => {
        const { document: original } = await readDocument(credited.kind, credited.externalId, document.currency);
        const related = document.lines.map((_line, index) => original.products[index]?.document_product_id);
        if (related.some((id) => id === undefined))
          throw new InvoicingProviderError("provider-unsupported", ["Moloni gave no document_product_id"]);
        const gross = document.lines.reduce(
          (sum, line) =>
            sum +
            writeProviderAmount(line.unitAmount) *
              Number(line.quantity) *
              (document.pricesIncludeTax ? 1 : 1 + line.taxRateBasisPoints / 10000),
          0,
        );
        return {
          associated_documents: [
            {
              associated_id: Number(credited.externalId),
              value: Math.round(gross * 100) / 100,
            },
          ],
          notes: reason,
          products: document.lines.map((line, index) =>
            product(line, document.pricesIncludeTax, { related_id: related[index] }),
          ),
        };
      });
    },
    async issueReceipt({ customer, paid, amount, paidOn, method }) {
      const value = writeProviderAmount(amount);
      const inserted = await call<{ document_id: number }>("receipts/insert", {
        date: paidOn,
        document_set_id: documentSetId,
        customer_id: await customerId(customer),
        net_value: value,
        associated_documents: [{ associated_id: Number(paid.externalId), value }],
        payments: [{ payment_method_id: paymentMethodIds[method], date: paidOn, value }],
        status: 1,
      });
      const { issued } = await readDocument("receipt", inserted.document_id, amount.currency);
      return { ...issued, total: amount, tax: { amount: 0, currency: amount.currency } };
    },
    async readPdf({ externalId }) {
      const { url } = await call<{ url?: string }>("documents/getPDFLink", { document_id: Number(externalId) });
      if (!url) return null;
      let response: Response;
      try {
        response = await send(url);
      } catch {
        throw new InvoicingProviderError("provider-unavailable");
      }
      if (!response.ok) throw new InvoicingProviderError("provider-unavailable");
      return new Uint8Array(await response.arrayBuffer());
    },
    async cancel({ externalId }, reason) {
      await call("documents/documentCancel", { document_id: Number(externalId), observation: reason });
    },
    send: unsupported,
    exportSaft: unsupported,
  };
}
