import { expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import {
  createInvoiceExpressProvider,
  INVOICE_EXPRESS_ADDRESS,
} from "@sharadox/invoice-web-library/invoice-express-provider";
import { createTestInvoiceExpress } from "@sharadox/invoice-web-library/test-invoice-express";
import type { ProviderDocument } from "@sharadox/invoice-web-library/invoicing-provider/type";

const euros = (amount: number) => createMoney(amount, "EUR");

const DOCUMENT: ProviderDocument = {
  invoiceId: "0193f1d2-0000-7000-8000-00000000000a",
  customer: {
    code: "0193f1d2-0000-7000-8000-000000000001",
    name: "Ana Silva",
    email: "ana@example.com",
    taxNumber: { countryCode: "PT", value: "123456789" },
    address: {
      line1: "Rua Nova 1",
      line2: "2.º Esq.",
      postalCode: "8135-000",
      locality: "Almancil",
      countryCode: "PT",
    },
  },
  lines: [
    {
      description: "Reupholstering an armchair",
      quantity: "1.000",
      unitAmount: euros(12300),
      taxRateBasisPoints: 2300,
    },
  ],
  issuedOn: "2027-03-29",
  pricesIncludeTax: true,
  currency: "EUR",
};

const setUp = (options: Parameters<typeof createTestInvoiceExpress>[0] = {}) => {
  const invoiceExpress = createTestInvoiceExpress(options);
  const provider = createInvoiceExpressProvider({ apiKey: "test", fetch: invoiceExpress.fetch });
  return { invoiceExpress, provider };
};

test("issues an invoice-receipt: a draft with the documented body, then finalized", async () => {
  const { invoiceExpress, provider } = setUp();
  const issued = await provider.issueInvoiceReceipt(DOCUMENT);
  expect(issued).toEqual({
    externalId: "1001",
    number: "FR 1/A",
    atcud: "JJ37GTBF-1",
    permalinkToken: "token1001",
    total: euros(12300),
    tax: euros(2300),
  });
  const [create, finalize] = invoiceExpress.requests;
  expect(create).toMatchObject({ method: "POST", url: `${INVOICE_EXPRESS_ADDRESS}/api/v3/invoice_receipts` });
  expect(create!.headers["content-type"]).toBe("application/json");
  expect(create!.body).toEqual({
    invoice_receipt: {
      date: "2027-03-29",
      due_date: "2027-03-29",
      client: {
        name: "Ana Silva",
        email: "ana@example.com",
        fiscal_id: "123456789",
        country: "Portugal",
        address: "Rua Nova 1, 2.º Esq.",
        postal_code: "8135-000",
        city: "Almancil",
        address_country: "Portugal",
      },
      items: [
        {
          name: "Service",
          description: "Reupholstering an armchair",
          unit_price: 123,
          quantity: "1.000",
          unit: "service",
          tax: { name: "IVA23" },
        },
      ],
      prices_include_tax: true,
    },
    proprietary_uid: DOCUMENT.invoiceId,
  });
  expect(finalize).toMatchObject({
    method: "PUT",
    url: `${INVOICE_EXPRESS_ADDRESS}/api/v3/invoice_receipts/1001/change-state.json`,
    body: { invoice_receipt: { state: "finalized" } },
  });
  expect(invoiceExpress.documents.get(1001)!.status).toBe("settled");
});

test("a retry finds the document made before and never issues twice", async () => {
  const { invoiceExpress, provider } = setUp();
  const first = await provider.issueInvoice(DOCUMENT);
  const again = await provider.issueInvoice(DOCUMENT);
  expect(again).toEqual(first);
  expect(invoiceExpress.documents.size).toBe(1);
  expect(invoiceExpress.requests.map(({ method }) => method)).toEqual(["POST", "PUT", "POST"]);
});

test("a draft made by an attempt that failed before finalizing is finalized by the retry", async () => {
  const invoiceExpress = createTestInvoiceExpress();
  let finalizing = 0;
  const provider = createInvoiceExpressProvider({
    apiKey: "test",
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("change-state") && (finalizing += 1) === 1) return new Response("", { status: 503 });
      return invoiceExpress.fetch(input, init);
    }) as typeof fetch,
  });
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-unavailable" });
  expect(invoiceExpress.documents.get(1001)!.status).toBe("draft");
  await expect(provider.issueInvoice(DOCUMENT)).resolves.toMatchObject({ externalId: "1001", number: "FT 1/A" });
  expect(invoiceExpress.documents.size).toBe(1);
});

