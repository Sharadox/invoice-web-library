import { expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { MOLONI_ADDRESS } from "@sharadox/invoice-web-library/moloni-grant";
import { createMoloniProvider } from "@sharadox/invoice-web-library/moloni-provider";
import { createTestMoloni } from "@sharadox/invoice-web-library/test-moloni";
import type { ProviderDocument } from "@sharadox/invoice-web-library/invoicing-provider/type";
import type { MoloniOptions } from "@sharadox/invoice-web-library/moloni-provider/type";

const euros = (amount: number) => createMoney(amount, "EUR");

const DOCUMENT: ProviderDocument = {
  invoiceId: "0193f1d2-0000-7000-8000-00000000000a",
  customer: {
    code: "0193f1d2-0000-7000-8000-000000000001",
    name: "Ana Silva",
    email: "ana@example.com",
    taxNumber: { countryCode: "PT", value: "123456789" },
    address: { line1: "Rua Nova 1", postalCode: "8135-000", locality: "Almancil", countryCode: "PT" },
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

const setUp = (moloniOptions: Parameters<typeof createTestMoloni>[0] = {}, options: Partial<MoloniOptions> = {}) => {
  const moloni = createTestMoloni({ now: () => 1_000_000, ...moloniOptions });
  const provider = createMoloniProvider({
    clientId: "developer",
    clientSecret: "secret",
    fetch: moloni.fetch,
    now: () => 1_000_000,
    tokens: moloni.tokens,
    companyId: 5,
    documentSetId: 1,
    productId: 9,
    taxIds: { 2300: 1999 },
    exemptionReason: "M07",
    paymentMethodIds: { card: 3, "bank-transfer": 4 },
    customer: { languageId: 1, maturityDateId: 2, paymentMethodId: 4 },
    ...options,
  });
  return { moloni, provider };
};

test("issues an invoice-receipt closed: the client found or made, the line without tax, read back", async () => {
  const { moloni, provider } = setUp();
  const issued = await provider.issueInvoiceReceipt(DOCUMENT);
  expect(issued).toEqual({ externalId: "502", number: "FR A/1", atcud: "N/D", total: euros(12300), tax: euros(2300) });
  const calls = moloni.requests.map(({ url }) => new URL(url).pathname);
  expect(calls).toEqual([
    "/v1/invoiceReceipts/getOne/",
    "/v1/customers/getByVat/",
    "/v1/customers/insert/",
    "/v1/invoiceReceipts/insert/",
    "/v1/invoiceReceipts/getOne/",
  ]);
  expect(moloni.requests[0]!.url).toBe(`${MOLONI_ADDRESS}/invoiceReceipts/getOne/?json=true&human_errors=true`);
  expect(moloni.requests[0]!.headers["content-type"]).toBe("application/x-www-form-urlencoded");
  expect(moloni.customers[0]!.body).toEqual({
    company_id: 5,
    vat: "123456789",
    number: "70008000000000000001",
    name: "Ana Silva",
    language_id: 1,
    address: "Rua Nova 1",
    zip_code: "8135-000",
    city: "Almancil",
    country_id: 1,
    email: "ana@example.com",
    maturity_date_id: 2,
    payment_method_id: 4,
    copies: [],
  });
  expect(moloni.requests[3]!.body).toEqual({
    company_id: 5,
    date: "2027-03-29",
    expiration_date: "2027-03-29",
    document_set_id: 1,
    customer_id: 501,
    our_reference: DOCUMENT.invoiceId,
    status: 1,
    products: [{ product_id: 9, name: "Reupholstering an armchair", qty: 1, price: 100, taxes: [{ tax_id: 1999 }] }],
  });
});

test("a retry finds the document by its reference, and a known client is used again", async () => {
  const { moloni, provider } = setUp();
  const first = await provider.issueInvoice(DOCUMENT);
  expect(await provider.issueInvoice(DOCUMENT)).toEqual(first);
  await provider.issueInvoice({ ...DOCUMENT, invoiceId: "0193f1d2-0000-7000-8000-00000000000b" });
  expect(moloni.customers).toHaveLength(1);
  expect(moloni.documents.size).toBe(2);
});

test("a client without tax number or address is the final consumer, and lines at 0% carry the exemption", async () => {
  const { moloni, provider } = setUp(
    {},
    {
      exemptionReason: undefined,
      customer: { languageId: 1, maturityDateId: 2, paymentMethodId: 4, countryIds: { ES: 70 } },
    },
  );
  await provider.issueInvoice({
    ...DOCUMENT,
    customer: { code: "c", name: "Consumidor" },
    pricesIncludeTax: false,
    lines: [{ description: "Fabric", quantity: "2.500", unitAmount: euros(1000), taxRateBasisPoints: 0 }],
  });
  expect(moloni.customers[0]!.body).toMatchObject({
    vat: "999999990",
    number: "c",
    address: "Desconhecido",
    city: "Desconhecido",
    zip_code: "",
    email: "",
    country_id: 1,
  });
  expect(moloni.requests.at(-2)!.body).toMatchObject({
    products: [{ product_id: 9, name: "Fabric", qty: 2.5, price: 10, taxes: [], exemption_reason: "" }],
  });
  const spain = setUp(
    {},
    { customer: { languageId: 1, maturityDateId: 2, paymentMethodId: 4, countryIds: { ES: 70 } } },
  );
  await spain.provider.issueInvoice({
    ...DOCUMENT,
    customer: { ...DOCUMENT.customer, address: { ...DOCUMENT.customer.address!, line2: "1.º", countryCode: "es" } },
  });
  expect(spain.moloni.customers[0]!.body).toMatchObject({ country_id: 70, address: "Rua Nova 1, 1.º" });
});

test("credit notes name the credited lines; made elsewhere, or without line ids, they are unsupported", async () => {
  const { moloni, provider } = setUp();
  const invoice = await provider.issueInvoice(DOCUMENT);
  const note = await provider.issueCreditNote({
    ...DOCUMENT,
    invoiceId: "0193f1d2-0000-7000-8000-00000000000c",
    credited: { kind: "invoice", externalId: invoice.externalId },
    reason: "Returned",
  });
  expect(note.number).toBe("NC A/2");
  expect(moloni.documents.get(Number(note.externalId))!.body).toMatchObject({
    associated_documents: [{ associated_id: Number(invoice.externalId), value: 123 }],
    notes: "Returned",
    products: [{ related_id: Number(invoice.externalId) * 100 }],
  });
  await provider.issueCreditNote({
    ...DOCUMENT,
    pricesIncludeTax: false,
    invoiceId: "0193f1d2-0000-7000-8000-00000000000d",
    credited: { kind: "invoice", externalId: invoice.externalId },
    reason: "Again",
  });
  expect(moloni.requests.at(-2)!.body).toMatchObject({ associated_documents: [{ value: 151.29 }] });
  await expect(
    provider.issueCreditNote({ ...DOCUMENT, credited: { number: "FT 2026/1" }, reason: "x" }),
  ).rejects.toMatchObject({ identifier: "provider-unsupported" });
  const bare = setUp({ productIds: false });
  const other = await bare.provider.issueInvoice(DOCUMENT);
  await expect(
    bare.provider.issueCreditNote({
      ...DOCUMENT,
      invoiceId: "n",
      credited: { kind: "invoice", externalId: other.externalId },
      reason: "x",
    }),
  ).rejects.toMatchObject({ identifier: "provider-unsupported", details: ["Moloni gave no document_product_id"] });
});

test("receipts settle an invoice with the payment method", async () => {
  const { moloni, provider } = setUp();
  const invoice = await provider.issueInvoice(DOCUMENT);
  const receipt = await provider.issueReceipt({
    invoiceId: "r",
    customer: DOCUMENT.customer,
    paid: { kind: "invoice", externalId: invoice.externalId },
    amount: euros(6150),
    paidOn: "2027-03-30",
    method: "card",
  });
  expect(receipt).toEqual({ externalId: "503", number: "RG A/2", atcud: "N/D", total: euros(6150), tax: euros(0) });
  expect(moloni.documents.get(503)!.body).toEqual({
    company_id: 5,
    date: "2027-03-30",
    document_set_id: 1,
    customer_id: 501,
    net_value: 61.5,
    associated_documents: [{ associated_id: 502, value: 61.5 }],
    payments: [{ payment_method_id: 3, date: "2027-03-30", value: 61.5 }],
    status: 1,
  });
});

test("reads a PDF through its link; a draft's link is refused, a link that fails is unavailable", async () => {
  const { moloni, provider } = setUp();
  const invoice = await provider.issueInvoice(DOCUMENT);
  const pdf = await provider.readPdf({ kind: "invoice", externalId: invoice.externalId });
  expect(new TextDecoder().decode(pdf!.slice(0, 5))).toBe("%PDF-");
  await expect(provider.readPdf({ kind: "invoice", externalId: "1" })).rejects.toMatchObject({
    identifier: "provider-refused",
    details: ["2 document_id 1 0"],
  });
  moloni.failNext(200, {});
  expect(await provider.readPdf({ kind: "invoice", externalId: invoice.externalId })).toBeNull();
  let pdfCalls = 0;
  const flaky = createMoloniProvider({
    clientId: "developer",
    clientSecret: "secret",
    now: () => 1_000_000,
    tokens: moloni.tokens,
    companyId: 5,
    documentSetId: 1,
    productId: 9,
    taxIds: {},
    paymentMethodIds: {},
    customer: { languageId: 1, maturityDateId: 1, paymentMethodId: 1 },
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("moloni.invalid")) {
        pdfCalls += 1;
        if (pdfCalls === 2) throw new TypeError("fetch failed");
        return new Response("", { status: 404 });
      }
      return moloni.fetch(input, init);
    }) as typeof fetch,
  });
  await expect(flaky.readPdf({ kind: "invoice", externalId: invoice.externalId })).rejects.toMatchObject({
    identifier: "provider-unavailable",
  });
  await expect(flaky.readPdf({ kind: "invoice", externalId: invoice.externalId })).rejects.toMatchObject({
    identifier: "provider-unavailable",
  });
});

