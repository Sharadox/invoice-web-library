import { createTestPdf } from "@sharadox/file-web-library/test-pdf";
import type { TestMoloni, TestMoloniDocument, TestMoloniOptions } from "@sharadox/invoice-web-library/test-moloni/type";

/** Each class's AT document code and series name. */
const TYPES: Record<string, string> = {
  invoices: "FT",
  invoiceReceipts: "FR",
  creditNotes: "NC",
  receipts: "RG",
};

/** A JSON answer. */
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A number rounded to the cent. */
const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * A stand-in for Moloni's API v1, for tests: a `fetch` answering the documented requests with the documented answers
 * (the `/grant/` tokens and their 400 errors, `customers/getByVat` and `insert`, each document class's `insert` and
 * `getOne`, `documents/getPDFLink` and `documentCancel`, data errors as Moloni's `[code, description]` list), keeping
 * its records in memory, never calling the network. `requests` lists every call (without tokens); `failNext` makes the
 * next call answer a status.
 *
 * @example
 * const moloni = createTestMoloni();
 * const provider = createMoloniProvider({ ...settings, fetch: moloni.fetch, tokens: moloni.tokens });
 */
export function createTestMoloni({
  clientId = "developer",
  clientSecret = "secret",
  now = Date.now,
  productIds = true,
}: TestMoloniOptions = {}): TestMoloni {
  const documents = new Map<number, TestMoloniDocument>();
  const customers: { customer_id: number; number: string; vat: string; name: string; body: Record<string, unknown> }[] =
    [];
  const requests: TestMoloni["requests"] = [];
  const failures: { status: number; body: unknown }[] = [];
  let access = "access-1";
  let refresh = "refresh-1";
  let issued = 0;
  let next = 500;
  let stored = { accessToken: access, refreshToken: refresh, expiresAt: now() + 3_600_000 };

  /** The documented `getOne` answer of a document. */
  const one = (document: TestMoloniDocument) => ({
    document_id: document.id,
    company_id: 5,
    document_type_id: 1,
    customer_id: document.customerId,
    document_set_id: 1,
    number: document.number,
    date: `${document.date}T00:00:00+0000`,
    our_reference: document.ourReference,
    status: document.status,
    gross_value: document.gross,
    taxes_value: document.taxes,
    net_value: cents(document.gross + document.taxes),
    document_type: { document_type_id: 1, saft_code: TYPES[document.className] },
    document_set: { document_set_id: 1, name: "A" },
    products: document.products.map((product, index) => ({
      ...(product as object),
      ...(productIds ? { document_product_id: document.id * 100 + index } : {}),
    })),
    associated_documents: document.associated,
    payments: document.payments,
  });

  function route(path: string, body: Record<string, unknown>) {
    const [className, method] = path.split("/").filter(Boolean).slice(-2) as [string, string];
    if (className === "customers" && method === "getByVat")
      return answer(
        200,
        customers
          .filter(({ vat }) => vat === body.vat)
          .map(({ body: record, customer_id }) => ({ ...record, customer_id })),
      );
    if (className === "customers" && method === "insert") {
      const missing = [
        "vat",
        "number",
        "name",
        "language_id",
        "address",
        "city",
        "country_id",
        "maturity_date_id",
      ].filter((field) => body[field] === undefined || body[field] === "");
      if (missing.length)
        return answer(
          200,
          missing.map((field) => ({ code: `1 ${field}`, description: `Field '${field}' is required` })),
        );
      next += 1;
      customers.push({
        customer_id: next,
        number: String(body.number),
        vat: String(body.vat),
        name: String(body.name),
        body,
      });
      return answer(200, { valid: 1, customer_id: next });
    }
    if (className === "documents" && method === "getPDFLink") {
      const document = documents.get(Number(body.document_id));
      if (!document || document.status === 0) return answer(200, ["2 document_id 1 0"]);
      return answer(200, { url: `https://moloni.invalid/pdf/${document.id}.pdf` });
    }
    if (className === "documents" && method === "documentCancel") {
      const document = documents.get(Number(body.document_id));
      if (!document || document.status !== 1)
        return answer(200, { valid: 0, message: "O documento não pode ser anulado" });
      document.status = 2;
      document.canceledReason = String(body.observation);
      return answer(200, { valid: 1, message: "" });
    }
    if (!TYPES[className]) return answer(404, "");
    if (method === "getOne") {
      const document = [...documents.values()].find(
        (candidate) =>
          candidate.className === className &&
          (body.document_id !== undefined
            ? candidate.id === Number(body.document_id)
            : candidate.ourReference !== "" && candidate.ourReference === body.our_reference),
      );
      return answer(200, document ? one(document) : {});
    }
    if (method === "insert") {
      const products = (body.products ?? []) as { qty: number; price: number; taxes: { tax_id: number }[] }[];
      const missing = ["date", "document_set_id", "customer_id"].filter((field) => body[field] === undefined);
      if (className !== "receipts" && !products.length) missing.push("products");
      if (className === "creditNotes" && !body.associated_documents) missing.push("associated_documents");
      if (missing.length)
        return answer(
          200,
          missing.map((field) => ({ code: `1 ${field}`, description: `Field '${field}' is required` })),
        );
      let gross = 0;
      let taxes = 0;
      for (const product of products) {
        const net = cents(product.price * product.qty);
        gross += net;
        taxes += product.taxes.length ? cents(net * 0.23) : 0;
      }
      if (className === "receipts") gross = Number(body.net_value);
      next += 1;
      issued += 1;
      documents.set(next, {
        id: next,
        className,
        number: issued,
        date: String(body.date),
        customerId: Number(body.customer_id),
        ourReference: String(body.our_reference ?? ""),
        status: Number(body.status ?? 0),
        gross: cents(gross),
        taxes: cents(taxes),
        products,
        associated: (body.associated_documents ?? []) as unknown[],
        payments: (body.payments ?? []) as unknown[],
        body,
        canceledReason: null,
      });
      return answer(200, { valid: 1, document_id: next });
    }
    return answer(404, "");
  }

  const moloniFetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const original = new URL(input instanceof Request ? input.url : String(input));
    const address = new URL(original);
    const token = address.searchParams.get("access_token");
    for (const secret of ["access_token", "client_secret", "refresh_token", "code"])
      address.searchParams.delete(secret);
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    requests.push({
      method: (init.method ?? "GET").toUpperCase(),
      url: address.toString(),
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: init.body ? body : undefined,
    });
    const failure = failures.shift();
    if (failure) return answer(failure.status, failure.body);
    if (address.hostname === "moloni.invalid") return new Response(new Uint8Array(createTestPdf()), { status: 200 });
    if (address.pathname.endsWith("/grant/")) {
      if (
        original.searchParams.get("client_id") !== clientId ||
        original.searchParams.get("client_secret") !== clientSecret
      )
        return answer(400, { error: "invalid_client", error_description: "The client credentials are invalid" });
      const grant = original.searchParams.get("grant_type");
      if (grant === "refresh_token" && original.searchParams.get("refresh_token") !== refresh)
        return answer(400, { error: "invalid_grant", error_description: "Invalid refresh token" });
      if (grant === "authorization_code" && original.searchParams.get("code") !== "authorization-code")
        return answer(400, {
          error: "invalid_grant",
          error_description: "Authorization code doesn't exist or is invalid for the client",
        });
      const number = Number(access.split("-")[1]) + 1;
      access = `access-${number}`;
      refresh = `refresh-${number}`;
      return answer(200, {
        access_token: access,
        expires_in: 3600,
        token_type: "bearer",
        scope: null,
        refresh_token: refresh,
      });
    }
    if (token !== access)
      return answer(400, { error: "invalid_request", error_description: "The access token was not found" });
    if (address.searchParams.get("json") !== "true") return answer(200, ["1 json"]);
    return route(address.pathname, body);
  }) as typeof fetch;

  return {
    fetch: moloniFetch,
    requests,
    documents,
    customers,
    tokens: {
      read: async () => stored,
      write: async (tokens) => {
        stored = tokens;
      },
    },
    expireToken: () => {
      stored = { ...stored, expiresAt: now() - 1 };
    },
    failNext: (status, body = "") => {
      failures.push({ status, body });
    },
  };
}