test("prices without tax, a series, a chosen item, unit, tax names and an exemption code for lines at 0%", async () => {
  const invoiceExpress = createTestInvoiceExpress();
  const provider = createInvoiceExpressProvider({
    apiKey: "test",
    fetch: invoiceExpress.fetch,
    baseUrl: "https://invoicexpress.example",
    sequenceId: 77,
    itemName: "Upholstery",
    unit: "unit",
    taxName: (basisPoints) => `VAT ${basisPoints}`,
    taxExemptionCode: "M07",
  });
  await expect(
    provider.issueInvoice({
      ...DOCUMENT,
      customer: { code: "c", name: "Consumidor" },
      pricesIncludeTax: false,
      lines: [{ description: "Fabric", quantity: "2.500", unitAmount: euros(1000), taxRateBasisPoints: 0 }],
    }),
  ).resolves.toMatchObject({ number: "FT 1/A", total: euros(2500), tax: euros(0) });
  const wrongKey = createInvoiceExpressProvider({ apiKey: "wrong", fetch: invoiceExpress.fetch });
  await expect(wrongKey.issueInvoice(DOCUMENT)).rejects.toMatchObject({
    identifier: "provider-authentication",
    details: ["Authentication Error"],
  });
  const body = invoiceExpress.requests[0]!;
  expect(body.url).toBe("https://invoicexpress.example/api/v3/invoices");
  expect(body.body).toEqual({
    invoice: {
      date: "2027-03-29",
      due_date: "2027-03-29",
      client: { name: "Consumidor" },
      items: [
        {
          name: "Upholstery",
          description: "Fabric",
          unit_price: 10,
          quantity: "2.500",
          unit: "unit",
          tax: { name: "VAT 0" },
        },
      ],
      sequence_id: 77,
      tax_exemption: "M07",
    },
    proprietary_uid: DOCUMENT.invoiceId,
  });
});

test("credit notes against its own invoice or one made elsewhere", async () => {
  const { invoiceExpress, provider } = setUp();
  const invoice = await provider.issueInvoice({ ...DOCUMENT, pricesIncludeTax: false });
  expect(invoice).toMatchObject({ total: euros(15129), tax: euros(2829) });
  const note = await provider.issueCreditNote({
    ...DOCUMENT,
    invoiceId: "0193f1d2-0000-7000-8000-00000000000b",
    credited: { kind: "invoice", externalId: invoice.externalId },
    reason: "Returned",
  });
  expect(note.number).toBe("NC 2/A");
  expect(invoiceExpress.documents.get(Number(note.externalId))!.body).toMatchObject({
    owner_invoice_id: Number(invoice.externalId),
    observations: "Returned",
  });
  const elsewhere = await provider.issueCreditNote({
    ...DOCUMENT,
    invoiceId: "0193f1d2-0000-7000-8000-00000000000c",
    credited: { number: "FT 2026/253" },
    reason: "Discount",
  });
  expect(invoiceExpress.documents.get(Number(elsewhere.externalId))!.body).toMatchObject({
    raw_owner_invoice: "FT 2026/253",
  });
  await expect(
    provider.issueCreditNote({
      ...DOCUMENT,
      invoiceId: "0193f1d2-0000-7000-8000-00000000000d",
      credited: { kind: "invoice", externalId: "9" },
      reason: "Nothing",
    }),
  ).rejects.toMatchObject({ identifier: "provider-refused", details: ["The owner document is not valid"] });
});

