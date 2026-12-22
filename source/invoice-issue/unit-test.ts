import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoney } from "@sharadox/money-web-library/money";
import { createTestPdf } from "@sharadox/file-web-library/test-pdf";
import { insertFile } from "@sharadox/file-web-library/file-record";
import { createInvoiceExpressProvider } from "@sharadox/invoice-web-library/invoice-express-provider";
import { issueDraftInvoice, issueInvoice } from "@sharadox/invoice-web-library/invoice-issue";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { recordInvoice } from "@sharadox/invoice-web-library/invoice-record";
import { createMemoryInvoicingProvider } from "@sharadox/invoice-web-library/memory-provider";
import { createRecordedInvoicingProvider } from "@sharadox/invoice-web-library/recorded-provider";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";
import { createTestInvoiceExpress } from "@sharadox/invoice-web-library/test-invoice-express";
import { createTestInvoiceOptions } from "@sharadox/invoice-web-library/test-invoice-options";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

let memory: TestInvoiceDatabase;
beforeAll(async () => {
  memory = await createTestInvoiceDatabase();
});
afterAll(() => memory.close());

const euros = (amount: number) => createMoney(amount, "EUR");
const CLIENT = "0193f1d2-0000-7000-8000-000000000001";
const LINES = [
  { description: "Armchair", quantity: 1, unitAmount: euros(12300), taxRateBasisPoints: 2300 },
  { description: "Cushions", quantity: "3", unitAmount: euros(3333), taxRateBasisPoints: 2300 },
];

test("an invoice-receipt is planned, issued and stored with the provider's number, ATCUD and figures", async () => {
  const options = createTestInvoiceOptions(memory);
  const invoice = await issueInvoice(
    memory.database,
    { kind: "invoice-receipt", customerPartyId: CLIENT, lines: LINES },
    options,
  );
  expect(invoice).toMatchObject({
    kind: "invoice-receipt",
    state: "issued",
    origin: "memory",
    providerIdentifier: "memory",
    customerPartyId: CLIENT,
    total: euros(22299),
    tax: euros(4170),
    issuedOn: "2027-03-29",
    number: "FR M/1",
    atcud: "MEMORY-1",
    externalId: invoice.id,
    permalinkToken: null,
    fileId: null,
    creditedInvoiceId: null,
    paidInvoiceId: null,
    credited: euros(0),
    creditState: "none",
    failures: [],
    canceledReason: null,
  });
  expect(invoice.lines).toEqual([
    { position: 1, description: "Armchair", quantity: "1.000", unitAmount: euros(12300), taxRateBasisPoints: 2300 },
    { position: 2, description: "Cushions", quantity: "3.000", unitAmount: euros(3333), taxRateBasisPoints: 2300 },
  ]);
  expect(options.events.map(({ type }) => type)).toEqual(["invoice-issued"]);
  expect(await issueDraftInvoice(memory.database, invoice.id, options)).toEqual(invoice);
});

test("a provider failure keeps the draft with its failure; issuing it again issues it once", async () => {
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  provider.failNext("provider-unavailable");
  const draft = await issueInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, lines: LINES, issuedOn: "2027-03-28" },
    options,
  );
  expect(draft).toMatchObject({
    state: "draft",
    origin: "draft",
    providerIdentifier: "memory",
    number: null,
    issuedOn: "2027-03-28",
  });
  expect(draft.failures).toEqual([{ messageIdentifier: "provider-unavailable", at: expect.any(Date) }]);
  expect(options.events).toEqual([
    { type: "invoice-failed", invoice: draft, messageIdentifier: "provider-unavailable" },
  ]);
  const issued = await issueDraftInvoice(memory.database, draft.id, options);
  expect(issued).toMatchObject({ state: "issued", number: "FT M/1" });
  expect(issued.failures).toHaveLength(1);
  expect(provider.documents.size).toBe(1);
});