test("cancels with the reason; Moloni refuses what it can't cancel", async () => {
  const { moloni, provider } = setUp();
  const invoice = await provider.issueInvoice(DOCUMENT);
  await provider.cancel({ kind: "invoice", externalId: invoice.externalId }, "Issued by mistake");
  expect(moloni.documents.get(Number(invoice.externalId))).toMatchObject({
    status: 2,
    canceledReason: "Issued by mistake",
  });
  await expect(provider.cancel({ kind: "invoice", externalId: invoice.externalId }, "Again")).rejects.toMatchObject({
    identifier: "provider-refused",
    details: ["O documento não pode ser anulado"],
  });
  moloni.failNext(200, { valid: 0 });
  await expect(provider.cancel({ kind: "invoice", externalId: "1" }, "x")).rejects.toMatchObject({ details: [""] });
});

test("email and SAF-T aren't in Moloni's API", async () => {
  const { provider } = setUp();
  expect(provider.identifier).toBe("moloni");
  expect(provider.capabilities).toEqual(["issue", "pdf", "cancel"]);
  await expect(provider.send({ kind: "invoice", externalId: "1" }, { to: "ana@example.com" })).rejects.toMatchObject({
    identifier: "provider-unsupported",
  });
  await expect(provider.exportSaft({ year: 2027, month: 3 })).rejects.toMatchObject({
    identifier: "provider-unsupported",
  });
});