test("receipts are partial payments, once per key, with the payment mechanism", async () => {
  const { invoiceExpress, provider } = setUp();
  const invoice = await provider.issueInvoice(DOCUMENT);
  const receipt = {
    invoiceId: "0193f1d2-0000-7000-8000-0000000000aa",
    customer: DOCUMENT.customer,
    paid: { kind: "invoice" as const, externalId: invoice.externalId },
    amount: euros(6150),
    paidOn: "2027-03-30",
    method: "bank-transfer",
  };
  const issued = await provider.issueReceipt(receipt);
  expect(issued).toEqual({
    externalId: "1002",
    number: "RG 2/A",
    atcud: "N/D",
    permalinkToken: "receipt1002",
    total: euros(6150),
    tax: euros(0),
  });
  const request = invoiceExpress.requests.at(-1)!;
  expect(request.url).toBe(`${INVOICE_EXPRESS_ADDRESS}/api/v3/documents/1001/partial_payments.json`);
  expect(request.headers["idempotency-key"]).toBe(receipt.invoiceId);
  expect(request.body).toEqual({
    partial_payment: { amount: 61.5, payment_date: "30/03/2027", payment_mechanism: "TB" },
  });
  expect(await provider.issueReceipt(receipt)).toEqual(issued);
  expect(invoiceExpress.documents.size).toBe(2);
  await provider.issueReceipt({ ...receipt, invoiceId: "0193f1d2-0000-7000-8000-0000000000ab", method: "barter" });
  expect(invoiceExpress.requests.at(-1)!.body).toMatchObject({ partial_payment: { payment_mechanism: "OU" } });
  await expect(
    provider.issueReceipt({ ...receipt, invoiceId: "x", paid: { kind: "invoice", externalId: "5" } }),
  ).rejects.toMatchObject({ identifier: "provider-missing" });
});

test("a receipt of a document not yet final is refused", async () => {
  const { invoiceExpress, provider } = setUp();
  invoiceExpress.failNext(500);
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-unavailable" });
  const draft = await invoiceExpress.fetch(`${INVOICE_EXPRESS_ADDRESS}/api/v3/invoices?api_key=test`, {
    method: "POST",
    body: JSON.stringify({
      invoice: { date: "2027-03-29", items: [{ unit_price: 1, quantity: "1", tax: { name: "IVA23" } }] },
    }),
  });
  const { invoice } = (await draft.json()) as { invoice: { id: number } };
  await expect(
    provider.issueReceipt({
      invoiceId: "r",
      customer: DOCUMENT.customer,
      paid: { kind: "invoice", externalId: String(invoice.id) },
      amount: euros(100),
      paidOn: "2027-03-30",
      method: "card",
    }),
  ).rejects.toMatchObject({ identifier: "provider-refused" });
});

test("reads a PDF once it is made", async () => {
  const { provider } = setUp({ pdfPending: 1 });
  const invoice = await provider.issueInvoice(DOCUMENT);
  const reference = { kind: "invoice" as const, externalId: invoice.externalId };
  expect(await provider.readPdf(reference)).toBeNull();
  const pdf = await provider.readPdf(reference);
  expect(new TextDecoder().decode(pdf!.slice(0, 5))).toBe("%PDF-");
});

test("a PDF address that fails, or a network that does, is unavailable", async () => {
  const { invoiceExpress, provider } = setUp();
  const invoice = await provider.issueInvoice(DOCUMENT);
  const reference = { kind: "invoice" as const, externalId: invoice.externalId };
  let calls = 0;
  const flaky = createInvoiceExpressProvider({
    apiKey: "test",
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      if (calls === 2) throw new TypeError("fetch failed");
      return invoiceExpress.fetch(input, init);
    }) as typeof fetch,
  });
  await expect(flaky.readPdf(reference)).rejects.toMatchObject({ identifier: "provider-unavailable" });
  const missing = createInvoiceExpressProvider({
    apiKey: "test",
    fetch: (async (input: string | URL | Request, init?: RequestInit) =>
      String(input).includes("invoicexpress.invalid")
        ? new Response("", { status: 403 })
        : invoiceExpress.fetch(input, init)) as typeof fetch,
  });
  await expect(missing.readPdf(reference)).rejects.toMatchObject({ identifier: "provider-unavailable" });
  const offline = createInvoiceExpressProvider({
    apiKey: "test",
    fetch: (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch,
  });
  await expect(offline.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-unavailable" });
  await expect(provider.readPdf({ kind: "invoice", externalId: "1" })).rejects.toMatchObject({
    identifier: "provider-missing",
    details: ["Resource not found"],
  });
});