test("credit notes and receipts go against the provider's invoice, with its client", async () => {
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const invoice = await issueInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, lines: LINES },
    options,
  );
  const receipt = await issueInvoice(
    memory.database,
    { kind: "receipt", paidInvoiceId: invoice.id, amount: euros(10000), paymentMethod: "bank-transfer" },
    options,
  );
  expect(receipt).toMatchObject({
    kind: "receipt",
    number: "RG M/2",
    total: euros(10000),
    tax: euros(0),
    paidInvoiceId: invoice.id,
    customerPartyId: CLIENT,
    lines: [],
  });
  await expect(
    planInvoice(
      memory.database,
      { kind: "receipt", paidInvoiceId: invoice.id, amount: euros(12300), paymentMethod: "card" },
      options,
    ),
  ).rejects.toMatchObject({ reason: "payment-exceeded" });
  const note = await issueInvoice(
    memory.database,
    { kind: "credit-note", creditedInvoiceId: invoice.id, lines: [LINES[1]!], reason: " Returned " },
    options,
  );
  expect(note).toMatchObject({
    kind: "credit-note",
    number: "NC M/3",
    total: euros(9999),
    creditedInvoiceId: invoice.id,
  });
  await expect(
    planInvoice(
      memory.database,
      { kind: "credit-note", creditedInvoiceId: invoice.id, lines: LINES, reason: "All" },
      options,
    ),
  ).rejects.toMatchObject({ reason: "credit-exceeded" });
  const credited = await issueInvoice(
    memory.database,
    { kind: "credit-note", creditedInvoiceId: invoice.id, lines: [LINES[0]!], reason: "Armchair" },
    options,
  );
  expect(credited.state).toBe("issued");
  const { creditState, credited: amount } = await issueDraftInvoice(memory.database, invoice.id, options);
  expect({ creditState, amount }).toEqual({ creditState: "full", amount: euros(22299) });
  await expect(
    planInvoice(
      memory.database,
      { kind: "credit-note", creditedInvoiceId: note.id, lines: LINES, reason: "x" },
      options,
    ),
  ).rejects.toMatchObject({ reason: "invoice-not-creditable" });
  await expect(
    planInvoice(
      memory.database,
      { kind: "receipt", paidInvoiceId: note.id, amount: euros(1), paymentMethod: "card" },
      options,
    ),
  ).rejects.toMatchObject({ reason: "invoice-not-payable" });
});

test("partly credited, and credits of documents made elsewhere name them by number", async () => {
  const pdf = await insertFile(memory.files, { thing: "invoice", contentType: "application/pdf", byteSize: 10 });
  const recorded = await recordInvoice(
    memory.database,
    {
      kind: "invoice",
      customerPartyId: CLIENT,
      number: "FT 2026/253",
      atcud: "ABCD-253",
      issuedOn: "2026-12-01",
      total: euros(12300),
      tax: euros(2300),
      fileId: pdf.fileId,
    },
    createTestInvoiceOptions(memory),
  );
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const note = await issueInvoice(
    memory.database,
    {
      kind: "credit-note",
      creditedInvoiceId: recorded.id,
      lines: [{ ...LINES[0]!, unitAmount: euros(1230) }],
      reason: "Discount",
    },
    options,
  );
  expect(note.state).toBe("issued");
  expect(provider.documents.get(note.id)).toMatchObject({ kind: "credit-note" });
  const after = await issueDraftInvoice(memory.database, recorded.id, options);
  expect(after).toMatchObject({ creditState: "partial", credited: euros(1230) });
  await expect(
    planInvoice(
      memory.database,
      { kind: "receipt", paidInvoiceId: recorded.id, amount: euros(100), paymentMethod: "card" },
      options,
    ),
  ).rejects.toMatchObject({ reason: "provider-other" });
});

test("documents of another provider, drafts, canceled and missing ones are refused", async () => {
  const options = createTestInvoiceOptions(memory);
  const other = createTestInvoiceOptions(memory, { provider: createMemoryInvoicingProvider() });
  (other.provider as { identifier: string }).identifier = "moloni";
  const invoice = await issueInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, lines: LINES },
    options,
  );
  await expect(
    planInvoice(
      memory.database,
      { kind: "credit-note", creditedInvoiceId: invoice.id, lines: LINES, reason: "x" },
      other,
    ),
  ).rejects.toMatchObject({ reason: "provider-other" });
  const draft = await planInvoice(memory.database, { kind: "invoice", customerPartyId: CLIENT, lines: LINES }, other);
  await expect(issueDraftInvoice(memory.database, draft, options)).rejects.toMatchObject({ reason: "provider-other" });
  await expect(
    planInvoice(
      memory.database,
      { kind: "receipt", paidInvoiceId: draft, amount: euros(1), paymentMethod: "card" },
      other,
    ),
  ).rejects.toMatchObject({ reason: "invoice-draft" });
  await sql`insert into invoice_canceled (invoice_id, reason_text) values (${draft}, 'Mistake')`.execute(
    memory.database,
  );
  await expect(issueDraftInvoice(memory.database, draft, other)).rejects.toMatchObject({ reason: "invoice-canceled" });
  await expect(
    planInvoice(
      memory.database,
      { kind: "receipt", paidInvoiceId: draft, amount: euros(1), paymentMethod: "card" },
      other,
    ),
  ).rejects.toMatchObject({ reason: "invoice-canceled" });
  const missing = "0193f1d2-0000-7000-8000-0000000000ff";
  await expect(issueDraftInvoice(memory.database, missing, options)).rejects.toMatchObject({
    reason: "invoice-missing",
  });
  await expect(
    planInvoice(
      memory.database,
      { kind: "credit-note", creditedInvoiceId: missing, lines: LINES, reason: "x" },
      options,
    ),
  ).rejects.toMatchObject({ reason: "invoice-missing" });
});

