import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestPdf } from "@sharadox/file-web-library/test-pdf";
import { insertFile } from "@sharadox/file-web-library/file-record";
import { createMoney } from "@sharadox/money-web-library/money";
import { createInvoiceOperations } from "@sharadox/invoice-web-library/invoice-operation";
import { planInvoice } from "@sharadox/invoice-web-library/invoice-plan";
import { createRecordedInvoicingProvider } from "@sharadox/invoice-web-library/recorded-provider";
import { createTestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database";
import { createTestInvoiceOptions } from "@sharadox/invoice-web-library/test-invoice-options";
import type { TestInvoiceDatabase } from "@sharadox/invoice-web-library/test-invoice-database/type";

let memory: TestInvoiceDatabase;
beforeAll(async () => {
  memory = await createTestInvoiceDatabase();
});
afterAll(() => memory.close());

const CLIENT = "0193f1d2-0000-7000-8000-000000000001";

test("every operation is named object-verb, with a way, a description and schemas", () => {
  const operations = createInvoiceOperations(createTestInvoiceOptions(memory));
  expect(Object.keys(operations)).toEqual([
    "invoice-list",
    "invoice-read",
    "invoice-issue",
    "invoice-credit",
    "invoice-record",
    "invoice-draft-save",
    "invoice-cancel",
    "invoice-pdf-read",
    "invoice-send",
    "invoice-saft-export",
  ]);
  for (const [name, operation] of Object.entries(operations)) {
    expect(operation.name).toBe(name);
    expect(["create", "read", "write", "delete"]).toContain(operation.way);
    expect(operation.description.length).toBeGreaterThan(20);
  }
});

test("an agent issues, reads, lists, credits, sends, reads the PDF, cancels and exports, as JSON in and out", async () => {
  const operations = createInvoiceOperations(createTestInvoiceOptions(memory));
  const call = async <Name extends keyof typeof operations>(name: Name, body: unknown) => {
    const declared = operations[name];
    const result = await declared.run(memory.database, declared.input.parse(body) as never);
    return declared.output.parse(result) as Awaited<ReturnType<(typeof operations)[Name]["run"]>>;
  };
  const lines = [
    {
      description: "Armchair",
      quantity: "1",
      unitAmount: { amount: 12300, currency: "EUR" },
      taxRateBasisPoints: 2300,
    },
  ];
  const invoice = await call("invoice-issue", { kind: "invoice", customerPartyId: CLIENT, lines });
  expect(invoice).toMatchObject({ state: "issued", number: "FT M/1" });
  expect(await call("invoice-read", { invoiceId: invoice.id })).toEqual(invoice);
  await expect(call("invoice-read", { invoiceId: "0193f1d2-0000-7000-8000-0000000000ff" })).rejects.toMatchObject({
    reason: "invoice-missing",
  });
  const receipt = await call("invoice-issue", {
    kind: "receipt",
    paidInvoiceId: invoice.id,
    amount: { amount: 100, currency: "EUR" },
    paymentMethod: "card",
  });
  expect(receipt.kind).toBe("receipt");
  const note = await call("invoice-credit", {
    invoiceId: invoice.id,
    lines: [{ ...lines[0], unitAmount: { amount: 100, currency: "EUR" } }],
    reason: "Discount",
  });
  expect(note).toMatchObject({ kind: "credit-note", creditedInvoiceId: invoice.id });
  expect((await call("invoice-list", { customerPartyId: CLIENT, limit: 10 })).items).toHaveLength(3);
  expect((await call("invoice-send", { invoiceId: invoice.id, to: "ana@example.com" })).state).toBe("sent");
  expect(await call("invoice-pdf-read", { invoiceId: invoice.id })).toEqual({ fileId: expect.any(String) });
  expect((await call("invoice-cancel", { invoiceId: note.id, reason: "Mistake" })).state).toBe("canceled");
  expect(await call("invoice-saft-export", { year: 2027, month: 3 })).toMatchObject({ status: "ready" });
  const { fileId } = await insertFile(memory.files, {
    thing: "invoice",
    contentType: "application/pdf",
    byteSize: createTestPdf().length,
  });
  const recorded = await call("invoice-record", {
    kind: "invoice",
    customerPartyId: CLIENT,
    number: "FT 2026/9",
    atcud: "AB-9",
    issuedOn: "2026-12-01",
    total: { amount: 1000, currency: "EUR" },
    tax: { amount: 187, currency: "EUR" },
    fileId,
  });
  expect(recorded.origin).toBe("recorded");
});

test("an agent records the document made elsewhere for a queued draft; issuing at once is refused", async () => {
  const operations = createInvoiceOperations(
    createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() }),
  );
  const lines = [{ description: "Sofa", quantity: 1, unitAmount: createMoney(5000, "EUR"), taxRateBasisPoints: 2300 }];
  const issue = operations["invoice-issue"];
  await expect(
    issue.run(memory.database, issue.input.parse({ kind: "invoice-receipt", customerPartyId: CLIENT, lines })),
  ).rejects.toMatchObject({ reason: "provider-records-only" });
  const draftInvoiceId = await planInvoice(
    memory.database,
    { kind: "invoice-receipt", customerPartyId: CLIENT, lines },
    createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() }),
  );
  const { fileId } = await insertFile(memory.files, { thing: "invoice", contentType: "application/pdf", byteSize: 1 });
  const record = operations["invoice-record"];
  const recorded = record.output.parse(
    await record.run(
      memory.database,
      record.input.parse({
        draftInvoiceId,
        number: "FR 2026/10",
        atcud: "AB-10",
        issuedOn: "2026-12-02",
        total: { amount: 5000, currency: "EUR" },
        tax: { amount: 935, currency: "EUR" },
        fileId,
      }),
    ),
  );
  expect(recorded).toMatchObject({
    id: draftInvoiceId,
    kind: "invoice-receipt",
    origin: "recorded",
    number: "FR 2026/10",
  });
});

test("an agent saves a draft of a document made elsewhere without its PDF, then records it with the PDF", async () => {
  const operations = createInvoiceOperations(
    createTestInvoiceOptions(memory, { provider: createRecordedInvoicingProvider() }),
  );
  const save = operations["invoice-draft-save"];
  const figures = {
    number: "FR 2026/20",
    atcud: "AB-20",
    issuedOn: "2026-12-02",
    total: { amount: 5000, currency: "EUR" },
    tax: { amount: 935, currency: "EUR" },
  };
  const draft = save.output.parse(
    await save.run(memory.database, save.input.parse({ kind: "invoice-receipt", customerPartyId: CLIENT, ...figures })),
  );
  expect(draft).toMatchObject({
    state: "draft",
    fileId: null,
    recordedDraft: { number: "FR 2026/20", atcud: "AB-20" },
  });
  const changed = save.output.parse(
    await save.run(memory.database, save.input.parse({ draftInvoiceId: draft.id, ...figures, atcud: "AB-21" })),
  );
  expect(changed.recordedDraft).toEqual({ number: "FR 2026/20", atcud: "AB-21" });
  expect(() => save.input.parse({ kind: "receipt", customerPartyId: CLIENT, ...figures })).toThrow();
  const { fileId } = await insertFile(memory.files, { thing: "invoice", contentType: "application/pdf", byteSize: 1 });
  const record = operations["invoice-record"];
  const recorded = record.output.parse(
    await record.run(memory.database, record.input.parse({ draftInvoiceId: draft.id, ...figures, fileId })),
  );
  expect(recorded).toMatchObject({ id: draft.id, state: "issued", fileId, recordedDraft: null });
});