test("cancels with the reason, which InvoiceXpress requires", async () => {
  const { invoiceExpress, provider } = setUp();
  const invoice = await provider.issueInvoice(DOCUMENT);
  const reference = { kind: "invoice" as const, externalId: invoice.externalId };
  await expect(provider.cancel(reference, "")).rejects.toMatchObject({
    identifier: "provider-refused",
    details: ["The cancellation reason is a required field"],
  });
  await provider.cancel(reference, "Issued by mistake");
  expect(invoiceExpress.requests.at(-1)!.body).toEqual({
    invoice: { state: "canceled", message: "Issued by mistake" },
  });
  expect(invoiceExpress.documents.get(1001)).toMatchObject({ status: "canceled", cancelReason: "Issued by mistake" });
  await expect(provider.cancel(reference, "Again")).rejects.toMatchObject({ identifier: "provider-refused" });
});

test("sends a document by email, with a subject and body when given", async () => {
  const { invoiceExpress, provider } = setUp();
  const invoice = await provider.issueInvoice(DOCUMENT);
  const reference = { kind: "invoice" as const, externalId: invoice.externalId };
  await provider.send(reference, { to: "ana@example.com" });
  await provider.send(reference, { to: "ana@example.com", subject: "Your Invoice", body: "Attached." });
  expect(invoiceExpress.documents.get(1001)!.sent).toEqual([
    { to: "ana@example.com" },
    { to: "ana@example.com", subject: "Your Invoice", body: "Attached." },
  ]);
  await expect(provider.send(reference, { to: "ana@example" })).rejects.toMatchObject({
    details: ["ana@example is an invalid email"],
  });
});

test("exports a month's SAF-T: pending, then ready; or empty", async () => {
  const { invoiceExpress, provider } = setUp();
  expect(await provider.exportSaft({ year: 2027, month: 3 })).toEqual({ status: "pending" });
  expect(await provider.exportSaft({ year: 2027, month: 3 })).toEqual({
    status: "ready",
    url: "https://invoicexpress.invalid/saft/2027-3.xml",
  });
  expect(invoiceExpress.requests.at(-1)!.url).toBe(
    `${INVOICE_EXPRESS_ADDRESS}/api/v3/saft/export.json?type=all&period=month&year=2027&month=3`,
  );
  const empty = setUp({ saftPending: 0, saftEmpty: true });
  expect(await empty.provider.exportSaft({ year: 2027, month: 3 })).toEqual({ status: "empty" });
  empty.invoiceExpress.failNext(409, {
    message: "Warning! There is required information missing from Company information.",
  });
  await expect(empty.provider.exportSaft({ year: 2027, month: 3 })).rejects.toMatchObject({
    identifier: "provider-conflict",
    details: ["Warning! There is required information missing from Company information."],
  });
});

test("an answer that isn't JSON still fails with its status", async () => {
  const provider = createInvoiceExpressProvider({
    apiKey: "test",
    fetch: (async () => new Response("<html>Bad Gateway</html>", { status: 502 })) as typeof fetch,
  });
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({
    identifier: "provider-unavailable",
    details: [],
  });
  const teapot = createInvoiceExpressProvider({
    apiKey: "test",
    fetch: (async () => new Response("", { status: 418 })) as typeof fetch,
  });
  await expect(teapot.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-refused" });
  expect(provider.identifier).toBe("invoice-express");
  expect(provider.capabilities).toEqual(["issue", "pdf", "email", "cancel", "saft"]);
});

test("a document without an ATCUD (a series not yet communicated) is answered N/D", async () => {
  const { provider } = setUp({ atcud: false });
  expect(await provider.issueInvoice(DOCUMENT)).toMatchObject({ number: "FT 1/A", atcud: "N/D" });
});

test("the stand-in refuses SAF-T requests without a month, and paths it doesn't know", async () => {
  const { invoiceExpress } = setUp();
  const saft = await invoiceExpress.fetch(
    `${INVOICE_EXPRESS_ADDRESS}/api/v3/saft/export.json?api_key=test&period=year`,
  );
  expect(saft.status).toBe(422);
  const unknown = await invoiceExpress.fetch(`${INVOICE_EXPRESS_ADDRESS}/api/v3/nothing?api_key=test`, {
    method: "POST",
  });
  expect(unknown.status).toBe(404);
});