test("what isn't a document to plan is refused before anything is stored", async () => {
  const options = createTestInvoiceOptions(memory);
  const count = async () => (await memory.database.selectFrom("invoice").select("id").execute()).length;
  const before = await count();
  for (const [plan, reason] of [
    [{ kind: "invoice", customerPartyId: CLIENT, lines: [] }, "lines-invalid"],
    [{ kind: "invoice", customerPartyId: CLIENT, lines: LINES, issuedOn: "2027-02-30" }, "date-invalid"],
    [{ kind: "invoice", customerPartyId: CLIENT, lines: LINES, issuedOn: "29/03/2027" }, "date-invalid"],
    [{ kind: "credit-note", creditedInvoiceId: CLIENT, lines: LINES, reason: " " }, "reason-invalid"],
    [{ kind: "credit-note", creditedInvoiceId: CLIENT, lines: LINES, reason: "x".repeat(2001) }, "reason-invalid"],
    [{ kind: "receipt", paidInvoiceId: CLIENT, amount: euros(0), paymentMethod: "card" }, "amount-invalid"],
    [
      { kind: "receipt", paidInvoiceId: CLIENT, amount: createMoney(100, "USD"), paymentMethod: "card" },
      "amount-invalid",
    ],
    [
      { kind: "receipt", paidInvoiceId: CLIENT, amount: { amount: 1.5, currency: "EUR" }, paymentMethod: "card" },
      "amount-invalid",
    ],
    [{ kind: "receipt", paidInvoiceId: CLIENT, amount: euros(100), paymentMethod: "Card" }, "payment-method-invalid"],
  ] as const)
    await expect(planInvoice(memory.database, plan as never, options), reason).rejects.toMatchObject({ reason });
  expect(await count()).toBe(before);
});

test("prices without tax add it, and InvoiceXpress's own figures are the ones kept, with its permalink", async () => {
  const invoiceExpress = createTestInvoiceExpress();
  const options = createTestInvoiceOptions(memory, {
    configuration: { currency: "EUR", pricesIncludeTax: false, timeZone: "Europe/Lisbon" },
    provider: createInvoiceExpressProvider({ apiKey: "test", fetch: invoiceExpress.fetch }),
  });
  const invoice = await issueInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, lines: [LINES[0]!] },
    options,
  );
  expect(invoice).toMatchObject({
    origin: "invoice-express",
    number: "FT 1/A",
    atcud: "JJ37GTBF-1",
    permalinkToken: "token1001",
    externalId: "1001",
    total: euros(15129),
    tax: euros(2829),
  });
  const receipt = await issueInvoice(
    memory.database,
    { kind: "receipt", paidInvoiceId: invoice.id, amount: euros(5000), paymentMethod: "card" },
    options,
  );
  expect(receipt).toMatchObject({ number: "RG 2/A", atcud: "N/D" });
  expect(invoiceExpress.requests.at(-1)!.body).toMatchObject({
    partial_payment: { amount: 50, payment_mechanism: "CC" },
  });
  const note = await issueInvoice(
    memory.database,
    {
      kind: "credit-note",
      creditedInvoiceId: invoice.id,
      lines: [{ ...LINES[0]!, unitAmount: euros(100) }],
      reason: "Damage",
    },
    options,
  );
  expect(invoiceExpress.documents.get(Number(note.externalId))!.body).toMatchObject({
    owner_invoice_id: 1001,
    observations: "Damage",
  });
});

