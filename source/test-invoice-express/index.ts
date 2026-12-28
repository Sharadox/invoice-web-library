import { createTestPdf } from "@sharadox/file-web-library/test-pdf";
import type {
  TestInvoiceExpress,
  TestInvoiceExpressDocument,
  TestInvoiceExpressOptions,
} from "@sharadox/invoice-web-library/test-invoice-express/type";

/** The singular wrapper key of each path segment. */
const WRAPPERS: Record<string, string> = {
  invoices: "invoice",
  invoice_receipts: "invoice_receipt",
  credit_notes: "credit_note",
  receipts: "receipt",
};

/** InvoiceXpress's `type` of each path segment. */
const TYPES: Record<string, string> = {
  invoices: "Invoice",
  invoice_receipts: "InvoiceReceipt",
  credit_notes: "CreditNote",
  receipts: "Receipt",
};

/** A JSON answer. */
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** InvoiceXpress's documented error body. */
const errors = (status: number, ...messages: string[]) =>
  answer(status, { errors: messages.map((error) => ({ error })) });

/** A number rounded to the cent, as InvoiceXpress's answers give amounts. */
const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * A stand-in for InvoiceXpress's API v3, for tests: a `fetch` answering the documented requests with the documented
 * answers (bodies, wrappers, statuses: 201 drafts, `change-state`, partial payments with `Idempotency-Key`, the PDF and
 * SAF-T's 202 then 200, `send`, 401, 404 and 422 errors), keeping its documents in memory, never calling the network.
 * `requests` lists every call (the address without its `api_key`); `failNext` makes the next call answer a status.
 *
 * @example
 * const invoiceExpress = createTestInvoiceExpress();
 * const provider = createInvoiceExpressProvider({ apiKey: "test", fetch: invoiceExpress.fetch });
 */
export function createTestInvoiceExpress({
  apiKey = "test",
  pdfPending = 0,
  saftPending = 1,
  saftEmpty = false,
  atcud = true,
}: TestInvoiceExpressOptions = {}): TestInvoiceExpress {
  const documents = new Map<number, TestInvoiceExpressDocument>();
  const requests: TestInvoiceExpress["requests"] = [];
  const replays = new Map<string, Response>();
  const failures: { status: number; body: unknown }[] = [];
  const pdfCalls = new Map<number, number>();
  let saftCalls = 0;
  let next = 1000;
  let sequence = 0;

  /** The flat document `change-state` answers. */
  const flat = (document: TestInvoiceExpressDocument) => ({
    id: document.id,
    status: document.status,
    archived: false,
    cancel_reason: document.cancelReason,
    type: document.type,
    sequence_number: document.sequenceNumber,
    date: document.date.split("-").reverse().join("/"),
    permalink: `https://web.invoicexpress.com/documents/${document.token}`,
    saft_hash: "Xbsc",
    sum: document.beforeTaxes,
    discount: 0,
    before_taxes: document.beforeTaxes,
    taxes: document.taxes,
    total: document.total,
    currency: "Euro",
    client: { name: document.clientName },
    items: document.items,
    atcud: document.atcud,
  });

  /** The document create and read answer, with its summary. */
  const full = (document: TestInvoiceExpressDocument) => ({
    id: document.id,
    status: document.status,
    archived: false,
    type: document.type,
    sequence_number: document.sequenceNumber,
    ...(document.status === "draft" ? {} : { atcud: document.atcud, saft_hash: "1234" }),
    date: document.date,
    due_date: document.date,
    token: document.token,
    permalink: `https://www.app.invoicexpress.com/documents/${document.token}`,
    client: { name: document.clientName },
    items: document.items,
    summary: {
      sum: document.beforeTaxes,
      discount: 0,
      before_taxes: document.beforeTaxes,
      taxes: document.taxes,
      total: document.total,
      currency: { code: "EUR", symbol: "€" },
    },
  });

  /** Makes a document final with the next number of the series. */
  function finalize(document: TestInvoiceExpressDocument, status: string) {
    sequence += 1;
    document.status = status;
    document.sequenceNumber = `${sequence}/A`;
    document.atcud = atcud ? `JJ37GTBF-${sequence}` : "";
  }

  async function route(method: string, path: string, query: URLSearchParams, init: RequestInit) {
    const body = (init.body ? JSON.parse(String(init.body)) : {}) as Record<string, Record<string, unknown>>;
    const [, , , segment, id, action] = path.split("/");
    if (method === "GET" && path.startsWith("/pdf/"))
      return new Response(new Uint8Array(createTestPdf()), { status: 200 });
    if (method === "GET" && path === "/api/v3/saft/export.json") {
      if (query.get("period") !== "month" || !query.get("year") || !query.get("month"))
        return errors(422, "Some parameters sent in the request were not valid.");
      saftCalls += 1;
      if (saftCalls <= saftPending)
        return answer(202, {
          message: "The SAF-T file generation was started. Please keep requesting until you get back the url.",
        });
      if (saftEmpty) return answer(200, { message: "There aren't any documents to export on the selected period." });
      return answer(200, { url: `https://invoicexpress.invalid/saft/${query.get("year")}-${query.get("month")}.xml` });
    }
    if (method === "POST" && segment === "documents" && action === "partial_payments.json") {
      const key = new Headers(init.headers).get("idempotency-key");
      if (key && replays.has(key)) return replays.get(key)!.clone();
      const paid = documents.get(Number(id));
      if (!paid) return errors(404, "Resource not found");
      if (paid.status !== "final") return errors(422, "The document can't receive payments");
      const amount = Number(body.partial_payment?.amount);
      next += 1;
      const receipt: TestInvoiceExpressDocument = {
        id: next,
        segment: "receipts",
        type: "Receipt",
        status: "final",
        sequenceNumber: "",
        atcud: "N/D",
        token: `receipt${next}`,
        date: String(body.partial_payment!.payment_date).split("/").reverse().join("-"),
        clientName: paid.clientName,
        items: [],
        beforeTaxes: amount,
        taxes: 0,
        total: amount,
        proprietaryUid: null,
        cancelReason: null,
        body: body.partial_payment!,
        ownerId: paid.id,
      };
      sequence += 1;
      receipt.sequenceNumber = `${sequence}/A`;
      documents.set(receipt.id, receipt);
      const response = answer(200, { receipt: { ...flat(receipt), items: [], atcud: "N/D" } });
      if (key) replays.set(key, response.clone());
      return response;
    }
    const wrapper = WRAPPERS[segment!];
    if (!wrapper) return errors(404, "Resource not found");
    if (method === "POST" && id === undefined) {
      const wrapped = body[wrapper];
      if (!wrapped) return errors(422, `No ${wrapper} element provided`);
      const uid = String((body as Record<string, unknown>).proprietary_uid ?? wrapped.proprietary_uid ?? "");
      const existing = [...documents.values()].find((document) => uid && document.proprietaryUid === uid);
      if (existing) return answer(201, { [wrapper]: full(existing) });
      const items = wrapped.items as { unit_price: number; quantity: string; tax: { name: string } }[] | undefined;
      if (!items?.length) return errors(422, "No items element provided");
      if (wrapper === "credit_note" && wrapped.owner_invoice_id !== undefined) {
        const owner = documents.get(Number(wrapped.owner_invoice_id));
        if (!owner || owner.status === "draft" || owner.status === "canceled")
          return errors(422, "The owner document is not valid");
      }
      let beforeTaxes = 0;
      let taxes = 0;
      for (const item of items) {
        const rate = Number(/(\d+(?:\.\d+)?)$/.exec(item.tax.name)?.[1] ?? 0) / 100;
        const amount = item.unit_price * Number(item.quantity);
        const net = wrapped.prices_include_tax ? amount / (1 + rate) : amount;
        beforeTaxes += cents(net);
        taxes += cents(net * rate);
      }
      next += 1;
      const client = (wrapped.client ?? {}) as { name?: string };
      const document: TestInvoiceExpressDocument = {
        id: next,
        segment: segment!,
        type: TYPES[segment!]!,
        status: "draft",
        sequenceNumber: "",
        atcud: "N/D",
        token: `token${next}`,
        date: String(wrapped.date),
        clientName: client.name ?? "Consumidor Final",
        items,
        beforeTaxes: cents(beforeTaxes),
        taxes: cents(taxes),
        total: cents(beforeTaxes + taxes),
        proprietaryUid: uid || null,
        cancelReason: null,
        body: wrapped,
        ownerId: wrapped.owner_invoice_id === undefined ? null : Number(wrapped.owner_invoice_id),
      };
      documents.set(document.id, document);
      return answer(201, { [wrapper]: full(document) });
    }
    const document = documents.get(Number(id));
    if (!document || document.segment !== segment) return errors(404, "Resource not found");
    if (method === "GET" && action === undefined) return answer(200, { [wrapper]: full(document) });
    if (method === "PUT" && action === "change-state.json") {
      const change = body[wrapper];
      if (!change) return errors(422, `Invalid root element, expected ${wrapper}`);
      if (change.state === "finalized" && document.status === "draft") {
        finalize(document, segment === "invoice_receipts" ? "settled" : "final");
        return answer(200, { [wrapper]: flat(document) });
      }
      if (change.state === "canceled" && ["final", "settled"].includes(document.status)) {
        if (!change.message) return errors(422, "The cancellation reason is a required field");
        document.status = "canceled";
        document.cancelReason = String(change.message);
        return answer(200, { [wrapper]: flat(document) });
      }
      return errors(422, `The document can't change from ${document.status} to ${String(change.state)}`);
    }
    if (method === "GET" && action === "pdf") {
      if (document.status === "draft") return errors(422, "There was an error generating PDF file");
      const calls = (pdfCalls.get(document.id) ?? 0) + 1;
      pdfCalls.set(document.id, calls);
      if (calls <= pdfPending) return answer(202, { pdf: { message: "PDF file is being generated" } });
      return answer(200, { pdf: { url: `https://invoicexpress.invalid/pdf/${document.token}.pdf` } });
    }
    if (method === "POST" && action === "send") {
      const to = String(body.send!.to);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return errors(422, `${to} is an invalid email`);
      document.sent = [...(document.sent ?? []), body.send!];
      return answer(200, { email_to: to, email_cc: "", email_bcc: "" });
    }
    return errors(404, "Resource not found");
  }

  const invoiceExpressFetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const address = new URL(input instanceof Request ? input.url : String(input));
    const method = (init.method ?? "GET").toUpperCase();
    const key = address.searchParams.get("api_key");
    address.searchParams.delete("api_key");
    requests.push({
      method,
      url: address.toString(),
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const failure = failures.shift();
    if (failure) return answer(failure.status, failure.body);
    if (address.hostname === "invoicexpress.invalid")
      return route(method, address.pathname, address.searchParams, init);
    if (key !== apiKey) return errors(401, "Authentication Error");
    return route(method, address.pathname, address.searchParams, init);
  }) as typeof fetch;

  return {
    fetch: invoiceExpressFetch,
    requests,
    documents,
    failNext: (status, body = { errors: [{ error: "Something went terribly wrong." }] }) => {
      failures.push({ status, body });
    },
  };
}