test("an access token about to expire is refreshed and stored first", async () => {
  const { moloni, provider } = setUp();
  moloni.expireToken();
  await provider.issueInvoice(DOCUMENT);
  expect(await moloni.tokens.read()).toEqual({
    accessToken: "access-2",
    refreshToken: "refresh-2",
    expiresAt: 4_600_000,
  });
  expect(new URL(moloni.requests[0]!.url).pathname).toBe("/v1/grant/");
});

test("errors: data errors, refused tokens, servers and networks that fail", async () => {
  const { moloni, provider } = setUp();
  moloni.failNext(200, [
    { code: "1 document_set_id", description: "Field 'document_set_id' is required" },
    "2 customer_id 1 0",
  ]);
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({
    identifier: "provider-refused",
    details: ["Field 'document_set_id' is required", "2 customer_id 1 0"],
  });
  moloni.failNext(400, { error: "invalid_request", error_description: "The access token was not found" });
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({
    identifier: "provider-authentication",
    details: ["The access token was not found"],
  });
  moloni.failNext(401, null);
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({ details: [""] });
  moloni.failNext(500);
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-unavailable" });
  moloni.failNext(404);
  await expect(provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-refused" });
  const offline = setUp(
    {},
    {
      fetch: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    },
  );
  await expect(offline.provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-unavailable" });
  const page = setUp(
    {},
    { fetch: (async () => new Response("<html>Maintenance</html>", { status: 200 })) as typeof fetch },
  );
  await expect(page.provider.issueInvoice(DOCUMENT)).rejects.toMatchObject({ identifier: "provider-refused" });
});