test("a crash that isn't the provider's is thrown, the draft kept", async () => {
  const options = createTestInvoiceOptions(memory, {
    readCustomer: async () => {
      throw new Error("party library down");
    },
  });
  await expect(
    issueInvoice(memory.database, { kind: "invoice", customerPartyId: CLIENT, lines: LINES }, options),
  ).rejects.toThrow("party library down");
  const options2 = createTestInvoiceOptions(memory, { onEvent: undefined, now: undefined });
  const quiet = await issueInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, lines: LINES },
    options2,
  );
  expect(quiet.issuedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const fail = createMemoryInvoicingProvider();
  fail.failNext("provider-refused");
  const failed = await issueInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, lines: LINES },
    { ...options2, provider: fail },
  );
  expect(failed.state).toBe("draft");
  expect(createTestPdf().length).toBeGreaterThan(0);
});

test("two attempts at once keep the first answer only", async () => {
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const id = await planInvoice(memory.database, { kind: "invoice", customerPartyId: CLIENT, lines: LINES }, options);
  let racing = true;
  const slow = {
    ...provider,
    issueInvoice: async (document: Parameters<typeof provider.issueInvoice>[0]) => {
      if (racing) {
        racing = false;
        await issueDraftInvoice(memory.database, id, { ...options, provider: slow });
      }
      return { ...(await provider.issueInvoice(document)), atcud: "LATER" };
    },
  };
  const invoice = await issueDraftInvoice(memory.database, id, { ...options, provider: slow });
  expect(invoice).toMatchObject({ state: "issued", atcud: "LATER" });
  expect(provider.documents.size).toBe(1);
});

test("a provider that can't issue still plans: the draft names it, queued for the documents made elsewhere", async () => {
  const options = createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() });
  const id = await planInvoice(
    memory.database,
    { kind: "invoice-receipt", customerPartyId: CLIENT, lines: LINES },
    options,
  );
  const draft = await issueDraftInvoice(memory.database, id, options);
  expect(draft).toMatchObject({ state: "draft", origin: "draft", providerIdentifier: "recorded", total: euros(22299) });
  expect(draft.failures).toEqual([{ messageIdentifier: "provider-unsupported", at: expect.any(Date) }]);
  expect(options.events).toEqual([
    { type: "invoice-failed", invoice: draft, messageIdentifier: "provider-unsupported" },
  ]);
});

test("issuing at once with a provider that can't issue is refused before anything is stored", async () => {
  const options = createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() });
  const count = async () =>
    Number((await sql<{ count: string }>`select count(*) from invoice`.execute(memory.database)).rows[0]!.count);
  const before = await count();
  await expect(
    issueInvoice(memory.database, { kind: "invoice", customerPartyId: CLIENT, lines: LINES }, options),
  ).rejects.toMatchObject({ reason: "provider-records-only" });
  expect(await count()).toBe(before);
  expect(options.events).toEqual([]);
});

test("a provider that can issue adopts the drafts of one that couldn't, but never a receipt of theirs nor another provider's", async () => {
  const recordedOptions = createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() });
  const queued = await planInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, lines: LINES },
    recordedOptions,
  );
  const { fileId } = await insertFile(memory.files, { thing: "invoice", contentType: "application/pdf", byteSize: 1 });
  const madeElsewhere = await recordInvoice(
    memory.database,
    {
      kind: "invoice",
      customerPartyId: CLIENT,
      number: "FT 2027/900",
      atcud: "AB-900",
      issuedOn: "2027-03-01",
      total: euros(10000),
      tax: euros(1870),
      fileId,
    },
    recordedOptions,
  );
  const queuedReceipt = await planInvoice(
    memory.database,
    { kind: "receipt", paidInvoiceId: madeElsewhere.id, amount: euros(5000), paymentMethod: "card" },
    recordedOptions,
  );
  const provider = createMemoryInvoicingProvider();
  const options = createTestInvoiceOptions(memory, { provider });
  const issued = await issueDraftInvoice(memory.database, queued, options);
  expect(issued).toMatchObject({ state: "issued", origin: "memory", providerIdentifier: "memory", number: "FT M/1" });
  expect(options.events.map(({ type }) => type)).toEqual(["invoice-issued"]);
  await expect(issueDraftInvoice(memory.database, queuedReceipt, options)).rejects.toMatchObject({
    reason: "provider-other",
  });
  const moloni = createMemoryInvoicingProvider();
  (moloni as { identifier: string }).identifier = "moloni";
  const other = await planInvoice(
    memory.database,
    { kind: "invoice", customerPartyId: CLIENT, lines: LINES },
    { ...options, provider: moloni },
  );
  await expect(issueDraftInvoice(memory.database, other, options)).rejects.toMatchObject({ reason: "provider-other" });
  await expect(issueDraftInvoice(memory.database, other, recordedOptions)).rejects.toMatchObject({
    reason: "provider-other",
  });
});
